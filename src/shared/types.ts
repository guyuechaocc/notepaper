export const NOTE_COLORS = ['default', 'yellow', 'green', 'blue', 'pink', 'purple'] as const

export type NoteColor = (typeof NOTE_COLORS)[number]

export interface Note {
  id: string
  title: string
  content: string
  color: NoteColor
  pinned: boolean
  createdAt: number
  updatedAt: number
}

export type ThemeMode = 'system' | 'light' | 'dark'

/** 字体选择：内置预设 id，或 `custom:<fontId>` 指向导入的字体 */
export type FontPreset = string

export interface Settings {
  theme: ThemeMode
  fontPreset: FontPreset
  fontSize: number
  /** 点击主窗口关闭按钮时隐藏到系统托盘（默认开启） */
  closeToTray: boolean
}

/** 用户导入并持久化的字体文件 */
export interface FontInfo {
  id: string
  name: string
  fileName: string
  addedAt: number
}

export interface NotePatch {
  title?: string
  content?: string
  color?: NoteColor
  pinned?: boolean
}

/** 主进程向所有窗口广播的便签变更 */
export type NotesEvent =
  | { type: 'upsert'; note: Note }
  | { type: 'deleted'; id: string }

/** 悬浮小窗的打开 / 关闭事件 */
export type FloatingEvent =
  | { type: 'opened'; noteId: string }
  | { type: 'closed'; noteId: string }

/** Jira 默认筛选：分配给我且尚未完成 */
export const DEFAULT_JIRA_JQL =
  'assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC'

/** 渲染层可见的 Jira 配置（不包含 token 明文） */
export interface JiraPublicConfig {
  configured: boolean
  baseUrl: string
  email: string
  hasToken: boolean
  jql: string
}

/** 保存 Jira 配置时的输入；token 留空表示保持原有 token */
export interface JiraConfigPatch {
  baseUrl: string
  email: string
  token?: string
  jql?: string
}

export interface JiraIssue {
  id: string
  key: string
  title: string
  url: string
  status: string
  statusCategory: string
  issueType: string
  priority: string | null
  dueDate: string | null
  updatedAt: string | null
}

export type JiraTestResult =
  | { ok: true; displayName: string; email: string }
  | { ok: false; error: string }

export type JiraIssuesResult =
  | { ok: true; issues: JiraIssue[]; fetchedAt: number; truncated: boolean }
  | { ok: false; error: string }

/** 开机自启动状态（以操作系统实际配置为准） */
export interface AutoLaunchStatus {
  /** 当前运行环境是否支持配置开机自启（开发模式不可用） */
  available: boolean
  enabled: boolean
  /** 不可用或操作失败时的说明 */
  reason?: string
}

/** preload 暴露给渲染进程的 API */
export interface AppApi {
  notes: {
    list(): Promise<Note[]>
    /** 新建便签；传入已有 id 与时间戳可还原因误删的便签 */
    create(patch?: Partial<Note>): Promise<Note>
    update(id: string, patch: NotePatch): Promise<Note | null>
    delete(id: string): Promise<void>
  }
  settings: {
    get(): Promise<Settings>
    update(patch: Partial<Settings>): Promise<Settings>
  }
  fonts: {
    list(): Promise<FontInfo[]>
    /** 打开文件选择框导入字体，取消时返回 null */
    import(): Promise<FontInfo | null>
    delete(id: string): Promise<void>
  }
  floating: {
    /** 将便签弹出为悬浮置顶小窗，已打开时仅聚焦 */
    open(noteId: string): Promise<void>
    close(noteId: string): Promise<void>
    /** 当前处于悬浮状态的便签 id 列表 */
    list(): Promise<string[]>
    /** 唤起主窗口并选中该便签 */
    reveal(noteId: string): Promise<void>
    /** 调整悬浮小窗尺寸 */
    resize(noteId: string, width: number, height: number): Promise<void>
    /** 读取悬浮小窗是否置顶 */
    getAlwaysOnTop(noteId: string): Promise<boolean>
    /** 设置悬浮小窗是否置顶，返回生效后的状态 */
    setAlwaysOnTop(noteId: string, alwaysOnTop: boolean): Promise<boolean>
  }
  integrations: {
    /** 读取 Jira 配置（不含 token 明文） */
    getJira(): Promise<JiraPublicConfig>
    saveJira(patch: JiraConfigPatch): Promise<JiraPublicConfig>
    clearJira(): Promise<void>
    /** 用当前已保存的凭据测试 Jira 连接 */
    testJira(): Promise<JiraTestResult>
    /** 拉取分配给我且未完成的 Jira issue */
    fetchJiraIssues(): Promise<JiraIssuesResult>
  }
  shell: {
    /** 仅在系统浏览器中打开 http/https 链接 */
    openExternal(url: string): Promise<void>
  }
  jiraWindow: {
    /** 打开 Jira 悬浮置顶小窗（需已配置 Jira） */
    open(): Promise<void>
    /** 关闭 Jira 悬浮小窗并记为关闭状态 */
    close(): Promise<void>
    /** 连接测试成功后调用：首次连接（或从未关闭过）时自动打开，用户关闭后不再强行弹出 */
    openOnConnect(): Promise<void>
    isOpen(): Promise<boolean>
    /** 调整 Jira 悬浮小窗尺寸 */
    resize(width: number, height: number): Promise<void>
    /** 读取 Jira 悬浮小窗是否置顶 */
    getAlwaysOnTop(): Promise<boolean>
    /** 设置 Jira 悬浮小窗是否置顶，返回生效后的状态 */
    setAlwaysOnTop(alwaysOnTop: boolean): Promise<boolean>
  }
  app: {
    /** 显示并聚焦主窗口（主窗口被关闭时会重新创建） */
    showMainWindow(): Promise<void>
    /** 读取开机自启状态 */
    getAutoLaunch(): Promise<AutoLaunchStatus>
    /** 开启或关闭开机自启，返回系统实际状态 */
    setAutoLaunch(enabled: boolean): Promise<AutoLaunchStatus>
  }
  events: {
    /** 订阅便签变更（来自任意窗口），返回取消订阅函数 */
    onNotesChanged(callback: (event: NotesEvent) => void): () => void
    onSettingsChanged(callback: (settings: Settings) => void): () => void
    onFontsChanged(callback: (fonts: FontInfo[]) => void): () => void
    onFloatingChanged(callback: (event: FloatingEvent) => void): () => void
    /** 主窗口专用：请求选中某条便签 */
    onRevealNote(callback: (noteId: string) => void): () => void
    onIntegrationsChanged(callback: (config: JiraPublicConfig) => void): () => void
    /** Jira 悬浮小窗打开/关闭状态变化 */
    onJiraWindowChanged(callback: (open: boolean) => void): () => void
  }
}
