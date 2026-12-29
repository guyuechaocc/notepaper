<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { JiraPublicConfig, Note, NotePatch } from '@shared/types'
import Sidebar from './components/Sidebar.vue'
import NoteEditor from './components/NoteEditor.vue'
import JiraNoteView from './components/JiraNoteView.vue'
import SettingsDialog from './components/SettingsDialog.vue'
import BaseIcon from './components/BaseIcon.vue'
import { JIRA_NOTE_ID, useNotes } from './composables/useNotes'
import { useAppearance } from './composables/useAppearance'
import { EMPTY_JIRA_CONFIG, useIntegrations } from './composables/useIntegrations'
import { friendlyError } from './lib/errors'

const {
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
} = useNotes()

const {
  settings,
  fonts,
  appStyle,
  init: initAppearance,
  dispose: disposeAppearance,
  updateSettings,
  setFonts
} = useAppearance()

const {
  config: jiraConfig,
  issues: jiraIssues,
  loading: jiraLoading,
  error: jiraError,
  fetchedAt: jiraFetchedAt,
  truncated: jiraTruncated,
  init: initIntegrations,
  refresh: refreshJira,
  applyConfig: applyJiraConfig,
  dispose: disposeIntegrations
} = useIntegrations()

const settingsOpen = ref(false)
const now = ref(Date.now())
const floatingIds = ref<Set<string>>(new Set())
const jiraWindowOpen = ref(false)

const sidebarRef = ref<InstanceType<typeof Sidebar> | null>(null)
const editorRef = ref<InstanceType<typeof NoteEditor> | null>(null)

// ---------- 自定义字体管理 ----------
const importingFont = ref(false)

async function handleImportFont(): Promise<void> {
  if (importingFont.value) return
  importingFont.value = true
  try {
    const font = await window.api.fonts.import()
    if (!font) return
    await setFonts([...fonts.value, font])
    updateSettings({ fontPreset: `custom:${font.id}` })
    showToast(`已导入并应用字体「${font.name}」`)
  } catch (err) {
    console.error('[fonts] 导入字体失败', err)
    showToast(friendlyError(err, '导入字体失败'))
  } finally {
    importingFont.value = false
  }
}

async function handleDeleteFont(id: string): Promise<void> {
  const font = fonts.value.find((f) => f.id === id)
  if (!font) return
  try {
    await window.api.fonts.delete(id)
    await setFonts(fonts.value.filter((f) => f.id !== id))
    const wasCurrent = settings.value.fontPreset === `custom:${id}`
    if (wasCurrent) updateSettings({ fontPreset: 'system' })
    showToast(wasCurrent ? `已删除字体「${font.name}」，已恢复系统字体` : `已删除字体「${font.name}」`)
  } catch (err) {
    console.error('[fonts] 删除字体失败', err)
    showToast(friendlyError(err, '删除字体失败'))
  }
}

// ---------- Toast 与撤销 ----------
interface ToastState {
  id: number
  message: string
  actionLabel?: string
  onAction?: () => void
}

const toast = ref<ToastState | null>(null)
let toastTimer: ReturnType<typeof setTimeout> | null = null
let toastSeq = 0

function showToast(
  message: string,
  options?: { actionLabel?: string; onAction?: () => void; duration?: number }
): void {
  if (toastTimer) clearTimeout(toastTimer)
  toastSeq += 1
  toast.value = {
    id: toastSeq,
    message,
    actionLabel: options?.actionLabel,
    onAction: options?.onAction
  }
  toastTimer = setTimeout(() => {
    toast.value = null
    toastTimer = null
  }, options?.duration ?? 4500)
}

function runToastAction(): void {
  const current = toast.value
  if (!current) return
  if (toastTimer) {
    clearTimeout(toastTimer)
    toastTimer = null
  }
  toast.value = null
  current.onAction?.()
}

// ---------- 便签操作 ----------
function noteTitle(note: Note): string {
  const title = note.title.trim()
  const source = title || note.content.trim().replace(/\s+/g, ' ')
  if (!source) return '无标题便签'
  return source.length > 12 ? `${source.slice(0, 12)}…` : source
}

async function handleCreate(): Promise<void> {
  try {
    await createNote()
    settingsOpen.value = false
    await nextTick()
    editorRef.value?.focusTitle()
  } catch (err) {
    console.error('[notes] 新建便签失败', err)
    showToast('新建便签失败')
  }
}

function handleUpdate(patch: NotePatch): void {
  if (!selectedNote.value) return
  patchNote(selectedNote.value.id, patch)
}

function handleDelete(id: string): void {
  const removed = removeNote(id)
  if (!removed) return
  showToast(`已删除「${noteTitle(removed)}」`, {
    actionLabel: '撤销',
    duration: 6000,
    onAction: () => {
      void restoreNote(removed).catch((err) => {
        console.error('[notes] 恢复便签失败', err)
        showToast('恢复便签失败')
      })
    }
  })
}

// ---------- 悬浮小窗 ----------
async function toggleFloating(id: string): Promise<void> {
  try {
    if (floatingIds.value.has(id)) {
      await window.api.floating.close(id)
    } else {
      await window.api.floating.open(id)
    }
  } catch (err) {
    console.error('[floating] 切换悬浮小窗失败', err)
    showToast('切换悬浮小窗失败')
  }
}

// ---------- Jira 集成 ----------
function handleJiraSaved(next: JiraPublicConfig): void {
  applyJiraConfig(next)
}

function handleJiraCleared(): void {
  applyJiraConfig({ ...EMPTY_JIRA_CONFIG })
}

async function toggleJiraFloating(): Promise<void> {
  try {
    if (jiraWindowOpen.value) {
      await window.api.jiraWindow.close()
    } else {
      await window.api.jiraWindow.open()
    }
  } catch (err) {
    console.error('[jira-window] 切换 Jira 悬浮小窗失败', err)
    showToast('切换 Jira 悬浮小窗失败')
  }
}

watch(
  () => jiraConfig.value.configured,
  (configured) => {
    if (!configured && selectedId.value === JIRA_NOTE_ID) {
      selectedId.value = sortedNotes.value[0]?.id ?? null
    }
  }
)

// ---------- 快捷键 ----------
function onKeydown(event: KeyboardEvent): void {
  const mod = event.ctrlKey || event.metaKey
  const key = event.key.toLowerCase()
  if (mod && !event.altKey && !event.shiftKey && key === 'n') {
    event.preventDefault()
    void handleCreate()
  } else if (mod && !event.altKey && !event.shiftKey && key === 'f') {
    event.preventDefault()
    sidebarRef.value?.focusSearch()
  } else if (event.key === 'Escape' && settingsOpen.value) {
    settingsOpen.value = false
  }
}

// ---------- 生命周期 ----------
let clockTimer: ReturnType<typeof setInterval> | null = null
let unsubNotes: (() => void) | null = null
let unsubFloating: (() => void) | null = null
let unsubReveal: (() => void) | null = null
let unsubJiraWindow: (() => void) | null = null

onMounted(async () => {
  window.addEventListener('keydown', onKeydown)
  clockTimer = setInterval(() => {
    now.value = Date.now()
  }, 30_000)

  unsubNotes = window.api.events.onNotesChanged((event) => {
    if (event.type === 'upsert') {
      upsertNote(event.note)
    } else {
      removeRemoteNote(event.id)
    }
  })

  unsubFloating = window.api.events.onFloatingChanged((event) => {
    const next = new Set(floatingIds.value)
    if (event.type === 'opened') next.add(event.noteId)
    else next.delete(event.noteId)
    floatingIds.value = next
  })

  unsubReveal = window.api.events.onRevealNote((id) => {
    if (!notes.value.some((n) => n.id === id)) return
    query.value = ''
    selectedId.value = id
    settingsOpen.value = false
  })

  unsubJiraWindow = window.api.events.onJiraWindowChanged((open) => {
    jiraWindowOpen.value = open
  })

  try {
    await initAppearance()
    const [ids, jiraOpen] = await Promise.all([
      window.api.floating.list(),
      window.api.jiraWindow.isOpen(),
      load()
    ])
    floatingIds.value = new Set(ids)
    jiraWindowOpen.value = jiraOpen
  } catch (err) {
    console.error('[app] 初始化失败', err)
    showToast('加载本地数据失败')
  }

  void initIntegrations()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  unsubNotes?.()
  unsubFloating?.()
  unsubReveal?.()
  unsubJiraWindow?.()
  disposeAppearance()
  disposeIntegrations()
  if (clockTimer) clearInterval(clockTimer)
  if (toastTimer) clearTimeout(toastTimer)
})
</script>

<template>
  <div class="flex h-full w-full overflow-hidden bg-canvas text-ink" :style="appStyle">
    <Sidebar
      ref="sidebarRef"
      :notes="filteredNotes"
      :total="notes.length"
      :query="query"
      :selected-id="selectedId"
      :now="now"
      :jira-config="jiraConfig"
      :jira-issue-count="jiraIssues.length"
      :jira-loading="jiraLoading"
      :jira-error="jiraError"
      @update:query="query = $event"
      @select="selectedId = $event"
      @create="handleCreate"
      @open-settings="settingsOpen = true"
    />

    <main class="flex min-w-0 flex-1 flex-col">
      <JiraNoteView
        v-if="jiraConfig.configured && selectedId === JIRA_NOTE_ID"
        :issues="jiraIssues"
        :loading="jiraLoading"
        :error="jiraError"
        :fetched-at="jiraFetchedAt"
        :truncated="jiraTruncated"
        :floating="jiraWindowOpen"
        @refresh="refreshJira"
        @toggle-floating="toggleJiraFloating"
        @open-settings="settingsOpen = true"
      />

      <NoteEditor
        v-else-if="selectedNote"
        :key="selectedNote.id"
        ref="editorRef"
        :note="selectedNote"
        :floating="floatingIds.has(selectedNote.id)"
        @update="handleUpdate"
        @delete="handleDelete(selectedNote.id)"
        @toggle-floating="toggleFloating(selectedNote.id)"
      />

      <div
        v-else
        class="flex flex-1 flex-col items-center justify-center bg-surface px-6 text-center"
      >
        <div
          class="flex h-16 w-16 items-center justify-center rounded-2xl bg-accent-soft text-accent"
        >
          <BaseIcon name="note" :size="30" :stroke-width="1.5" />
        </div>
        <h2 class="mt-5 text-[17px] font-semibold">
          {{ notes.length === 0 ? '记录下第一个想法' : '选择一条便签开始编辑' }}
        </h2>
        <p class="mt-1.5 max-w-[280px] text-[13px] leading-relaxed text-subtle">
          {{
            notes.length === 0
              ? '随手写下待办、灵感或片段，所有内容都会自动保存在本机。'
              : '从左侧列表中挑选一条便签，或新建一条空白便签。'
          }}
        </p>
        <button
          type="button"
          class="mt-6 flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-[13px] font-medium text-white shadow-sm transition-all hover:brightness-105 active:scale-[0.98]"
          @click="handleCreate"
        >
          <BaseIcon name="plus" :size="16" :stroke-width="2.2" />
          <span>新建便签</span>
        </button>
      </div>
    </main>

    <SettingsDialog
      v-if="settingsOpen"
      :settings="settings"
      :fonts="fonts"
      :jira="jiraConfig"
      @update="updateSettings"
      @import-font="handleImportFont"
      @delete-font="handleDeleteFont"
      @jira-saved="handleJiraSaved"
      @jira-cleared="handleJiraCleared"
      @close="settingsOpen = false"
    />

    <Transition name="toast">
      <div
        v-if="toast"
        :key="toast.id"
        role="status"
        class="fixed bottom-7 left-1/2 z-[60] flex max-w-[calc(100vw-48px)] -translate-x-1/2 items-center gap-3 rounded-xl bg-ink px-4 py-2.5 text-[13px] text-canvas shadow-[var(--shadow-soft)]"
      >
        <span class="truncate">{{ toast.message }}</span>
        <button
          v-if="toast.actionLabel"
          type="button"
          class="flex shrink-0 items-center gap-1 font-semibold text-accent transition-opacity hover:opacity-80"
          @click="runToastAction"
        >
          <BaseIcon name="undo" :size="13" :stroke-width="2.2" />
          <span>{{ toast.actionLabel }}</span>
        </button>
      </div>
    </Transition>
  </div>
</template>
