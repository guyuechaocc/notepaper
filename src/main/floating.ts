import { BrowserWindow, screen } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { IPC } from '@shared/ipc'
import type { NoteStore } from './store'
import { broadcast } from './broadcast'
import { ensureHiddenFromTaskbar, keepOutOfTaskbar } from './taskbar'

export const FLOAT_WIDTH = 300
export const FLOAT_HEIGHT = 280
export const FLOAT_MIN_WIDTH = 220
export const FLOAT_MIN_HEIGHT = 180

interface StoredFloating {
  noteId: string
  x: number
  y: number
  width?: number
  height?: number
  alwaysOnTop: boolean
}

interface FloatingEntry {
  win: BrowserWindow
  x: number
  y: number
  width: number
  height: number
  alwaysOnTop: boolean
}

/**
 * 悬浮便签小窗管理：
 * - 每条便签至多一个小窗，默认置顶（可在标题栏切换）、无边框、透明圆角
 * - 记录悬浮便签、位置与置顶状态到 floating-windows.json，重启后恢复
 */
export class FloatingManager {
  private readonly entries = new Map<string, FloatingEntry>()
  private readonly file: string
  private isQuitting = false
  private saveTimer: ReturnType<typeof setTimeout> | null = null

  constructor(
    userDataDir: string,
    private readonly notes: NoteStore
  ) {
    this.file = join(userDataDir, 'floating-windows.json')
  }

  list(): string[] {
    return [...this.entries.keys()]
  }

  open(
    noteId: string,
    position?: { x: number; y: number },
    size?: { width: number; height: number },
    alwaysOnTop = true
  ): void {
    const existing = this.entries.get(noteId)
    if (existing) {
      if (existing.win.isDestroyed()) {
        this.entries.delete(noteId)
      } else {
        if (existing.win.isMinimized()) existing.win.restore()
        existing.win.show()
        existing.win.focus()
        return
      }
    }

    if (!this.notes.list().some((n) => n.id === noteId)) return

    const width = this.normalizeWidth(size?.width ?? FLOAT_WIDTH)
    const height = this.normalizeHeight(size?.height ?? FLOAT_HEIGHT)
    const pos = this.resolvePosition(position, width, height)
    const win = new BrowserWindow({
      width,
      height,
      x: pos.x,
      y: pos.y,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      alwaysOnTop,
      skipTaskbar: true,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      hasShadow: false,
      show: false,
      title: '便签',
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false
      }
    })

    if (alwaysOnTop) win.setAlwaysOnTop(true, 'floating')
    if (process.platform === 'darwin') {
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    }
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

    const entry: FloatingEntry = { win, x: pos.x, y: pos.y, width, height, alwaysOnTop }
    this.entries.set(noteId, entry)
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
      entry.x = bounds.x
      entry.y = bounds.y
      this.schedulePersist()
    })

    win.on('resize', () => {
      if (this.isQuitting || win.isDestroyed()) return
      const bounds = win.getBounds()
      entry.x = bounds.x
      entry.y = bounds.y
      entry.width = bounds.width
      entry.height = bounds.height
      this.schedulePersist()
    })

    win.on('closed', () => {
      const current = this.entries.get(noteId)
      if (current !== entry) return
      this.entries.delete(noteId)
      if (!this.isQuitting) {
        this.persistNow()
        broadcast(IPC.eventFloatingChanged, { type: 'closed', noteId })
      }
    })

    if (process.env.ELECTRON_RENDERER_URL) {
      const url = new URL(process.env.ELECTRON_RENDERER_URL)
      url.searchParams.set('mode', 'floating')
      url.searchParams.set('noteId', noteId)
      url.searchParams.set('alwaysOnTop', alwaysOnTop ? '1' : '0')
      void win.loadURL(url.toString())
    } else {
      void win.loadFile(join(__dirname, '../renderer/index.html'), {
        query: { mode: 'floating', noteId, alwaysOnTop: alwaysOnTop ? '1' : '0' }
      })
    }

    this.persistNow()
    broadcast(IPC.eventFloatingChanged, { type: 'opened', noteId })
  }

  /** 按指定尺寸调整悬浮便签小窗（由渲染层右下角拖拽手柄触发） */
  resize(noteId: string, width: unknown, height: unknown): void {
    const entry = this.entries.get(noteId)
    if (!entry || entry.win.isDestroyed()) return
    if (
      typeof width !== 'number' ||
      typeof height !== 'number' ||
      !Number.isFinite(width) ||
      !Number.isFinite(height)
    ) {
      return
    }
    const win = entry.win
    const bounds = win.getBounds()
    const area = screen.getDisplayMatching(bounds).workArea
    const maxWidth = Math.max(FLOAT_MIN_WIDTH, area.width)
    const maxHeight = Math.max(FLOAT_MIN_HEIGHT, area.height)
    const nextWidth = Math.round(Math.min(Math.max(width, FLOAT_MIN_WIDTH), maxWidth))
    const nextHeight = Math.round(Math.min(Math.max(height, FLOAT_MIN_HEIGHT), maxHeight))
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
    entry.x = nextX
    entry.y = nextY
    entry.width = nextWidth
    entry.height = nextHeight
    this.schedulePersist()
  }

  /** 读取悬浮便签小窗是否置顶 */
  getAlwaysOnTop(noteId: string): boolean {
    const entry = this.entries.get(noteId)
    if (!entry || entry.win.isDestroyed()) return true
    return entry.alwaysOnTop
  }

  /** 设置悬浮便签小窗是否置顶，并持久化到 floating-windows.json */
  setAlwaysOnTop(noteId: string, value: unknown): boolean {
    const entry = this.entries.get(noteId)
    if (!entry || entry.win.isDestroyed()) return true
    if (typeof value !== 'boolean') return entry.alwaysOnTop
    entry.alwaysOnTop = value
    if (value) entry.win.setAlwaysOnTop(true, 'floating')
    else entry.win.setAlwaysOnTop(false)
    this.schedulePersist()
    return value
  }

  close(noteId: string): void {
    const entry = this.entries.get(noteId)
    if (!entry) return
    if (entry.win.isDestroyed()) {
      this.entries.delete(noteId)
      return
    }
    entry.win.close()
  }

  /** 应用退出前调用：保留当前悬浮记录，后续窗口关闭不再清理记录 */
  beginQuit(): void {
    this.isQuitting = true
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    this.persistNow()
  }

  /** 启动时恢复上次悬浮的便签（无效便签会被自动忽略并清理记录） */
  restore(): void {
    const stored = this.readStored()
    for (const item of stored) {
      this.open(
        item.noteId,
        { x: item.x, y: item.y },
        item.width && item.height ? { width: item.width, height: item.height } : undefined,
        item.alwaysOnTop
      )
    }
    this.persistNow()
  }

  private normalizeWidth(width: number): number {
    return Math.max(FLOAT_MIN_WIDTH, Math.round(width))
  }

  private normalizeHeight(height: number): number {
    return Math.max(FLOAT_MIN_HEIGHT, Math.round(height))
  }

  private resolvePosition(
    position: { x: number; y: number } | undefined,
    width: number,
    height: number
  ): { x: number; y: number } {
    if (position && this.isVisible(position.x, position.y, width, height)) return position
    const area = screen.getPrimaryDisplay().workArea
    const offset = (this.entries.size % 6) * 32
    return {
      x: Math.round(area.x + area.width - width - 36),
      y: Math.round(area.y + 56 + offset)
    }
  }

  private isVisible(x: number, y: number, width: number, height: number): boolean {
    return screen.getAllDisplays().some(({ workArea }) => {
      const overlapX =
        Math.min(x + width, workArea.x + workArea.width) - Math.max(x, workArea.x)
      const overlapY =
        Math.min(y + height, workArea.y + workArea.height) - Math.max(y, workArea.y)
      return overlapX >= 80 && overlapY >= 60
    })
  }

  private readStored(): StoredFloating[] {
    try {
      if (!existsSync(this.file)) return []
      const raw = JSON.parse(readFileSync(this.file, 'utf8')) as unknown
      if (!Array.isArray(raw)) return []
      const result: StoredFloating[] = []
      for (const item of raw) {
        if (!item || typeof item !== 'object') continue
        const r = item as Record<string, unknown>
        if (
          typeof r.noteId !== 'string' ||
          typeof r.x !== 'number' ||
          typeof r.y !== 'number'
        ) {
          continue
        }
        const width =
          typeof r.width === 'number' && Number.isFinite(r.width) && r.width > 0
            ? this.normalizeWidth(r.width)
            : undefined
        const height =
          typeof r.height === 'number' && Number.isFinite(r.height) && r.height > 0
            ? this.normalizeHeight(r.height)
            : undefined
        const alwaysOnTop = typeof r.alwaysOnTop === 'boolean' ? r.alwaysOnTop : true
        result.push({ noteId: r.noteId, x: r.x, y: r.y, width, height, alwaysOnTop })
      }
      return result
    } catch (err) {
      console.error('[floating] 读取悬浮状态失败', err)
      return []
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

  private persistNow(): void {
    try {
      const data: StoredFloating[] = []
      for (const [noteId, entry] of this.entries) {
        data.push({
          noteId,
          x: entry.x,
          y: entry.y,
          width: entry.width,
          height: entry.height,
          alwaysOnTop: entry.alwaysOnTop
        })
      }
      mkdirSync(dirname(this.file), { recursive: true })
      writeFileSync(this.file, JSON.stringify(data, null, 2), 'utf8')
    } catch (err) {
      console.error('[floating] 保存悬浮状态失败', err)
    }
  }
}
