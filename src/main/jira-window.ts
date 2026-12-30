import { BrowserWindow, screen } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { IPC } from '@shared/ipc'
import { broadcast } from './broadcast'
import { ensureHiddenFromTaskbar, keepOutOfTaskbar } from './taskbar'

export const JIRA_WINDOW_WIDTH = 340
export const JIRA_WINDOW_HEIGHT = 440
export const JIRA_WINDOW_MIN_WIDTH = 260
export const JIRA_WINDOW_MIN_HEIGHT = 280

interface StoredJiraWindow {
  open?: unknown
  x?: unknown
  y?: unknown
  width?: unknown
  height?: unknown
  alwaysOnTop?: unknown
}

/**
 * Jira 特殊便签的悬浮小窗：
 * - 默认置顶（可在标题栏切换）、无边框、透明圆角、不占任务栏
 * - 记录开关状态、位置与置顶状态到 special-windows.json，重启后恢复；首次默认打开
 * - 关闭只收起小窗；清除 Jira 配置时由调用方触发关闭
 */
export class JiraWindowManager {
  private win: BrowserWindow | null = null
  private x = Number.NaN
  private y = Number.NaN
  private width = JIRA_WINDOW_WIDTH
  private height = JIRA_WINDOW_HEIGHT
  private alwaysOnTop = true
  private openFlag = false
  private hasStored = false
  private isQuitting = false
  private saveTimer: ReturnType<typeof setTimeout> | null = null
  private readonly file: string

  constructor(
    userDataDir: string,
    private readonly canOpen: () => boolean
  ) {
    this.file = join(userDataDir, 'special-windows.json')
    this.load()
  }

  isOpen(): boolean {
    return Boolean(this.win && !this.win.isDestroyed())
  }

  open(): void {
    if (!this.canOpen()) return

    if (this.win && !this.win.isDestroyed()) {
      if (this.win.isMinimized()) this.win.restore()
      this.win.showInactive()
      return
    }

    const pos = this.resolvePosition()
    this.x = pos.x
    this.y = pos.y

    const win = new BrowserWindow({
      width: this.width,
      height: this.height,
      x: pos.x,
      y: pos.y,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      alwaysOnTop: this.alwaysOnTop,
      skipTaskbar: true,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      hasShadow: false,
      show: false,
      title: 'Jira 未完成',
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false
      }
    })

    if (this.alwaysOnTop) win.setAlwaysOnTop(true, 'floating')
    if (process.platform === 'darwin') {
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    }
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

    this.win = win
    this.openFlag = true
    this.hasStored = true
    keepOutOfTaskbar(win)

    win.once('ready-to-show', () => {
      if (!win.isDestroyed()) {
        win.showInactive()
        ensureHiddenFromTaskbar(win)
      }
    })

    win.on('move', () => {
      if (this.isQuitting || win.isDestroyed()) return
      const bounds = win.getBounds()
      this.x = bounds.x
      this.y = bounds.y
      this.schedulePersist()
    })

    win.on('resize', () => {
      if (this.isQuitting || win.isDestroyed()) return
      const bounds = win.getBounds()
      this.x = bounds.x
      this.y = bounds.y
      this.width = bounds.width
      this.height = bounds.height
      this.schedulePersist()
    })

    win.on('closed', () => {
      if (this.win !== win) return
      this.win = null
      if (this.isQuitting) return
      this.openFlag = false
      this.hasStored = true
      this.persistNow()
      broadcast(IPC.eventJiraWindowChanged, false)
    })

    if (process.env.ELECTRON_RENDERER_URL) {
      const url = new URL(process.env.ELECTRON_RENDERER_URL)
      url.searchParams.set('mode', 'jira-window')
      url.searchParams.set('alwaysOnTop', this.alwaysOnTop ? '1' : '0')
      void win.loadURL(url.toString())
    } else {
      void win.loadFile(join(__dirname, '../renderer/index.html'), {
        query: { mode: 'jira-window', alwaysOnTop: this.alwaysOnTop ? '1' : '0' }
      })
    }

    this.persistNow()
    broadcast(IPC.eventJiraWindowChanged, true)
  }

  /** 按指定尺寸调整小窗（由渲染层右下角拖拽手柄触发），限制最小尺寸与当前屏幕工作区 */
  resize(width: unknown, height: unknown): void {
    const win = this.win
    if (!win || win.isDestroyed()) return
    if (
      typeof width !== 'number' ||
      typeof height !== 'number' ||
      !Number.isFinite(width) ||
      !Number.isFinite(height)
    ) {
      return
    }
    const bounds = win.getBounds()
    const area = screen.getDisplayMatching(bounds).workArea
    const maxWidth = Math.max(JIRA_WINDOW_MIN_WIDTH, area.width)
    const maxHeight = Math.max(JIRA_WINDOW_MIN_HEIGHT, area.height)
    const nextWidth = Math.round(
      Math.min(Math.max(width, JIRA_WINDOW_MIN_WIDTH), maxWidth)
    )
    const nextHeight = Math.round(
      Math.min(Math.max(height, JIRA_WINDOW_MIN_HEIGHT), maxHeight)
    )
    const nextX = Math.min(
      Math.max(bounds.x, area.x),
      Math.max(area.x, area.x + area.width - nextWidth)
    )
    const nextY = Math.min(
      Math.max(bounds.y, area.y),
      Math.max(area.y, area.y + area.height - nextHeight)
    )
    if (
      nextWidth === bounds.width &&
      nextHeight === bounds.height &&
      nextX === bounds.x &&
      nextY === bounds.y
    ) {
      return
    }
    win.setBounds({ x: nextX, y: nextY, width: nextWidth, height: nextHeight })
    this.x = nextX
    this.y = nextY
    this.width = nextWidth
    this.height = nextHeight
    this.schedulePersist()
  }

  /** 读取 Jira 悬浮小窗是否置顶 */
  getAlwaysOnTop(): boolean {
    return this.alwaysOnTop
  }

  /** 设置 Jira 悬浮小窗是否置顶，并持久化到 special-windows.json */
  setAlwaysOnTop(value: unknown): boolean {
    if (typeof value !== 'boolean') return this.alwaysOnTop
    this.alwaysOnTop = value
    const win = this.win
    if (win && !win.isDestroyed()) {
      if (value) win.setAlwaysOnTop(true, 'floating')
      else win.setAlwaysOnTop(false)
    }
    this.schedulePersist()
    return value
  }

  close(): void {
    const win = this.win
    if (!win || win.isDestroyed()) {
      if (!this.hasStored || this.openFlag) {
        this.openFlag = false
        this.hasStored = true
        this.persistNow()
      }
      return
    }
    win.close()
  }

  /** 连接测试成功后调用：首次连接（从未打开或从未关闭）时自动弹出；用户关闭后不再强行弹出 */
  openOnConnect(): void {
    if (!this.canOpen()) return
    if (!this.hasStored || this.openFlag) this.open()
  }

  /** 清除 Jira 配置时调用：关闭小窗并删除恢复记录，下次重新配置后视为首次打开 */
  reset(): void {
    const win = this.win
    this.win = null
    this.hasStored = false
    this.openFlag = false
    this.x = Number.NaN
    this.y = Number.NaN
    this.width = JIRA_WINDOW_WIDTH
    this.height = JIRA_WINDOW_HEIGHT
    this.alwaysOnTop = true
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    if (win && !win.isDestroyed()) win.close()
    this.removeStored()
    broadcast(IPC.eventJiraWindowChanged, false)
  }

  /** 启动时恢复：已配置且上次为打开状态时恢复；首次（无记录）默认打开 */
  restore(): void {
    if (!this.canOpen()) return
    if (!this.hasStored || this.openFlag) this.open()
  }

  /** 应用退出前调用：保留当前开关状态与位置，关闭窗口不再改写记录 */
  beginQuit(): void {
    this.isQuitting = true
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    this.persistNow()
  }

  private resolvePosition(): { x: number; y: number } {
    if (Number.isFinite(this.x) && Number.isFinite(this.y) && this.isVisible(this.x, this.y)) {
      return { x: this.x, y: this.y }
    }
    const area = screen.getPrimaryDisplay().workArea
    return {
      x: Math.round(area.x + area.width - this.width - 48),
      y: Math.round(area.y + 96)
    }
  }

  private isVisible(x: number, y: number): boolean {
    return screen.getAllDisplays().some(({ workArea }) => {
      const overlapX =
        Math.min(x + this.width, workArea.x + workArea.width) - Math.max(x, workArea.x)
      const overlapY =
        Math.min(y + this.height, workArea.y + workArea.height) - Math.max(y, workArea.y)
      return overlapX >= 80 && overlapY >= 60
    })
  }

  private load(): void {
    try {
      if (!existsSync(this.file)) return
      const raw = JSON.parse(readFileSync(this.file, 'utf8')) as unknown
      if (!raw || typeof raw !== 'object') return
      const jira = (raw as Record<string, unknown>).jira as StoredJiraWindow | undefined
      if (!jira || typeof jira !== 'object') return
      this.hasStored = true
      this.openFlag = jira.open === true
      if (typeof jira.x === 'number' && Number.isFinite(jira.x)) this.x = jira.x
      if (typeof jira.y === 'number' && Number.isFinite(jira.y)) this.y = jira.y
      if (typeof jira.width === 'number' && Number.isFinite(jira.width)) {
        this.width = Math.max(JIRA_WINDOW_MIN_WIDTH, Math.round(jira.width))
      }
      if (typeof jira.height === 'number' && Number.isFinite(jira.height)) {
        this.height = Math.max(JIRA_WINDOW_MIN_HEIGHT, Math.round(jira.height))
      }
      if (typeof jira.alwaysOnTop === 'boolean') this.alwaysOnTop = jira.alwaysOnTop
    } catch (err) {
      console.error('[jira-window] 读取窗口状态失败', err instanceof Error ? err.message : err)
    }
  }

  private schedulePersist(): void {
    if (this.isQuitting) return
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      this.persistNow()
    }, 300)
  }

  private removeStored(): void {
    try {
      if (!existsSync(this.file)) return
      const raw = JSON.parse(readFileSync(this.file, 'utf8')) as unknown
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return
      const record = raw as Record<string, unknown>
      if (!('jira' in record)) return
      delete record.jira
      writeFileSync(this.file, JSON.stringify(record, null, 2), 'utf8')
    } catch (err) {
      console.error('[jira-window] 清理窗口状态失败', err instanceof Error ? err.message : err)
    }
  }

  private persistNow(): void {
    // 清除配置后不再写入 jira 记录，避免退出时又生成一条「已关闭」记录
    if (!this.hasStored) return
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      const data = {
        jira: {
          open: this.openFlag,
          x: Number.isFinite(this.x) ? this.x : null,
          y: Number.isFinite(this.y) ? this.y : null,
          width: this.width,
          height: this.height,
          alwaysOnTop: this.alwaysOnTop
        }
      }
      writeFileSync(this.file, JSON.stringify(data, null, 2), 'utf8')
    } catch (err) {
      console.error('[jira-window] 保存窗口状态失败', err instanceof Error ? err.message : err)
    }
  }
}
