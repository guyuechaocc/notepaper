import { app } from 'electron'
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { AutoLaunchStatus } from '@shared/types'

const LINUX_DESKTOP_FILE = 'notepaper.desktop'
const DEV_UNAVAILABLE_REASON = '仅打包后的应用支持开机自动启动'

function linuxAutostartFile(): string {
  return join(app.getPath('appData'), 'autostart', LINUX_DESKTOP_FILE)
}

/** AppImage 运行时 process.execPath 指向临时挂载目录，需改用 .AppImage 文件本身路径 */
function linuxExecPath(): string {
  const appImage = process.env.APPIMAGE?.trim()
  return appImage || process.execPath
}

/** 按 Desktop Entry 规范转义 Exec 路径 */
function quoteExec(path: string): string {
  const clean = path.replace(/[\r\n]/g, '')
  const escaped = clean.replace(/([\\"`$])/g, '\\$1').replace(/%/g, '%%')
  return `"${escaped}"`
}

function unavailable(): AutoLaunchStatus {
  return { available: false, enabled: false, reason: DEV_UNAVAILABLE_REASON }
}

function failure(fallback: AutoLaunchStatus, message: string, err: unknown): AutoLaunchStatus {
  console.error(`[autostart] ${message}`, err instanceof Error ? err.message : err)
  return { ...fallback, reason: '设置失败，请检查系统权限后重试' }
}

/** 读取开机自启状态：以操作系统实际配置为准 */
export function getAutoLaunchStatus(): AutoLaunchStatus {
  if (!app.isPackaged) return unavailable()

  if (process.platform === 'linux') {
    return { available: true, enabled: existsSync(linuxAutostartFile()) }
  }

  if (process.platform === 'darwin') {
    try {
      return { available: true, enabled: app.getLoginItemSettings().openAtLogin }
    } catch (err) {
      console.error(
        '[autostart] 读取开机自启状态失败',
        err instanceof Error ? err.message : err
      )
      return { available: false, enabled: false, reason: '无法读取系统登录项' }
    }
  }

  if (process.platform === 'win32') {
    try {
      return {
        available: true,
        enabled: app.getLoginItemSettings({ path: process.execPath, args: [] }).openAtLogin
      }
    } catch (err) {
      console.error(
        '[autostart] 读取开机自启状态失败',
        err instanceof Error ? err.message : err
      )
      return { available: false, enabled: false, reason: '无法读取系统登录项' }
    }
  }

  return unavailable()
}

/** 设置开机自启：Linux 写 XDG autostart desktop 文件，Windows / macOS 使用系统登录项 */
export function setAutoLaunch(enabled: boolean): AutoLaunchStatus {
  if (!app.isPackaged) return unavailable()

  if (process.platform === 'linux') {
    const file = linuxAutostartFile()
    try {
      if (enabled) {
        mkdirSync(dirname(file), { recursive: true })
        const content = [
          '[Desktop Entry]',
          'Type=Application',
          'Name=Notepaper',
          'Comment=简洁跨平台的桌面便签应用',
          `Exec=${quoteExec(linuxExecPath())}`,
          'Terminal=false',
          'X-GNOME-Autostart-enabled=true',
          ''
        ].join('\n')
        writeFileSync(file, content, 'utf8')
      } else if (existsSync(file)) {
        unlinkSync(file)
      }
    } catch (err) {
      return failure({ available: true, enabled: existsSync(file) }, '设置开机自启失败', err)
    }
    return { available: true, enabled: existsSync(file) }
  }

  if (process.platform === 'darwin') {
    try {
      app.setLoginItemSettings({ openAtLogin: enabled })
      return { available: true, enabled: app.getLoginItemSettings().openAtLogin }
    } catch (err) {
      return failure(getAutoLaunchStatus(), '设置开机自启失败', err)
    }
  }

  if (process.platform === 'win32') {
    const options = { path: process.execPath, args: [] }
    try {
      app.setLoginItemSettings({ ...options, openAtLogin: enabled })
      return {
        available: true,
        enabled: app.getLoginItemSettings(options).openAtLogin
      }
    } catch (err) {
      return failure(getAutoLaunchStatus(), '设置开机自启失败', err)
    }
  }

  return unavailable()
}
