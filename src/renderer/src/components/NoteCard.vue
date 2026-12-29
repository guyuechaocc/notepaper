<script setup lang="ts">
import { computed } from 'vue'
import type { Note } from '@shared/types'
import BaseIcon from './BaseIcon.vue'
import { formatRelativeTime } from '../lib/time'

const props = defineProps<{
  note: Note
  active: boolean
  now: number
}>()

const emit = defineEmits<{ select: [id: string] }>()

const title = computed(() => props.note.title.trim())
const summary = computed(() => props.note.content.replace(/\s+/g, ' ').trim())
</script>

<template>
  <button
    type="button"
    class="group relative w-full rounded-xl px-3 py-2.5 text-left transition-colors"
    :class="
      active
        ? 'bg-[var(--tone-bg)] shadow-sm'
        : 'hover:bg-black/[0.045] dark:hover:bg-white/[0.06]'
    "
    :data-tone="note.color"
    :title="title || summary || '无标题便签'"
    @click="emit('select', note.id)"
  >
    <span
      class="absolute bottom-3 left-0 top-3 w-[3px] rounded-full bg-[var(--tone-accent)] transition-opacity"
      :class="active ? 'opacity-100' : 'opacity-55 group-hover:opacity-100'"
    ></span>
    <div class="min-w-0 pl-2">
      <div class="flex items-center gap-1.5">
        <BaseIcon v-if="note.pinned" name="pin" :size="12" class="text-accent" />
        <span
          class="note-card-title truncate font-medium"
          :class="title ? '' : 'text-faint'"
        >
          {{ title || '无标题' }}
        </span>
      </div>
      <p
        class="note-card-body mt-0.5 line-clamp-2"
        :class="summary ? 'text-subtle' : 'text-faint'"
      >
        {{ summary || '暂无内容' }}
      </p>
      <p class="mt-1.5 text-[11px] text-faint">{{ formatRelativeTime(note.updatedAt, now) }}</p>
    </div>
  </button>
</template>

<style scoped>
.note-card-title {
  font-family: var(--note-font);
  font-size: 14px;
  line-height: 1.5;
}
.note-card-body {
  font-family: var(--note-font);
  font-size: 12.5px;
  line-height: 1.6;
}
</style>
