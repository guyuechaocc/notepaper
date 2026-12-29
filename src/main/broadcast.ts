import { BrowserWindow } from 'electron'

/** 向所有存活的窗口广播事件（主窗口与悬浮小窗） */
export function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed()) continue
    win.webContents.send(channel, payload)
  }
}
