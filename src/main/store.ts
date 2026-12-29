import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { NOTE_COLORS } from '@shared/types'
import type { FontInfo, Note, NoteColor, NotePatch, Settings, ThemeMode } from '@shared/types'

/** 原子写入 + 防抖落盘的 JSON 文件 */
class JsonFile<T> {
  private pending: T | undefined
  private hasPending = false
  private timer: ReturnType<typeof setTimeout> | null = null

  constructor(
    private readonly file: string,
    private readonly debounceMs = 250
  ) {}

  read(): unknown {
    try {
      if (!existsSync(this.file)) return undefined
      return JSON.parse(readFileSync(this.file, 'utf8'))
    } catch (err) {
      console.error(`[store] 读取失败: ${this.file}`, err)
      return undefined
    }
  }

  schedule(data: T): void {
    this.pending = data
    this.hasPending = true
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => this.flush(), this.debounceMs)
  }

  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    if (!this.hasPending) return
    const data = this.pending as T
    this.hasPending = false
    this.pending = undefined
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      const tmp = `${this.file}.tmp`
      writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
      renameSync(tmp, this.file)
    } catch (err) {
      console.error(`[store] 写入失败: ${this.file}`, err)
    }
  }
}

function isNoteColor(value: unknown): value is NoteColor {
  return typeof value === 'string' && (NOTE_COLORS as readonly string[]).includes(value)
}

function sanitizeNote(raw: unknown): Note | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.id !== 'string' || r.id.length === 0) return null
  const now = Date.now()
  return {
    id: r.id,
    title: typeof r.title === 'string' ? r.title : '',
    content: typeof r.content === 'string' ? r.content : '',
    color: isNoteColor(r.color) ? r.color : 'default',
    pinned: r.pinned === true,
    createdAt: typeof r.createdAt === 'number' ? r.createdAt : now,
    updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : now
  }
}

function sanitizePatch(raw: unknown): NotePatch {
  const patch: NotePatch = {}
  if (!raw || typeof raw !== 'object') return patch
  const r = raw as Record<string, unknown>
  if (typeof r.title === 'string') patch.title = r.title
  if (typeof r.content === 'string') patch.content = r.content
  if (isNoteColor(r.color)) patch.color = r.color
  if (typeof r.pinned === 'boolean') patch.pinned = r.pinned
  return patch
}

export class NoteStore {
  private items: Note[]
  private readonly file: JsonFile<Note[]>

  constructor(userDataDir: string) {
    this.file = new JsonFile(join(userDataDir, 'notes.json'))
    this.items = this.load()
  }

  private load(): Note[] {
    const raw = this.file.read()
    if (!Array.isArray(raw)) return []
    return raw.map(sanitizeNote).filter((n): n is Note => n !== null)
  }

  list(): Note[] {
    return this.items.map((n) => ({ ...n }))
  }

  create(raw?: unknown): Note {
    const now = Date.now()
    const p = sanitizePatch(raw)
    const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
    const wantedId = typeof r.id === 'string' ? r.id : ''
    const id =
      wantedId.length > 0 && wantedId.length <= 100 && !this.items.some((n) => n.id === wantedId)
        ? wantedId
        : randomUUID()
    const note: Note = {
      id,
      title: p.title ?? '',
      content: p.content ?? '',
      color: p.color ?? 'default',
      pinned: p.pinned ?? false,
      createdAt: typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : now,
      updatedAt: typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? r.updatedAt : now
    }
    this.items.push(note)
    this.persist()
    return { ...note }
  }

  update(id: string, rawPatch: unknown): Note | null {
    const note = this.items.find((n) => n.id === id)
    if (!note) return null
    Object.assign(note, sanitizePatch(rawPatch), { updatedAt: Date.now() })
    this.persist()
    return { ...note }
  }

  delete(id: string): void {
    const index = this.items.findIndex((n) => n.id === id)
    if (index === -1) return
    this.items.splice(index, 1)
    this.persist()
  }

  private persist(): void {
    this.file.schedule(this.items)
  }

  flush(): void {
    this.file.flush()
  }
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  fontPreset: 'system',
  fontSize: 15,
  closeToTray: true
}

function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark'
}

export class SettingsStore {
  private data: Settings
  private readonly file: JsonFile<Settings>

  constructor(userDataDir: string) {
    this.file = new JsonFile(join(userDataDir, 'settings.json'))
    const raw = this.file.read()
    const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
    this.data = {
      theme: isThemeMode(r.theme) ? r.theme : DEFAULT_SETTINGS.theme,
      fontPreset: typeof r.fontPreset === 'string' && r.fontPreset ? r.fontPreset : DEFAULT_SETTINGS.fontPreset,
      fontSize:
        typeof r.fontSize === 'number' && Number.isFinite(r.fontSize)
          ? Math.min(28, Math.max(12, Math.round(r.fontSize)))
          : DEFAULT_SETTINGS.fontSize,
      closeToTray:
        typeof r.closeToTray === 'boolean' ? r.closeToTray : DEFAULT_SETTINGS.closeToTray
    }
  }

  get(): Settings {
    return { ...this.data }
  }

  update(rawPatch: unknown): Settings {
    if (rawPatch && typeof rawPatch === 'object') {
      const r = rawPatch as Record<string, unknown>
      if (isThemeMode(r.theme)) this.data.theme = r.theme
      if (typeof r.fontPreset === 'string' && r.fontPreset) this.data.fontPreset = r.fontPreset
      if (typeof r.fontSize === 'number' && Number.isFinite(r.fontSize)) {
        this.data.fontSize = Math.min(28, Math.max(12, Math.round(r.fontSize)))
      }
      if (typeof r.closeToTray === 'boolean') this.data.closeToTray = r.closeToTray
      this.file.schedule(this.data)
    }
    return { ...this.data }
  }

  flush(): void {
    this.file.flush()
  }
}

export class FontStore {
  private items: FontInfo[]
  private readonly file: JsonFile<FontInfo[]>

  constructor(userDataDir: string) {
    this.file = new JsonFile(join(userDataDir, 'fonts.json'))
    this.items = this.load()
  }

  private load(): FontInfo[] {
    const raw = this.file.read()
    if (!Array.isArray(raw)) return []
    const result: FontInfo[] = []
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue
      const r = item as Record<string, unknown>
      if (typeof r.id !== 'string' || typeof r.name !== 'string' || typeof r.fileName !== 'string') continue
      result.push({
        id: r.id,
        name: r.name,
        fileName: r.fileName,
        addedAt: typeof r.addedAt === 'number' ? r.addedAt : Date.now()
      })
    }
    return result
  }

  list(): FontInfo[] {
    return this.items.map((f) => ({ ...f }))
  }

  add(font: FontInfo): void {
    this.items.push(font)
    this.file.schedule(this.items)
  }

  find(id: string): FontInfo | undefined {
    return this.items.find((f) => f.id === id)
  }

  remove(id: string): void {
    const index = this.items.findIndex((f) => f.id === id)
    if (index === -1) return
    this.items.splice(index, 1)
    this.file.schedule(this.items)
  }

  flush(): void {
    this.file.flush()
  }
}

export interface AppStores {
  notes: NoteStore
  settings: SettingsStore
  fonts: FontStore
  flushAll(): void
}

export function createStores(userDataDir: string): AppStores {
  const notes = new NoteStore(userDataDir)
  const settings = new SettingsStore(userDataDir)
  const fonts = new FontStore(userDataDir)
  return {
    notes,
    settings,
    fonts,
    flushAll(): void {
      notes.flush()
      settings.flush()
      fonts.flush()
    }
  }
}
