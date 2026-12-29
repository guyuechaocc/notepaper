import { ref } from 'vue'
import type { JiraIssue, JiraPublicConfig } from '@shared/types'
import { friendlyError } from '../lib/errors'

export const EMPTY_JIRA_CONFIG: JiraPublicConfig = {
  configured: false,
  baseUrl: '',
  email: '',
  hasToken: false,
  jql: ''
}

const AUTO_REFRESH_MS = 5 * 60_000

/**
 * Jira 集成状态：配置、未完成 issue 列表、加载与错误状态。
 * 凭据与网络请求都在主进程，渲染层只拿到脱敏后的配置。
 */
export function useIntegrations() {
  const config = ref<JiraPublicConfig>({ ...EMPTY_JIRA_CONFIG })
  const issues = ref<JiraIssue[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)
  const fetchedAt = ref<number | null>(null)
  const truncated = ref(false)

  let unsub: (() => void) | null = null
  let timer: ReturnType<typeof setInterval> | null = null
  let requestSeq = 0

  function clearIssues(): void {
    requestSeq += 1
    issues.value = []
    error.value = null
    fetchedAt.value = null
    truncated.value = false
    loading.value = false
  }

  /** 更新配置视图；未配置时清空列表与错误状态 */
  function applyConfig(next: JiraPublicConfig): void {
    config.value = { ...next }
    if (!next.configured) clearIssues()
  }

  async function refresh(): Promise<void> {
    if (!config.value.configured) return
    const seq = ++requestSeq
    loading.value = true
    try {
      const result = await window.api.integrations.fetchJiraIssues()
      if (seq !== requestSeq) return
      if (result.ok) {
        issues.value = result.issues
        fetchedAt.value = result.fetchedAt
        truncated.value = result.truncated
        error.value = null
      } else {
        error.value = result.error
      }
    } catch (err) {
      if (seq !== requestSeq) return
      error.value = friendlyError(err, '获取 Jira 列表失败')
    } finally {
      if (seq === requestSeq) loading.value = false
    }
  }

  async function init(): Promise<void> {
    unsub = window.api.events.onIntegrationsChanged((next) => {
      applyConfig(next)
      // 配置（含 token / JQL）变化后，各窗口统一刷新列表
      if (next.configured) void refresh()
    })

    try {
      const current = await window.api.integrations.getJira()
      applyConfig(current)
      if (current.configured) await refresh()
    } catch (err) {
      console.error('[integrations] 初始化 Jira 配置失败', err)
    }

    timer = setInterval(() => {
      if (config.value.configured && !loading.value) void refresh()
    }, AUTO_REFRESH_MS)
  }

  function dispose(): void {
    unsub?.()
    unsub = null
    if (timer) {
      clearInterval(timer)
      timer = null
    }
    requestSeq += 1
  }

  return {
    config,
    issues,
    loading,
    error,
    fetchedAt,
    truncated,
    init,
    refresh,
    applyConfig,
    dispose
  }
}
