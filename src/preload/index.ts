import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC } from '@shared/ipc'
import type {
  AppApi,
  FloatingEvent,
  FontInfo,
  JiraPublicConfig,
  NotesEvent,
  Settings
} from '@shared/types'

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, payload: T): void => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}

const api: AppApi = {
  notes: {
    list: () => ipcRenderer.invoke(IPC.notesList),
    create: (patch) => ipcRenderer.invoke(IPC.notesCreate, patch),
    update: (id, patch) => ipcRenderer.invoke(IPC.notesUpdate, id, patch),
    delete: (id) => ipcRenderer.invoke(IPC.notesDelete, id)
  },
  settings: {
    get: () => ipcRenderer.invoke(IPC.settingsGet),
    update: (patch) => ipcRenderer.invoke(IPC.settingsUpdate, patch)
  },
  fonts: {
    list: () => ipcRenderer.invoke(IPC.fontsList),
    import: () => ipcRenderer.invoke(IPC.fontsImport),
    delete: (id) => ipcRenderer.invoke(IPC.fontsDelete, id)
  },
  floating: {
    open: (noteId) => ipcRenderer.invoke(IPC.floatingOpen, noteId),
    close: (noteId) => ipcRenderer.invoke(IPC.floatingClose, noteId),
    list: () => ipcRenderer.invoke(IPC.floatingList),
    reveal: (noteId) => ipcRenderer.invoke(IPC.floatingReveal, noteId),
    resize: (noteId, width, height) => ipcRenderer.invoke(IPC.floatingResize, noteId, width, height),
    getAlwaysOnTop: (noteId) => ipcRenderer.invoke(IPC.floatingGetAlwaysOnTop, noteId),
    setAlwaysOnTop: (noteId, alwaysOnTop) =>
      ipcRenderer.invoke(IPC.floatingSetAlwaysOnTop, noteId, alwaysOnTop)
  },
  integrations: {
    getJira: () => ipcRenderer.invoke(IPC.integrationsJiraGet),
    saveJira: (patch) => ipcRenderer.invoke(IPC.integrationsJiraSave, patch),
    clearJira: () => ipcRenderer.invoke(IPC.integrationsJiraClear),
    testJira: () => ipcRenderer.invoke(IPC.integrationsJiraTest),
    fetchJiraIssues: () => ipcRenderer.invoke(IPC.integrationsJiraIssues)
  },
  shell: {
    openExternal: (url) => ipcRenderer.invoke(IPC.shellOpenExternal, url)
  },
  jiraWindow: {
    open: () => ipcRenderer.invoke(IPC.jiraWindowOpen),
    close: () => ipcRenderer.invoke(IPC.jiraWindowClose),
    openOnConnect: () => ipcRenderer.invoke(IPC.jiraWindowOpenOnConnect),
    isOpen: () => ipcRenderer.invoke(IPC.jiraWindowState),
    resize: (width, height) => ipcRenderer.invoke(IPC.jiraWindowResize, width, height),
    getAlwaysOnTop: () => ipcRenderer.invoke(IPC.jiraWindowGetAlwaysOnTop),
    setAlwaysOnTop: (alwaysOnTop) => ipcRenderer.invoke(IPC.jiraWindowSetAlwaysOnTop, alwaysOnTop)
  },
  app: {
    showMainWindow: () => ipcRenderer.invoke(IPC.appShowMain),
    getAutoLaunch: () => ipcRenderer.invoke(IPC.appGetAutoLaunch),
    setAutoLaunch: (enabled) => ipcRenderer.invoke(IPC.appSetAutoLaunch, enabled)
  },
  events: {
    onNotesChanged: (callback) => subscribe<NotesEvent>(IPC.eventNotesChanged, callback),
    onSettingsChanged: (callback) => subscribe<Settings>(IPC.eventSettingsChanged, callback),
    onFontsChanged: (callback) => subscribe<FontInfo[]>(IPC.eventFontsChanged, callback),
    onFloatingChanged: (callback) => subscribe<FloatingEvent>(IPC.eventFloatingChanged, callback),
    onRevealNote: (callback) => subscribe<string>(IPC.eventRevealNote, callback),
    onIntegrationsChanged: (callback) =>
      subscribe<JiraPublicConfig>(IPC.eventIntegrationsChanged, callback),
    onJiraWindowChanged: (callback) =>
      subscribe<boolean>(IPC.eventJiraWindowChanged, callback)
  }
}

contextBridge.exposeInMainWorld('api', api)
