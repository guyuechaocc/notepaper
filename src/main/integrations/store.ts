import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { JiraConfigPatch, JiraPublicConfig } from '@shared/types'
import { normalizeJiraBaseUrl } from './jira'

interface JiraStoredConfig {
  baseUrl: string
  email: string
  token: string
  jql: string
}

interface IntegrationsData {
  jira?: JiraStoredConfig
}

const EMPTY_PUBLIC: JiraPublicConfig = {
  configured: false,
  baseUrl: '',
  email: '',
  hasToken: false,
  jql: ''
}

/**
 * 集成配置存储：保存到 userData/integrations.json，文件权限设为 600。
 * token 仅保存在主进程内，对渲染层只暴露 hasToken。
 */
export class IntegrationStore {
  private data: IntegrationsData
  private readonly file: string

  constructor(userDataDir: string) {
    this.file = join(userDataDir, 'integrations.json')
    this.data = this.load()
  }

  /** 仅主进程内部使用：返回包含 token 的完整配置 */
  getJira(): JiraStoredConfig | null {
    const jira = this.data.jira
    if (!jira || !jira.baseUrl || !jira.email || !jira.token) return null
    return { ...jira }
  }

  /** 提供给渲染层的安全视图（不含 token） */
  getJiraPublic(): JiraPublicConfig {
    const jira = this.getJira()
    if (!jira) return { ...EMPTY_PUBLIC }
    return {
      configured: true,
      baseUrl: jira.baseUrl,
      email: jira.email,
      hasToken: true,
      jql: jira.jql
    }
  }

  saveJira(patch: JiraConfigPatch): JiraPublicConfig {
    const baseUrl = normalizeJiraBaseUrl(patch.baseUrl)
    const email = patch.email.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('请输入有效的邮箱地址')
    }

    const nextToken = typeof patch.token === 'string' ? patch.token.trim() : ''
    const existing = this.data.jira
    const token = nextToken || existing?.token || ''
    if (!token) throw new Error('请输入 Jira API Token')

    const jql = typeof patch.jql === 'string' ? patch.jql.trim() : ''
    this.data.jira = { baseUrl, email, token, jql }
    this.persist()
    return this.getJiraPublic()
  }

  clearJira(): void {
    delete this.data.jira
    this.persist()
  }

  private load(): IntegrationsData {
    try {
      if (!existsSync(this.file)) return {}
      const raw = JSON.parse(readFileSync(this.file, 'utf8')) as unknown
      if (!raw || typeof raw !== 'object') return {}
      const jiraRaw = (raw as Record<string, unknown>).jira
      if (!jiraRaw || typeof jiraRaw !== 'object') return {}
      const r = jiraRaw as Record<string, unknown>
      if (
        typeof r.baseUrl !== 'string' ||
        typeof r.email !== 'string' ||
        typeof r.token !== 'string'
      ) {
        return {}
      }
      return {
        jira: {
          baseUrl: r.baseUrl,
          email: r.email,
          token: r.token,
          jql: typeof r.jql === 'string' ? r.jql : ''
        }
      }
    } catch (err) {
      console.error(
        '[integrations] 读取配置失败',
        err instanceof Error ? err.message : '未知错误'
      )
      return {}
    }
  }

  private persist(): void {
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      const tmp = `${this.file}.tmp`
      writeFileSync(tmp, JSON.stringify(this.data, null, 2), {
        encoding: 'utf8',
        mode: 0o600
      })
      try {
        chmodSync(tmp, 0o600)
      } catch {
        // Windows 等平台可能不支持 chmod，忽略
      }
      renameSync(tmp, this.file)
      try {
        chmodSync(this.file, 0o600)
      } catch {
        // 忽略
      }
    } catch (err) {
      console.error(
        '[integrations] 保存配置失败',
        err instanceof Error ? err.message : '未知错误'
      )
    }
  }
}
