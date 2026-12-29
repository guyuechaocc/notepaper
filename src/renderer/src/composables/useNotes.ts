import { computed, ref } from 'vue'
import type { Note, NotePatch } from '@shared/types'

/** 侧栏特殊 Jira 便签的固定选中 id（不写入 notes.json） */
export const JIRA_NOTE_ID = 'special:jira'

export function useNotes() {
  const notes = ref<Note[]>([])
  const query = ref('')
  const selectedId = ref<string | null>(null)

  /** 置顶优先，其次按最近编辑时间倒序 */
  const sortedNotes = computed(() =>
    [...notes.value].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
      return b.updatedAt - a.updatedAt
    })
  )

  const filteredNotes = computed(() => {
    const q = query.value.trim().toLowerCase()
    if (!q) return sortedNotes.value
    return sortedNotes.value.filter(
      (n) => n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q)
    )
  })

  const selectedNote = computed(() => notes.value.find((n) => n.id === selectedId.value) ?? null)

  async function load(): Promise<void> {
    notes.value = await window.api.notes.list()
    if (selectedId.value && !notes.value.some((n) => n.id === selectedId.value)) {
      selectedId.value = null
    }
    if (!selectedId.value) {
      selectedId.value = sortedNotes.value[0]?.id ?? null
    }
  }

  async function createNote(): Promise<Note> {
    const note = await window.api.notes.create()
    if (!notes.value.some((n) => n.id === note.id)) {
      notes.value.push(note)
    }
    query.value = ''
    selectedId.value = note.id
    return note
  }

  /** 乐观更新：先改本地状态，再通知主进程（主进程会防抖落盘并广播给其它窗口） */
  function patchNote(id: string, patch: NotePatch): void {
    const note = notes.value.find((n) => n.id === id)
    if (!note) return
    Object.assign(note, patch)
    note.updatedAt = Date.now()
    void window.api.notes.update(id, patch)
  }

  function removeLocal(id: string): Note | null {
    const index = notes.value.findIndex((n) => n.id === id)
    if (index === -1) return null

    const visibleBefore = filteredNotes.value
    const pos = visibleBefore.findIndex((n) => n.id === id)
    const [removed] = notes.value.splice(index, 1)

    if (selectedId.value === id) {
      const remaining = visibleBefore.filter((n) => n.id !== id)
      const next = remaining[Math.min(Math.max(pos, 0), remaining.length - 1)]
      selectedId.value = next?.id ?? null
    }
    return removed
  }

  /** 删除并返回被删便签（用于撤销），同时选中相邻的下一条 */
  function removeNote(id: string): Note | null {
    const removed = removeLocal(id)
    if (!removed) return null
    void window.api.notes.delete(id)
    return removed
  }

  async function restoreNote(snapshot: Note): Promise<Note> {
    const note = await window.api.notes.create({ ...snapshot })
    if (!notes.value.some((n) => n.id === note.id)) {
      notes.value.push(note)
    }
    query.value = ''
    selectedId.value = note.id
    return note
  }

  /** 处理来自其它窗口（如悬浮小窗）的便签新增 / 修改广播 */
  function upsertNote(note: Note): void {
    const existing = notes.value.find((n) => n.id === note.id)
    if (existing) {
      Object.assign(existing, note)
    } else {
      notes.value.push({ ...note })
    }
  }

  /** 处理来自其它窗口的便签删除广播 */
  function removeRemoteNote(id: string): void {
    removeLocal(id)
  }

  return {
    notes,
    query,
    selectedId,
    sortedNotes,
    filteredNotes,
    selectedNote,
    load,
    createNote,
    patchNote,
    removeNote,
    restoreNote,
    upsertNote,
    removeRemoteNote
  }
}
