import type { JiraIssue, JiraIssuesResult, JiraTestResult } from '@shared/types'
import { DEFAULT_JIRA_JQL } from '@shared/types'

export interface JiraConnection {
  baseUrl: string
  email: string
  token: string
}

export interface JiraQueryConfig extends JiraConnection {
  jql: string
}

const REQUEST_TIMEOUT_MS = 15_000
const PAGE_SIZE = 50
const MAX_ISSUES = 100
const MAX_PAGES = 4

/** 规范化用户输入的 Jira 站点地址（补全协议、去掉多余路径斜杠与查询参数） */
export function normalizeJiraBaseUrl(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) throw new Error('请输入 Jira 站点地址')
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  let url: URL
  try {
    url = new URL(withScheme)
  } catch {
    throw new Error('Jira 站点地址格式不正确')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('Jira 站点地址只支持 http/https')
  }
  if (url.username || url.password) {
    throw new Error('Jira 站点地址不能包含用户名或密码')
  }
  url.search = ''
  url.hash = ''
  const path = url.pathname.replace(/\/+$/, '')
  return `${url.origin}${path}`
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function authHeaders(connection: JiraConnection): Record<string, string> {
  const basic = Buffer.from(`${connection.email}:${connection.token}`, 'utf8').toString('base64')
  return {
    Accept: 'application/json',
    Authorization: `Basic ${basic}`
  }
}

function describeHttpError(status: number, payload: unknown): string {
  const r = asRecord(payload)
  let detail = ''
  if (r) {
    if (Array.isArray(r.errorMessages) && typeof r.errorMessages[0] === 'string') {
      detail = r.errorMessages[0].slice(0, 160)
    } else if (typeof r.message === 'string') {
      detail = r.message.slice(0, 160)
    }
  }

  if (status === 401) return 'Jira 认证失败：请检查邮箱和 API Token'
  if (status === 403) {
    return `Jira 拒绝访问：当前账号没有权限查看该内容${detail ? `（${detail}）` : ''}`
  }
  if (status === 404) return 'Jira 接口不存在（404）：请检查站点地址'
  if (status === 429) return 'Jira 请求过于频繁，请稍后重试'
  if (status === 400) {
    return `Jira 查询失败（HTTP 400）${detail ? `：${detail}` : '：请检查 JQL 筛选条件'}`
  }
  if (status >= 500) return `Jira 服务暂时不可用（HTTP ${status}）`
  return `Jira 请求失败（HTTP ${status}）${detail ? `：${detail}` : ''}`
}

async function requestJson(url: string, connection: JiraConnection): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: authHeaders(connection),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
  } catch (err) {
    if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw new Error('连接 Jira 超时，请检查网络或站点地址')
    }
    throw new Error('无法连接 Jira，请检查网络和站点地址')
  }

  let text = ''
  try {
    text = await response.text()
  } catch {
    text = ''
  }

  let payload: unknown = null
  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = null
    }
  }

  if (!response.ok) throw new Error(describeHttpError(response.status, payload))
  if (payload === null) throw new Error('Jira 返回了无法解析的数据')
  return payload
}

/** 用 /rest/api/3/myself 校验凭据并返回当前账号显示名 */
export async function testJiraConnection(connection: JiraConnection): Promise<JiraTestResult> {
  try {
    const data = await requestJson(`${connection.baseUrl}/rest/api/3/myself`, connection)
    const r = asRecord(data) ?? {}
    return {
      ok: true,
      displayName: asText(r.displayName) || connection.email,
      email: asText(r.emailAddress) || connection.email
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Jira 连接测试失败'
    }
  }
}

function mapIssue(raw: unknown, baseUrl: string): JiraIssue | null {
  const issue = asRecord(raw)
  if (!issue) return null
  const key = asText(issue.key)
  const fields = asRecord(issue.fields)
  if (!key || !fields) return null

  const status = asRecord(fields.status)
  const statusCategory = asRecord(status?.statusCategory)
  const issueType = asRecord(fields.issuetype)
  const priority = asRecord(fields.priority)

  return {
    id: asText(issue.id) || key,
    key,
    title: asText(fields.summary) || '（无标题）',
    url: `${baseUrl}/browse/${encodeURIComponent(key)}`,
    status: asText(status?.name) || '未知状态',
    statusCategory: asText(statusCategory?.key) || 'unknown',
    issueType: asText(issueType?.name),
    priority: asText(priority?.name) || null,
    dueDate: asText(fields.duedate) || null,
    updatedAt: asText(fields.updated) || null
  }
}

/** 使用 Jira 新版 /rest/api/3/search/jql 接口拉取未完成 issue */
export async function fetchJiraIssues(config: JiraQueryConfig): Promise<JiraIssuesResult> {
  const jql = config.jql.trim() || DEFAULT_JIRA_JQL
  try {
    // Jira 的 search/jql 在凭据无效时可能以匿名身份返回空列表，先确认凭据有效
    await requestJson(`${config.baseUrl}/rest/api/3/myself`, config)

    const issues: JiraIssue[] = []
    let nextPageToken = ''
    let truncated = false
    let pages = 0

    while (pages < MAX_PAGES) {
      pages += 1
      const params = new URLSearchParams({
        jql,
        fields: 'summary,status,priority,issuetype,duedate,updated',
        maxResults: String(PAGE_SIZE)
      })
      if (nextPageToken) params.set('nextPageToken', nextPageToken)

      const data = await requestJson(
        `${config.baseUrl}/rest/api/3/search/jql?${params.toString()}`,
        config
      )
      const r = asRecord(data)
      if (!r || !Array.isArray(r.issues)) {
        throw new Error('Jira 返回的 issue 列表格式不正确')
      }

      for (const raw of r.issues) {
        const issue = mapIssue(raw, config.baseUrl)
        if (issue) issues.push(issue)
      }

      const isLast = r.isLast === true
      const token = asText(r.nextPageToken)
      const hasMore = !isLast && token.length > 0

      if (issues.length >= MAX_ISSUES) {
        if (issues.length > MAX_ISSUES) issues.length = MAX_ISSUES
        truncated = hasMore
        break
      }
      if (!hasMore) break
      if (pages >= MAX_PAGES) {
        truncated = true
        break
      }
      nextPageToken = token
    }

    return { ok: true, issues, fetchedAt: Date.now(), truncated }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : '获取 Jira 列表失败'
    }
  }
}
