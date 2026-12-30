import { ipcMain, shell } from 'electron'
import { IPC } from '@shared/ipc'
import type { JiraConfigPatch } from '@shared/types'
import { broadcast } from '../broadcast'
import { fetchJiraIssues, testJiraConnection } from './jira'
import type { JiraWindowManager } from '../jira-window'
import type { IntegrationStore } from './store'

function sanitizePatch(raw: unknown): JiraConfigPatch {
  const r =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {}
  return {
    baseUrl: typeof r.baseUrl === 'string' ? r.baseUrl : '',
    email: typeof r.email === 'string' ? r.email : '',
    token: typeof r.token === 'string' ? r.token : undefined,
    jql: typeof r.jql === 'string' ? r.jql : ''
  }
}

export function registerIntegrationIpc(
  store: IntegrationStore,
  jiraWindow: JiraWindowManager
): void {
  ipcMain.handle(IPC.integrationsJiraGet, () => store.getJiraPublic())

  ipcMain.handle(IPC.integrationsJiraSave, (_event, raw: unknown) => {
    const config = store.saveJira(sanitizePatch(raw))
    broadcast(IPC.eventIntegrationsChanged, config)
    return config
  })

  ipcMain.handle(IPC.integrationsJiraClear, () => {
    store.clearJira()
    jiraWindow.reset()
    broadcast(IPC.eventIntegrationsChanged, store.getJiraPublic())
  })

  ipcMain.handle(IPC.integrationsJiraTest, async () => {
    const config = store.getJira()
    if (!config) return { ok: false, error: '尚未配置 Jira 连接' }
    return testJiraConnection(config)
  })

  ipcMain.handle(IPC.integrationsJiraIssues, async () => {
    const config = store.getJira()
    if (!config) return { ok: false, error: '尚未配置 Jira 连接' }
    return fetchJiraIssues(config)
  })

  ipcMain.handle(IPC.jiraWindowOpen, () => {
    jiraWindow.open()
  })

  ipcMain.handle(IPC.jiraWindowClose, () => {
    jiraWindow.close()
  })

  ipcMain.handle(IPC.jiraWindowOpenOnConnect, () => {
    jiraWindow.openOnConnect()
  })

  ipcMain.handle(IPC.jiraWindowState, () => jiraWindow.isOpen())

  ipcMain.handle(IPC.jiraWindowResize, (_event, width: unknown, height: unknown) => {
    jiraWindow.resize(width, height)
  })

  ipcMain.handle(IPC.jiraWindowGetAlwaysOnTop, () => jiraWindow.getAlwaysOnTop())

  ipcMain.handle(IPC.jiraWindowSetAlwaysOnTop, (_event, value: unknown) => {
    return jiraWindow.setAlwaysOnTop(value)
  })

  ipcMain.handle(IPC.shellOpenExternal, async (_event, raw: unknown) => {
    if (typeof raw !== 'string') return
    let url: URL
    try {
      url = new URL(raw)
    } catch {
      return
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return
    await shell.openExternal(url.toString())
  })
}
