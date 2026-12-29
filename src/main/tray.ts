import { Menu, Tray, app, nativeImage, type NativeImage } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export interface TrayCallbacks {
  showMainWindow: () => void
  quit: () => void
}

export interface AppTray {
  tray: Tray
  available: true
}

/** 在开发与打包环境下查找托盘图标 */
function resolveTrayIconPath(): string | null {
  const candidates = app.isPackaged
    ? [join(process.resourcesPath, 'icon.png')]
    : [
        join(__dirname, '../../resources/icon.png'),
        join(process.cwd(), 'resources/icon.png'),
        join(app.getAppPath(), 'resources/icon.png')
      ]
  return candidates.find((file) => existsSync(file)) ?? null
}

function loadTrayImage(): NativeImage {
  const iconPath = resolveTrayIconPath()
  if (!iconPath) throw new Error('未找到托盘图标 resources/icon.png')
  const image = nativeImage.createFromPath(iconPath)
  if (image.isEmpty()) throw new Error(`托盘图标加载失败: ${iconPath}`)
  // 托盘图标使用较小尺寸；Linux 面板通常为 22px，macOS 菜单栏为 16pt
  const size = process.platform === 'linux' ? 22 : 16
  return image.resize({ width: size, height: size })
}

/**
 * 创建系统托盘图标与菜单。失败时返回 null，由调用方降级为关闭即退出。
 */
export function createAppTray(callbacks: TrayCallbacks): AppTray | null {
  try {
    const tray = new Tray(loadTrayImage())
    tray.setToolTip('Notepaper 便签')

    const menu = Menu.buildFromTemplate([
      {
        label: '显示主窗口',
        click: () => callbacks.showMainWindow()
      },
      { type: 'separator' },
      {
        label: '退出 Notepaper',
        click: () => callbacks.quit()
      }
    ])
    tray.setContextMenu(menu)

    // Windows / Linux：左键单击恢复主窗口；macOS 单击默认弹出菜单，菜单中可显示主窗口
    tray.on('click', () => callbacks.showMainWindow())
    tray.on('double-click', () => callbacks.showMainWindow())

    return { tray, available: true }
  } catch (err) {
    console.error('[tray] 创建系统托盘失败', err instanceof Error ? err.message : err)
    return null
  }
}
