import { dialog, net, protocol, type BrowserWindow, type OpenDialogOptions } from 'electron'
import { existsSync, mkdirSync } from 'node:fs'
import { copyFile, mkdir, rm, stat } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { basename, extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { FONT_PROTOCOL } from '@shared/ipc'
import type { FontInfo } from '@shared/types'
import type { FontStore } from './store'

const ALLOWED_EXTS = new Set(['.ttf', '.otf', '.woff', '.woff2'])
const MAX_FONT_SIZE = 100 * 1024 * 1024

export function fontsDir(userDataDir: string): string {
  return join(userDataDir, 'fonts')
}

/** 只允许渲染进程通过自定义协议读取字体目录内的字体文件 */
export function registerFontProtocol(userDataDir: string): void {
  const dir = fontsDir(userDataDir)
  mkdirSync(dir, { recursive: true })
  protocol.handle(FONT_PROTOCOL, async (request) => {
    try {
      const url = new URL(request.url)
      const name = basename(decodeURIComponent(url.pathname))
      if (!ALLOWED_EXTS.has(extname(name).toLowerCase())) {
        return new Response('Not found', { status: 404 })
      }
      const filePath = join(dir, name)
      if (!existsSync(filePath)) {
        return new Response('Not found', { status: 404 })
      }
      return net.fetch(pathToFileURL(filePath).toString())
    } catch {
      return new Response('Bad request', { status: 400 })
    }
  })
}

function uniqueName(base: string, existing: FontInfo[]): string {
  const names = new Set(existing.map((f) => f.name))
  let candidate = base
  let index = 2
  while (names.has(candidate)) {
    candidate = `${base} (${index++})`
  }
  return candidate
}

export async function importFont(
  win: BrowserWindow | null,
  store: FontStore,
  userDataDir: string
): Promise<FontInfo | null> {
  const options: OpenDialogOptions = {
    title: '导入字体',
    buttonLabel: '导入',
    properties: ['openFile'],
    filters: [{ name: '字体文件', extensions: ['ttf', 'otf', 'woff', 'woff2'] }]
  }
  const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  if (result.canceled || result.filePaths.length === 0) return null

  const source = result.filePaths[0]
  const ext = extname(source).toLowerCase()
  if (!ALLOWED_EXTS.has(ext)) {
    throw new Error('不支持的字体格式，仅支持 ttf、otf、woff、woff2')
  }
  const info = await stat(source)
  if (!info.isFile() || info.size === 0) {
    throw new Error('无法读取该字体文件')
  }
  if (info.size > MAX_FONT_SIZE) {
    throw new Error('字体文件过大（超过 100MB）')
  }

  const id = randomUUID()
  const fileName = `${id}${ext}`
  const dir = fontsDir(userDataDir)
  await mkdir(dir, { recursive: true })
  await copyFile(source, join(dir, fileName))

  const rawBase = basename(source, extname(source)).trim() || '自定义字体'
  const base = rawBase.slice(0, 60)
  const font: FontInfo = {
    id,
    name: uniqueName(base, store.list()),
    fileName,
    addedAt: Date.now()
  }
  store.add(font)
  return { ...font }
}

export async function deleteFont(store: FontStore, userDataDir: string, id: string): Promise<void> {
  const font = store.find(id)
  if (!font) return
  store.remove(id)
  const filePath = join(fontsDir(userDataDir), basename(font.fileName))
  await rm(filePath, { force: true }).catch((err) => {
    console.error('[fonts] 删除字体文件失败', err)
  })
}
