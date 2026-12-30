<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Note, NoteColor, NotePatch } from '@shared/types'
import { NOTE_COLORS } from '@shared/types'
import { useAppearance } from './composables/useAppearance'
import { formatClock } from './lib/time'
import { useWindowResize } from './composables/useWindowResize'
import BaseIcon from './components/BaseIcon.vue'

const params = new URLSearchParams(window.location.search)
const noteId = params.get('noteId') ?? ''
const alwaysOnTop = ref(params.get('alwaysOnTop') !== '0')

const { appStyle, init: initAppearance, dispose } = useAppearance()

const note = ref<Note | null>(null)
const paletteOpen = ref(false)

const { resizing, onPointerDown: onResizePointerDown } = useWindowResize({
  minWidth: 220,
  minHeight: 180,
  onResize: (width, height) => window.api.floating.resize(noteId, width, height)
})

let unsubscribeNotes: (() => void) | null = null
let closing = false

const colorLabels: Record<NoteColor, string> = {
  default: '默认',
  yellow: '明黄',
  green: '浅绿',
  blue: '天蓝',
  pink: '樱粉',
  purple: '淡紫'
}

const charCount = computed(() =>
  note.value ? (note.value.title + note.value.content).replace(/\s/g, '').length : 0
)

function patch(partial: NotePatch): void {
  const current = note.value
  if (!current) return
  Object.assign(current, partial)
  current.updatedAt = Date.now()
  void window.api.notes.update(current.id, partial)
}

function onTitleInput(event: Event): void {
  patch({ title: (event.target as HTMLInputElement).value })
}

function onBodyInput(event: Event): void {
  patch({ content: (event.target as HTMLTextAreaElement).value })
}

function pickColor(color: NoteColor): void {
  patch({ color })
  paletteOpen.value = false
}

async function closeWindow(): Promise<void> {
  if (closing) return
  closing = true
  await window.api.floating.close(noteId).catch(() => {})
}

async function revealInMain(): Promise<void> {
  if (closing) return
  closing = true
  try {
    await window.api.floating.reveal(noteId)
  } catch (err) {
    console.error('[floating] 回到主窗口失败', err)
  } finally {
    await window.api.floating.close(noteId).catch(() => {})
  }
}

async function toggleAlwaysOnTop(): Promise<void> {
  const next = !alwaysOnTop.value
  alwaysOnTop.value = next
  try {
    alwaysOnTop.value = await window.api.floating.setAlwaysOnTop(noteId, next)
  } catch (err) {
    alwaysOnTop.value = !next
    console.error('[floating] 切换置顶状态失败', err)
  }
}

onMounted(async () => {
  try {
    await initAppearance()
  } catch (err) {
    console.error('[floating] 初始化外观失败', err)
  }

  try {
    const list = await window.api.notes.list()
    const found = list.find((n) => n.id === noteId)
    if (!found) {
      await closeWindow()
      return
    }
    note.value = { ...found }
  } catch (err) {
    console.error('[floating] 加载便签失败', err)
    await closeWindow()
    return
  }

  unsubscribeNotes = window.api.events.onNotesChanged((event) => {
    if (event.type === 'upsert' && event.note.id === noteId) {
      if (!note.value) note.value = { ...event.note }
      else Object.assign(note.value, event.note)
    } else if (event.type === 'deleted' && event.id === noteId) {
      void closeWindow()
    }
  })

  void window.api.floating
    .getAlwaysOnTop(noteId)
    .then((value) => {
      alwaysOnTop.value = value
    })
    .catch((err) => {
      console.error('[floating] 读取置顶状态失败', err)
    })
})

onBeforeUnmount(() => {
  unsubscribeNotes?.()
  dispose()
})
</script>

<template>
  <div class="h-full w-full p-2" :style="appStyle">
    <section
      v-if="note"
      class="relative flex h-full w-full flex-col overflow-hidden rounded-[16px] border shadow-[0_8px_24px_rgba(0,0,0,0.18)] transition-colors duration-300"
      :data-tone="note.color"
      :style="{ backgroundColor: 'var(--tone-bg)', borderColor: 'var(--tone-line)' }"
    >
      <!-- 拖动条 -->
      <header class="drag-bar flex h-9 shrink-0 items-center gap-1.5 pl-3.5 pr-2">
        <BaseIcon name="note" :size="11" class="text-faint" />
        <span class="min-w-0 flex-1 truncate text-[11.5px] font-medium text-subtle">
          {{ note.title.trim() || '悬浮便签' }}
        </span>

        <div class="no-drag relative flex items-center gap-0.5">
          <button
            type="button"
            class="float-btn"
            :class="{ 'is-active': alwaysOnTop }"
            :title="alwaysOnTop ? '取消置顶' : '置顶显示'"
            :aria-label="alwaysOnTop ? '取消置顶' : '置顶显示'"
            :aria-pressed="alwaysOnTop"
            @click="toggleAlwaysOnTop"
          >
            <BaseIcon name="pin" :size="13" />
          </button>
          <button
            type="button"
            class="float-btn"
            title="便签颜色"
            aria-label="便签颜色"
            @click="paletteOpen = !paletteOpen"
          >
            <span
              class="h-3 w-3 rounded-full ring-1 ring-black/10 dark:ring-white/15"
              :style="{ backgroundColor: 'var(--tone-accent)' }"
            ></span>
          </button>
          <button
            type="button"
            class="float-btn"
            title="回到主窗口"
            aria-label="回到主窗口"
            @click="revealInMain"
          >
            <BaseIcon name="expand" :size="12" />
          </button>
          <button
            type="button"
            class="float-btn hover:bg-danger/10 hover:text-danger"
            title="关闭悬浮窗"
            aria-label="关闭悬浮窗"
            @click="closeWindow"
          >
            <BaseIcon name="x" :size="14" />
          </button>

          <Transition name="pop">
            <div
              v-if="paletteOpen"
              class="absolute right-0 top-7 z-30 flex items-center gap-0.5 rounded-xl border border-line bg-elevated p-1.5 shadow-[var(--shadow-soft)]"
            >
              <button
                v-for="color in NOTE_COLORS"
                :key="color"
                type="button"
                class="flex h-6 w-6 items-center justify-center rounded-full transition-transform hover:scale-110"
                :data-tone="color"
                :title="colorLabels[color]"
                :aria-label="colorLabels[color]"
                @click="pickColor(color)"
              >
                <span
                  class="flex h-[18px] w-[18px] items-center justify-center rounded-full ring-1 ring-black/10 dark:ring-white/15"
                  :style="{ backgroundColor: 'var(--tone-accent)' }"
                >
                  <BaseIcon
                    v-if="note.color === color"
                    name="check"
                    :size="10"
                    :stroke-width="3"
                    class="text-white/95"
                  />
                </span>
              </button>
            </div>
          </Transition>
          <div
            v-if="paletteOpen"
            class="fixed inset-0 z-20"
            aria-hidden="true"
            @click="paletteOpen = false"
          ></div>
        </div>
      </header>

      <!-- 编辑区 -->
      <div class="flex min-h-0 flex-1 flex-col px-4 pb-1 pt-0.5">
        <input
          :value="note.title"
          type="text"
          placeholder="标题"
          spellcheck="false"
          aria-label="便签标题"
          class="note-text w-full shrink-0 border-0 bg-transparent p-0 font-semibold placeholder:font-semibold"
          :style="{ fontSize: 'calc(var(--note-font-size) * 1.25)', lineHeight: '1.35' }"
          @input="onTitleInput"
        />
        <textarea
          :value="note.content"
          placeholder="写点什么…"
          spellcheck="false"
          aria-label="便签内容"
          class="note-text mt-1.5 min-h-0 w-full flex-1 resize-none border-0 bg-transparent p-0"
          :style="{ fontSize: 'calc(var(--note-font-size) * 0.93)', lineHeight: '1.65' }"
          @input="onBodyInput"
        ></textarea>
      </div>

      <footer
        class="flex shrink-0 items-center justify-between pb-2.5 pl-4 pr-5 pt-1 text-[10.5px] text-faint"
      >
        <span>已自动保存 · {{ formatClock(note.updatedAt) }}</span>
        <span class="tabular-nums">{{ charCount }} 字</span>
      </footer>

      <div
        class="resize-handle no-drag"
        :class="{ 'is-active': resizing }"
        role="separator"
        aria-label="拖动调整窗口大小"
        title="拖动调整大小"
        @pointerdown="onResizePointerDown"
      >
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
          <path
            d="M9 1 1 9M9 5 5 9"
            stroke="currentColor"
            stroke-width="1.4"
            stroke-linecap="round"
          />
        </svg>
      </div>
    </section>
  </div>
</template>

<style scoped>
.drag-bar {
  -webkit-app-region: drag;
}

.no-drag {
  -webkit-app-region: no-drag;
}

.float-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.625rem;
  height: 1.625rem;
  border-radius: 0.5rem;
  color: var(--subtle);
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.float-btn:hover {
  background: rgba(0, 0, 0, 0.06);
  color: var(--ink);
}

:global(.dark) .float-btn:hover {
  background: rgba(255, 255, 255, 0.09);
}

.float-btn.is-active,
.float-btn.is-active:hover {
  background: var(--accent-soft);
  color: var(--accent);
}

.resize-handle {
  position: absolute;
  right: 0;
  bottom: 0;
  z-index: 20;
  display: flex;
  align-items: flex-end;
  justify-content: flex-end;
  width: 1.125rem;
  height: 1.125rem;
  padding: 0.1875rem;
  color: var(--faint);
  cursor: nwse-resize;
  touch-action: none;
  -webkit-app-region: no-drag;
  transition: color 0.15s ease;
}

.resize-handle:hover,
.resize-handle.is-active {
  color: var(--subtle);
}
</style>
