<script setup lang="ts">
import { computed, ref } from 'vue'
import type { JiraPublicConfig, Note } from '@shared/types'
import { JIRA_NOTE_ID } from '../composables/useNotes'
import BaseIcon from './BaseIcon.vue'
import NoteCard from './NoteCard.vue'

const props = defineProps<{
  notes: Note[]
  total: number
  query: string
  selectedId: string | null
  now: number
  jiraConfig: JiraPublicConfig
  jiraIssueCount: number
  jiraLoading: boolean
  jiraError: string | null
}>()

const emit = defineEmits<{
  'update:query': [value: string]
  select: [id: string]
  create: []
  'open-settings': []
}>()

const searchRef = ref<HTMLInputElement | null>(null)

const jiraSummary = computed(() => {
  if (props.jiraError && props.jiraIssueCount === 0) return props.jiraError
  if (props.jiraLoading && props.jiraIssueCount === 0) return '正在加载…'
  if (props.jiraIssueCount === 0) return '暂无未完成的 ticket'
  return `${props.jiraIssueCount} 条未完成 · 点击查看`
})

function focusSearch(): void {
  searchRef.value?.focus()
  searchRef.value?.select()
}

function clearSearch(): void {
  emit('update:query', '')
  searchRef.value?.focus()
}

function onSearchInput(event: Event): void {
  emit('update:query', (event.target as HTMLInputElement).value)
}

defineExpose({ focusSearch })
</script>

<template>
  <aside class="flex w-[300px] shrink-0 flex-col border-r border-line bg-sidebar">
    <header class="flex items-center justify-between px-5 pb-3 pt-5">
      <div class="flex items-center gap-2.5">
        <span
          class="flex h-8 w-8 items-center justify-center rounded-[10px] bg-accent text-white shadow-sm"
        >
          <BaseIcon name="note" :size="17" :stroke-width="2" />
        </span>
        <div>
          <h1 class="text-[15px] font-semibold leading-tight tracking-wide">便签</h1>
          <p class="mt-0.5 text-[11px] text-faint">随手记下每个想法</p>
        </div>
      </div>
      <button
        type="button"
        class="icon-btn"
        title="设置"
        aria-label="设置"
        @click="emit('open-settings')"
      >
        <BaseIcon name="settings" :size="18" />
      </button>
    </header>

    <div class="flex items-center gap-2 px-4 pb-3">
      <div class="relative min-w-0 flex-1">
        <BaseIcon
          name="search"
          :size="15"
          class="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint"
        />
        <input
          ref="searchRef"
          :value="query"
          type="text"
          placeholder="搜索便签"
          spellcheck="false"
          aria-label="搜索便签"
          class="h-9 w-full rounded-lg border border-transparent bg-black/[0.045] pl-8 pr-8 text-[13px] transition-colors placeholder:text-faint focus:border-line focus:bg-surface dark:bg-white/[0.06] dark:focus:bg-elevated"
          @input="onSearchInput"
          @keydown.esc="emit('update:query', '')"
        />
        <button
          v-if="query"
          type="button"
          class="absolute right-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-faint transition-colors hover:bg-black/[0.06] hover:text-ink dark:hover:bg-white/10"
          title="清空搜索"
          aria-label="清空搜索"
          @click="clearSearch"
        >
          <BaseIcon name="x" :size="13" />
        </button>
      </div>
      <button
        type="button"
        class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-white shadow-sm transition-all hover:brightness-105 active:scale-95"
        title="新建便签 (Ctrl+N)"
        aria-label="新建便签"
        @click="emit('create')"
      >
        <BaseIcon name="plus" :size="18" :stroke-width="2.2" />
      </button>
    </div>

    <div
      class="flex items-center justify-between px-5 pb-2 pt-1 text-[11px] font-medium tracking-wider text-faint"
    >
      <span>{{ query ? '搜索结果' : '全部便签' }}</span>
      <span class="tabular-nums">
        {{ notes.length }}<template v-if="query"> / {{ total }}</template>
      </span>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
      <!-- 特殊 Jira 便签：不可删除、不可编辑 -->
      <button
        v-if="jiraConfig.configured && !query"
        type="button"
        class="jira-special-card group relative mb-1.5 flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors"
        :class="
          selectedId === JIRA_NOTE_ID
            ? 'border-accent/45 bg-accent-soft'
            : 'border-line bg-surface/60 hover:border-accent/35 hover:bg-accent-soft/40'
        "
        :aria-pressed="selectedId === JIRA_NOTE_ID"
        title="Jira 未完成 ticket"
        @click="emit('select', JIRA_NOTE_ID)"
      >
        <span
          class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-white shadow-sm"
        >
          <BaseIcon name="link" :size="15" :stroke-width="2" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="flex items-center gap-1.5">
            <span class="jira-special-title truncate font-medium text-ink">Jira 未完成</span>
            <span
              v-if="jiraLoading"
              class="shrink-0 text-[10.5px] text-faint"
            >
              刷新中
            </span>
          </span>
          <span
            class="mt-0.5 block truncate text-[11.5px]"
            :class="jiraError && jiraIssueCount === 0 ? 'text-danger' : 'text-faint'"
          >
            {{ jiraSummary }}
          </span>
        </span>
        <span
          class="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold leading-none tabular-nums text-accent"
        >
          {{ jiraIssueCount }}
        </span>
      </button>

      <div v-if="notes.length > 0" class="flex flex-col gap-1.5">
        <NoteCard
          v-for="note in notes"
          :key="note.id"
          :note="note"
          :active="note.id === selectedId"
          :now="now"
          @select="emit('select', $event)"
        />
      </div>
      <div v-else class="flex flex-col items-center gap-2 px-4 py-14 text-center text-faint">
        <BaseIcon :name="query ? 'search' : 'note'" :size="26" :stroke-width="1.4" />
        <p class="text-[13px]">{{ query ? '没有找到匹配的便签' : '还没有便签' }}</p>
        <button
          v-if="!query"
          type="button"
          class="mt-1 text-[13px] font-medium text-accent hover:underline"
          @click="emit('create')"
        >
          新建第一条便签
        </button>
      </div>
    </div>

    <footer
      class="flex items-center justify-between border-t border-line px-5 py-2.5 text-[11px] text-faint"
    >
      <span>自动保存到本地</span>
      <span class="tabular-nums">{{ total }} 条便签</span>
    </footer>
  </aside>
</template>

<style scoped>
.jira-special-title {
  font-family: var(--note-font);
  font-size: 14px;
  line-height: 1.5;
}
</style>
