import type { BrowserWindow } from 'electron'
import { existsSync, readFileSync } from 'node:fs'
import { connect, type Socket } from 'node:net'
import { homedir, hostname } from 'node:os'
import { join } from 'node:path'

/**
 * 让窗口不出现在任务栏 / 窗口切换器：
 * - Windows：BrowserWindow 的 skipTaskbar 选项由 Electron 原生处理
 * - macOS：由 app.dock.hide() 全局隐藏 Dock 图标
 * - Linux X11：Electron 的 skipTaskbar 目前没有 X11 实现，这里通过 EWMH
 *   _NET_WM_STATE ClientMessage 请求窗口管理器跳过任务栏与分页器
 */

const X11_AUTH_COOKIE = 'MIT-MAGIC-COOKIE-1'

let warned = false

function warnOnce(message: string, err: unknown): void {
  if (warned) return
  warned = true
  console.warn(`[taskbar] ${message}`, err instanceof Error ? err.message : err)
}

function pad4(length: number): number {
  return (length + 3) & ~3
}

interface DisplayTarget {
  host: string
  displayNumber: number
}

/** 解析 DISPLAY（如 :0、:1.0、unix:0、localhost:10.0） */
function parseDisplay(display: string | undefined): DisplayTarget | null {
  if (!display) return null
  const colon = display.lastIndexOf(':')
  if (colon < 0) return null
  const host = display.slice(0, colon)
  const number = display.slice(colon + 1).split('.')[0]
  if (!/^\d+$/.test(number)) return null
  return { host, displayNumber: Number(number) }
}

function connectX11Socket(target: DisplayTarget): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const { host, displayNumber } = target
    let socket: Socket
    if (!host || host === 'unix') {
      socket = connect({ path: `/tmp/.X11-unix/X${displayNumber}` })
    } else if (host.startsWith('/')) {
      socket = connect({ path: `${host}:${displayNumber}` })
    } else {
      socket = connect({ host, port: 6000 + displayNumber })
    }
    const onError = (err: Error) => reject(err)
    socket.once('error', onError)
    socket.once('connect', () => {
      socket.removeListener('error', onError)
      resolve(socket)
    })
  })
}

interface X11Auth {
  name: string
  data: Buffer
}

/** 从 Xauthority 读取当前 DISPLAY 对应的 MIT-MAGIC-COOKIE-1 */
function readX11Auth(displayNumber: number): X11Auth | null {
  const file = process.env.XAUTHORITY || join(process.env.HOME || homedir(), '.Xauthority')
  if (!existsSync(file)) return null
  let buf: Buffer
  try {
    buf = readFileSync(file)
  } catch {
    return null
  }

  const localHost = hostname()
  let fallback: X11Auth | null = null
  let offset = 0
  while (offset + 2 <= buf.length) {
    const family = buf.readUInt16BE(offset)
    offset += 2
    if (offset + 2 > buf.length) break
    const addressLength = buf.readUInt16BE(offset)
    offset += 2
    if (offset + addressLength + 2 > buf.length) break
    const address = buf.subarray(offset, offset + addressLength).toString('latin1')
    offset += addressLength
    const numberLength = buf.readUInt16BE(offset)
    offset += 2
    if (offset + numberLength + 2 > buf.length) break
    const number = buf.subarray(offset, offset + numberLength).toString('latin1')
    offset += numberLength
    const nameLength = buf.readUInt16BE(offset)
    offset += 2
    if (offset + nameLength + 2 > buf.length) break
    const name = buf.subarray(offset, offset + nameLength).toString('latin1')
    offset += nameLength
    const dataLength = buf.readUInt16BE(offset)
    offset += 2
    if (offset + dataLength > buf.length) break
    const data = Buffer.from(buf.subarray(offset, offset + dataLength))
    offset += dataLength

    if (name !== X11_AUTH_COOKIE) continue
    if (number !== '' && number !== String(displayNumber)) continue
    if (family === 256 && address === localHost) return { name, data }
    if (family === 65535 && !fallback) fallback = { name, data }
  }
  return fallback
}

/** 按请求顺序从 X11 socket 读取指定字节数的响应 */
class X11Reader {
  private buffer = Buffer.alloc(0)
  private pending: {
    size: number
    resolve: (data: Buffer) => void
    reject: (err: Error) => void
  } | null = null
  private failed: Error | null = null

  constructor(socket: Socket) {
    socket.on('data', (chunk) => {
      this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk
      this.flush()
    })
    socket.on('error', (err) => this.fail(err))
    socket.on('close', () => this.fail(new Error('X11 连接已关闭')))
  }

  read(size: number): Promise<Buffer> {
    if (this.failed) return Promise.reject(this.failed)
    if (this.pending) return Promise.reject(new Error('X11 读取冲突'))
    return new Promise((resolve, reject) => {
      this.pending = { size, resolve, reject }
      this.flush()
    })
  }

  private flush(): void {
    const pending = this.pending
    if (!pending || this.buffer.length < pending.size) return
    this.pending = null
    const data = this.buffer.subarray(0, pending.size)
    this.buffer = this.buffer.subarray(pending.size)
    pending.resolve(data)
  }

  private fail(err: Error): void {
    this.failed = err
    const pending = this.pending
    if (pending) {
      this.pending = null
      pending.reject(err)
    }
  }
}

async function openX11Connection(
  target: DisplayTarget
): Promise<{ socket: Socket; reader: X11Reader; root: number }> {
  const socket = await connectX11Socket(target)
  try {
    const reader = new X11Reader(socket)
    const auth = readX11Auth(target.displayNumber)
    const name = Buffer.from(auth?.name ?? '', 'latin1')
    const authData = auth?.data ?? Buffer.alloc(0)

    const setup = Buffer.alloc(12 + pad4(name.length) + pad4(authData.length))
    setup[0] = 0x6c // little-endian
    setup.writeUInt16LE(11, 2) // protocol-major-version
    setup.writeUInt16LE(0, 4) // protocol-minor-version
    setup.writeUInt16LE(name.length, 6)
    setup.writeUInt16LE(authData.length, 8)
    name.copy(setup, 12)
    authData.copy(setup, 12 + pad4(name.length))
    socket.write(setup)

    const head = await reader.read(8)
    const extraLength = head.readUInt16LE(6) * 4
    const extra = extraLength > 0 ? await reader.read(extraLength) : Buffer.alloc(0)
    const response = Buffer.concat([head, extra])
    if (response[0] !== 1) throw new Error('X11 握手失败')
    if (response.length < 40) throw new Error('X11 握手响应不完整')

    const vendorLength = response.readUInt16LE(24)
    const formatCount = response[29]
    const screensOffset = 40 + pad4(vendorLength) + formatCount * 8
    if (screensOffset + 4 > response.length) throw new Error('X11 握手响应缺少屏幕信息')
    const root = response.readUInt32LE(screensOffset)
    return { socket, reader, root }
  } catch (err) {
    socket.destroy()
    throw err
  }
}

async function internAtom(socket: Socket, reader: X11Reader, name: string): Promise<number> {
  const nameBuf = Buffer.from(name, 'ascii')
  const padded = pad4(nameBuf.length)
  const request = Buffer.alloc(8 + padded)
  request[0] = 16 // InternAtom
  request[1] = 0
  request.writeUInt16LE((8 + padded) / 4, 2)
  request.writeUInt16LE(nameBuf.length, 4)
  nameBuf.copy(request, 8)
  socket.write(request)

  const reply = await reader.read(32)
  if (reply[0] !== 1) throw new Error(`InternAtom ${name} 失败`)
  const extraLength = reply.readUInt32LE(4) * 4
  if (extraLength > 0) await reader.read(extraLength)
  return reply.readUInt32LE(8)
}

/** 向窗口管理器发送 _NET_WM_STATE 请求，添加 SKIP_TASKBAR 与 SKIP_PAGER */
async function requestSkipTaskbar(xid: number, display: string): Promise<void> {
  const target = parseDisplay(display)
  if (!target) throw new Error('无法解析 DISPLAY')

  const { socket, reader, root } = await openX11Connection(target)
  try {
    const stateAtom = await internAtom(socket, reader, '_NET_WM_STATE')
    const skipTaskbarAtom = await internAtom(socket, reader, '_NET_WM_STATE_SKIP_TASKBAR')
    const skipPagerAtom = await internAtom(socket, reader, '_NET_WM_STATE_SKIP_PAGER')

    const event = Buffer.alloc(44)
    event[0] = 25 // SendEvent
    event[1] = 0
    event.writeUInt16LE(11, 2)
    event.writeUInt32LE(root, 4)
    // SubstructureRedirectMask | SubstructureNotifyMask
    event.writeUInt32LE(0x00180000, 8)
    // ClientMessage 事件
    event[12] = 33
    event[13] = 32 // format
    event.writeUInt16LE(0, 14)
    event.writeUInt32LE(xid >>> 0, 16)
    event.writeUInt32LE(stateAtom, 20)
    event.writeUInt32LE(1, 24) // _NET_WM_STATE_ADD
    event.writeUInt32LE(skipTaskbarAtom, 28)
    event.writeUInt32LE(skipPagerAtom, 32)
    event.writeUInt32LE(1, 36) // source indication: normal application
    event.writeUInt32LE(0, 40)

    await new Promise<void>((resolve, reject) => {
      socket.write(event, (err) => (err ? reject(err) : resolve()))
    })
    // 给窗口管理器留出处理时间后再关闭连接
    await new Promise<void>((resolve) => setTimeout(resolve, 40))
  } finally {
    socket.destroy()
  }
}

/** 获取窗口的 X11 XID；原生 Wayland 窗口（指针句柄）返回 null */
function getX11WindowId(win: BrowserWindow): number | null {
  try {
    const handle = win.getNativeWindowHandle()
    if (handle.length >= 8) {
      if (handle.readUInt32LE(4) !== 0) return null
      return handle.readUInt32LE(0)
    }
    if (handle.length >= 4) return handle.readUInt32LE(0)
  } catch {
    // 窗口已销毁或尚未创建
  }
  return null
}

/**
 * 请求 Linux X11 窗口管理器把窗口从任务栏隐藏。
 * 窗口显示后需要等待完成映射，窗口管理器才会处理 EWMH 请求，因此延迟并重试一次。
 */
export function ensureHiddenFromTaskbar(win: BrowserWindow): void {
  if (process.platform !== 'linux') return
  const display = process.env.DISPLAY
  if (!display) return

  const apply = () => {
    if (win.isDestroyed() || !win.isVisible()) return
    const xid = getX11WindowId(win)
    if (!xid) return
    void requestSkipTaskbar(xid, display).catch((err) => {
      warnOnce('无法设置 X11 任务栏隐藏状态，窗口仍会显示在任务栏', err)
    })
  }

  setTimeout(apply, 50)
  setTimeout(apply, 400)
}

/** 让窗口在显示期间保持不出现在任务栏（Linux X11 下监听 show 事件重新应用） */
export function keepOutOfTaskbar(win: BrowserWindow): void {
  if (process.platform !== 'linux') return
  win.on('show', () => ensureHiddenFromTaskbar(win))
  if (win.isVisible()) ensureHiddenFromTaskbar(win)
}
