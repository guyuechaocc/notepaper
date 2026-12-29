import { screen, type BrowserWindow } from 'electron'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export interface WindowState {
  width: number
  height: number
  x?: number
  y?: number
  maximized: boolean
}

const DEFAULT_STATE: WindowState = { width: 1080, height: 720, maximized: false }
const MIN_WIDTH = 720
const MIN_HEIGHT = 480
const MIN_VISIBLE = 100

function isVisibleOnSomeDisplay(state: WindowState): boolean {
  if (state.x === undefined || state.y === undefined) return false
  const x = state.x
  const y = state.y
  return screen.getAllDisplays().some(({ workArea }) => {
    const overlapX = Math.min(x + state.width, workArea.x + workArea.width) - Math.max(x, workArea.x)
    const overlapY = Math.min(y + state.height, workArea.y + workArea.height) - Math.max(y, workArea.y)
    return overlapX >= MIN_VISIBLE && overlapY >= MIN_VISIBLE
  })
}

/**
 * 读取上次的窗口尺寸/位置；若记录的位置已不在任何屏幕上则回退为默认居中。
 * 返回的 save 用于监听窗口变化并持久化。
 */
export function loadWindowState(userDataDir: string): {
  state: WindowState
  save: (win: BrowserWindow) => void
} {
  const file = join(userDataDir, 'window-state.json')
  let state: WindowState = { ...DEFAULT_STATE }
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<WindowState>
    state = {
      width: typeof raw.width === 'number' ? Math.max(MIN_WIDTH, Math.round(raw.width)) : DEFAULT_STATE.width,
      height: typeof raw.height === 'number' ? Math.max(MIN_HEIGHT, Math.round(raw.height)) : DEFAULT_STATE.height,
      x: typeof raw.x === 'number' ? Math.round(raw.x) : undefined,
      y: typeof raw.y === 'number' ? Math.round(raw.y) : undefined,
      maximized: raw.maximized === true
    }
  } catch {
    // 首次启动或文件损坏，使用默认值
  }
  if (!isVisibleOnSomeDisplay(state)) {
    state.x = undefined
    state.y = undefined
  }

  let timer: ReturnType<typeof setTimeout> | null = null

  const persist = (win: BrowserWindow): void => {
    try {
      const bounds = win.getNormalBounds()
      const next: WindowState = {
        width: bounds.width,
        height: bounds.height,
        x: bounds.x,
        y: bounds.y,
        maximized: win.isMaximized()
      }
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, JSON.stringify(next, null, 2), 'utf8')
    } catch (err) {
      console.error('[window-state] 写入失败', err)
    }
  }

  const scheduleSave = (win: BrowserWindow): void => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => persist(win), 400)
  }

  const save = (win: BrowserWindow): void => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    persist(win)
    win.on('resize', () => scheduleSave(win))
    win.on('move', () => scheduleSave(win))
    win.on('maximize', () => scheduleSave(win))
    win.on('unmaximize', () => scheduleSave(win))
  }

  return { state, save }
}
