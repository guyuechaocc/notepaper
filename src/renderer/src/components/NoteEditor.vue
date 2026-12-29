<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Note, NoteColor, NotePatch } from '@shared/types'
import { NOTE_COLORS } from '@shared/types'
import BaseIcon from './BaseIcon.vue'
import { formatClock } from '../lib/time'

const props = defineProps<{ note: Note; floating: boolean }>()

const emit = defineEmits<{
  update: [patch: NotePatch]
  delete: []
  'toggle-floating': []
}>()

const titleRef = ref<HTMLInputElement | null>(null)
const bodyRef = ref<HTMLTextAreaElement | null>(null)
const paletteOpen = ref(false)

const colorLabels: Record<NoteColor, string> = {
  default: '默认',
  yellow: '明黄',
  green: '浅绿',
  blue: '天蓝',
  pink: '樱粉',
  purple: '淡紫'
}

const charCount = computed(
  () => (props.note.title + props.note.content).replace(/\s/g, '').length
)

function onTitleInput(event: Event): void {
  emit('update', { title: (event.target as HTMLInputElement).value })
}

function onBodyInput(event: Event): void {
  emit('update', { content: (event.target as HTMLTextAreaElement).value })
}

function togglePin(): void {
  emit('update', { pinned: !props.note.pinned })
}

function pickColor(color: NoteColor): void {
  emit('update', { color })
  paletteOpen.value = false
}

defineExpose({
  focusTitle: (): void => {
    titleRef.value?.focus()
  },
  focusBody: (): void => {
    bodyRef.value?.focus()
  }
})
</script>

<template>
  <section
    class="flex h-full min-w-0 flex-1 flex-col transition-colors duration-300"
    :data-tone="note.color"
    :style="{ backgroundColor: 'var(--tone-bg)' }"
  >
    <!-- 工具条 -->
    <div class="flex items-center justify-between px-7 pt-5">
      <div class="flex items-center gap-1">
        <button
          type="button"
          class="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium transition-colors"
          :class="
            note.pinned
              ? 'bg-accent-soft text-accent'
              : 'text-subtle hover:bg-black/[0.05] hover:text-ink dark:hover:bg-white/[0.07]'
          "
          :title="note.pinned ? '取消置顶' : '置顶便签'"
          @click="togglePin"
        >
          <BaseIcon name="pin" :size="15" />
          <span>{{ note.pinned ? '已置顶' : '置顶' }}</span>
        </button>

        <button
          type="button"
          class="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium transition-colors"
          :class="
            floating
              ? 'bg-accent-soft text-accent'
              : 'text-subtle hover:bg-black/[0.05] hover:text-ink dark:hover:bg-white/[0.07]'
          "
          :title="floating ? '关闭悬浮置顶小窗' : '悬浮置顶小窗'"
          @click="emit('toggle-floating')"
        >
          <BaseIcon name="float" :size="15" />
          <span>{{ floating ? '悬浮中' : '悬浮' }}</span>
        </button>
      </div>

      <div class="flex items-center gap-1">
        <div class="relative">
          <button
            type="button"
            class="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium text-subtle transition-colors hover:bg-black/[0.05] hover:text-ink dark:hover:bg-white/[0.07]"
            title="便签颜色"
            @click="paletteOpen = !paletteOpen"
          >
            <span
              class="h-3 w-3 rounded-full ring-1 ring-black/10 dark:ring-white/15"
              :style="{ backgroundColor: 'var(--tone-accent)' }"
            ></span>
            <span>颜色</span>
          </button>

          <Transition name="pop">
            <div
              v-if="paletteOpen"
              class="absolute right-0 top-10 z-30 flex items-center gap-1 rounded-xl border border-line bg-elevated p-2 shadow-[var(--shadow-soft)]"
            >
              <button
                v-for="color in NOTE_COLORS"
                :key="color"
                type="button"
                class="flex h-7 w-7 items-center justify-center rounded-full transition-transform hover:scale-110"
                :data-tone="color"
                :title="colorLabels[color]"
                :aria-label="colorLabels[color]"
                @click="pickColor(color)"
              >
                <span
                  class="flex h-5 w-5 items-center justify-center rounded-full ring-1 ring-black/10 dark:ring-white/15"
                  :style="{ backgroundColor: 'var(--tone-accent)' }"
                >
                  <BaseIcon
                    v-if="note.color === color"
                    name="check"
                    :size="12"
                    :stroke-width="2.8"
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

        <button
          type="button"
          class="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium text-subtle transition-colors hover:bg-danger/10 hover:text-danger"
          title="删除便签"
          @click="emit('delete')"
        >
          <BaseIcon name="trash" :size="15" />
          <span>删除</span>
        </button>
      </div>
    </div>

    <!-- 编辑主体 -->
    <div class="flex min-h-0 flex-1 flex-col px-8 pb-2 pt-6">
      <input
        ref="titleRef"
        :value="note.title"
        type="text"
        placeholder="标题"
        spellcheck="false"
        aria-label="便签标题"
        class="note-text w-full shrink-0 border-0 bg-transparent p-0 font-semibold placeholder:font-semibold"
        :style="{ fontSize: 'calc(var(--note-font-size) * 1.85)', lineHeight: '1.3' }"
        @input="onTitleInput"
      />
      <textarea
        ref="bodyRef"
        :value="note.content"
        placeholder="写点什么…"
        spellcheck="false"
        aria-label="便签内容"
        class="note-text mt-4 min-h-0 w-full flex-1 resize-none border-0 bg-transparent p-0"
        @input="onBodyInput"
      ></textarea>
    </div>

    <!-- 状态栏 -->
    <footer class="flex items-center justify-between px-8 py-3.5 text-[11.5px] text-faint">
      <span class="flex items-center gap-1.5">
        <span
          class="inline-block h-1.5 w-1.5 rounded-full opacity-70"
          :style="{ backgroundColor: 'var(--tone-accent)' }"
        ></span>
        已自动保存 · {{ formatClock(note.updatedAt) }}
      </span>
      <span class="tabular-nums">{{ charCount }} 字</span>
    </footer>
  </section>
</template>
