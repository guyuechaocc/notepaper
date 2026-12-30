import { app, BrowserWindow, ipcMain, Menu, nativeTheme, protocol, shell, type Tray } from 'electron'
import { join } from 'node:path'
import { IPC, FONT_PROTOCOL } from '@shared/ipc'
import { createStores, type AppStores } from './store'
import { deleteFont, importFont, registerFontProtocol } from './fonts'
import { loadWindowState } from './window-state'
import { FloatingManager } from './floating'
import { broadcast } from './broadcast'
import { IntegrationStore } from './integrations/store'
import { registerIntegrationIpc } from './integrations'
import { JiraWindowManager } from './jira-window'
import { getAutoLaunchStatus, setAutoLaunch } from './autostart'
import { createAppTray } from './tray'
import { keepOutOfTaskbar } from './taskbar'

const isMac = process.platform === 'darwin'

protocol.registerSchemesAsPrivileged([
  {
    scheme: FONT_PROTOCOL,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  }
])

let mainWindow: BrowserWindow | null = null
let mainWindowReady: Promise<void> = Promise.resolve()
let userDataDir = ''
let appTray: Tray | null = null
let trayAvailable = false
let closeToTrayEnabled = true
let isQuitting = false

/** 真正退出应用（同时关闭悬浮便签与 Jira 小窗并落盘数据） */
function quitApp(): void {
  isQuitting = true
  app.quit()
}

function setupMenu(): void {
  if (isMac) {
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }])
    )
    return
  }
  // Windows / Linux：保留编辑快捷键（配合 autoHideMenuBar 隐藏菜单栏）
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: '编辑',
        submenu: [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' }
        ]
      }
    ])
  )
}

function registerIpc(stores: AppStores, floating: FloatingManager): void {
  ipcMain.handle(IPC.notesList, () => stores.notes.list())

  ipcMain.handle(IPC.notesCreate, (_event, patch: unknown) => {
    const note = stores.notes.create(patch)
    broadcast(IPC.eventNotesChanged, { type: 'upsert', note })
    return note
  })

  ipcMain.handle(IPC.notesUpdate, (_event, id: unknown, patch: unknown) => {
    if (typeof id !== 'string') return null
    const note = stores.notes.update(id, patch)
    if (note) broadcast(IPC.eventNotesChanged, { type: 'upsert', note })
    return note
  })

  ipcMain.handle(IPC.notesDelete, (_event, id: unknown) => {
    if (typeof id !== 'string') return
    stores.notes.delete(id)
    floating.close(id)
    broadcast(IPC.eventNotesChanged, { type: 'deleted', id })
  })

  ipcMain.handle(IPC.settingsGet, () => stores.settings.get())

  ipcMain.handle(IPC.settingsUpdate, (_event, patch: unknown) => {
    const settings = stores.settings.update(patch)
    closeToTrayEnabled = settings.closeToTray
    broadcast(IPC.eventSettingsChanged, settings)
    return settings
  })

  ipcMain.handle(IPC.fontsList, () => stores.fonts.list())

  ipcMain.handle(IPC.fontsImport, async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const font = await importFont(win, stores.fonts, userDataDir)
    if (font) broadcast(IPC.eventFontsChanged, stores.fonts.list())
    return font
  })

  ipcMain.handle(IPC.fontsDelete, async (_event, id: unknown) => {
    if (typeof id !== 'string') return
    await deleteFont(stores.fonts, userDataDir, id)
    broadcast(IPC.eventFontsChanged, stores.fonts.list())
  })

  ipcMain.handle(IPC.floatingOpen, (_event, id: unknown) => {
    if (typeof id === 'string') floating.open(id)
  })

  ipcMain.handle(IPC.floatingClose, (_event, id: unknown) => {
    if (typeof id === 'string') floating.close(id)
  })

  ipcMain.handle(IPC.floatingList, () => floating.list())

  ipcMain.handle(IPC.floatingReveal, (_event, id: unknown) => {
    if (typeof id === 'string') return revealInMain(id)
  })

  ipcMain.handle(IPC.floatingResize, (_event, id: unknown, width: unknown, height: unknown) => {
    if (typeof id === 'string') floating.resize(id, width, height)
  })

  ipcMain.handle(IPC.floatingGetAlwaysOnTop, (_event, id: unknown) => {
    return typeof id === 'string' ? floating.getAlwaysOnTop(id) : true
  })

  ipcMain.handle(IPC.floatingSetAlwaysOnTop, (_event, id: unknown, value: unknown) => {
    if (typeof id !== 'string') return false
    return floating.setAlwaysOnTop(id, value)
  })

  ipcMain.handle(IPC.appShowMain, () => {
    focusMainWindow()
  })

  ipcMain.handle(IPC.appGetAutoLaunch, () => getAutoLaunchStatus())

  ipcMain.handle(IPC.appSetAutoLaunch, (_event, enabled: unknown) => {
    if (typeof enabled !== 'boolean') return getAutoLaunchStatus()
    return setAutoLaunch(enabled)
  })
}

function createWindow(dir: string): BrowserWindow {
  const { state, save } = loadWindowState(dir)

  let resolveReady: () => void = () => {}
  mainWindowReady = new Promise<void>((resolve) => {
    resolveReady = resolve
  })

  const win = new BrowserWindow({
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    minWidth: 720,
    minHeight: 480,
    show: false,
    // 托盘可用时主窗口不显示在任务栏 / Dock，只通过托盘恢复；无托盘环境回退到任务栏
    skipTaskbar: trayAvailable,
    title: '便签',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1b1b1f' : '#f6f5f2',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  })

  win.webContents.once('did-finish-load', () => resolveReady())
  win.webContents.once('did-fail-load', () => resolveReady())

  if (trayAvailable) keepOutOfTaskbar(win)

  win.once('ready-to-show', () => {
    if (state.maximized) win.maximize()
    win.show()
  })

  // 仅允许在外部浏览器打开外部链接，禁止应用内新窗口
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  // 启用托盘时点击关闭按钮仅隐藏主窗口
  win.on('close', (event) => {
    if (isQuitting) return
    if (trayAvailable && closeToTrayEnabled) {
      event.preventDefault()
      win.hide()
    }
  })

  save(win)
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null
    // 未隐藏而是真正关闭了主窗口（例如关闭了「最小化到托盘」）：退出整个应用
    if (!isQuitting) quitApp()
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  mainWindow = win
  return win
}

function focusMainWindow(): BrowserWindow {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow(userDataDir)
  }
  const win = mainWindow as BrowserWindow
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
  return win
}

async function revealInMain(noteId: string): Promise<void> {
  const win = focusMainWindow()
  await mainWindowReady
  if (!win.isDestroyed()) {
    win.webContents.send(IPC.eventRevealNote, noteId)
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock()

if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!userDataDir) return
    focusMainWindow()
  })

  let stores: AppStores | null = null
  let floating: FloatingManager | null = null
  let jiraWindow: JiraWindowManager | null = null

  app.whenReady().then(() => {
    userDataDir = app.getPath('userData')
    stores = createStores(userDataDir)
    floating = new FloatingManager(userDataDir, stores.notes)
    const integrationStore = new IntegrationStore(userDataDir)
    const specialWindow = new JiraWindowManager(
      userDataDir,
      () => integrationStore.getJira() !== null
    )
    jiraWindow = specialWindow

    registerFontProtocol(userDataDir)
    setupMenu()
    registerIpc(stores, floating)
    registerIntegrationIpc(integrationStore, specialWindow)

    closeToTrayEnabled = stores.settings.get().closeToTray
    const createdTray = createAppTray({
      showMainWindow: () => focusMainWindow(),
      quit: () => quitApp()
    })
    appTray = createdTray?.tray ?? null
    trayAvailable = createdTray !== null
    if (isMac && trayAvailable) {
      // macOS 隐藏 Dock 图标，仅保留菜单栏托盘图标
      app.dock?.hide()
    }

    createWindow(userDataDir)
    floating.restore()
    specialWindow.restore()

    app.on('activate', () => {
      focusMainWindow()
    })
  })

  app.on('window-all-closed', () => {
    // 托盘常驻时保持后台运行；无托盘环境保持关闭即退出
    if (!isMac && !trayAvailable) app.quit()
  })

  app.on('before-quit', () => {
    isQuitting = true
    floating?.beginQuit()
    jiraWindow?.beginQuit()
    stores?.flushAll()
  })

  app.on('will-quit', () => {
    appTray?.destroy()
    appTray = null
  })
}
