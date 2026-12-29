<script setup lang="ts">
import type { JiraIssue } from '@shared/types'
import BaseIcon from './BaseIcon.vue'

const props = withDefaults(
  defineProps<{
    issues: JiraIssue[]
    loading: boolean
    error: string | null
    truncated: boolean
    compact?: boolean
  }>(),
  { compact: false }
)

const emit = defineEmits<{
  refresh: []
}>()

async function openIssue(issue: JiraIssue): Promise<void> {
  try {
    await window.api.shell.openExternal(issue.url)
  } catch (err) {
    console.error('[jira] 打开链接失败', err)
  }
}

const padClass = (): string => (props.compact ? 'px-3.5 py-3.5' : 'px-5 py-4')
</script>

<template>
  <div class="jira-list flex min-h-0 flex-1 flex-col overflow-y-auto" :class="{ 'is-compact': compact }">
    <!-- 错误且没有缓存数据 -->
    <div v-if="error && issues.length === 0" class="flex flex-col gap-1.5" :class="padClass()">
      <p class="jira-empty leading-relaxed text-danger">{{ error }}</p>
      <button
        type="button"
        class="jira-empty self-start font-medium text-accent hover:underline"
        @click="emit('refresh')"
      >
        重试
      </button>
    </div>

    <!-- 首次加载 -->
    <p v-else-if="loading && issues.length === 0" class="jira-empty text-faint" :class="padClass()">
      正在加载 Jira ticket…
    </p>

    <!-- 空状态 -->
    <p v-else-if="issues.length === 0" class="jira-empty text-faint" :class="padClass()">
      暂无未完成的 ticket
    </p>

    <!-- ticket 列表 -->
    <div v-else class="flex flex-col">
      <div
        v-if="error"
        class="mx-2 mt-2 flex items-start justify-between gap-2 rounded-lg bg-danger/10 px-2.5 py-2 text-[11.5px] leading-relaxed text-danger"
      >
        <span class="min-w-0 break-words">{{ error }}</span>
        <button
          type="button"
          class="shrink-0 font-medium underline-offset-2 hover:underline"
          @click="emit('refresh')"
        >
          重试
        </button>
      </div>

      <ul class="flex flex-col" :class="compact ? 'gap-0.5 p-1.5' : 'gap-1 p-2'">
        <li v-for="issue in issues" :key="issue.id">
          <button
            type="button"
            class="group flex w-full flex-col rounded-lg text-left transition-colors hover:bg-black/[0.045] dark:hover:bg-white/[0.06]"
            :class="compact ? 'gap-1 px-2 py-1.5' : 'gap-1.5 px-3 py-2.5'"
            :title="`${issue.title} · 在浏览器中打开 ${issue.key}`"
            @click="openIssue(issue)"
          >
            <span class="flex items-center gap-1.5">
              <span
                class="jira-key shrink-0 rounded bg-accent-soft px-1 py-px font-semibold leading-[1.35] text-accent"
              >
                {{ issue.key }}
              </span>
              <span class="jira-title min-w-0 flex-1 truncate leading-snug text-ink">
                {{ issue.title }}
              </span>
              <BaseIcon
                name="external"
                :size="compact ? 12 : 13"
                class="shrink-0 text-faint opacity-0 transition-opacity group-hover:opacity-100"
              />
            </span>
            <span class="jira-meta flex flex-wrap items-center gap-x-2 gap-y-1 pl-0.5 text-faint">
              <span class="jira-status" :data-category="issue.statusCategory">
                <span class="jira-status-dot"></span>{{ issue.status }}
              </span>
              <span v-if="issue.issueType">{{ issue.issueType }}</span>
              <span v-if="issue.priority">{{ issue.priority }}</span>
              <span v-if="issue.dueDate">截止 {{ issue.dueDate }}</span>
            </span>
          </button>
        </li>
      </ul>

      <p
        v-if="truncated"
        class="jira-meta text-faint"
        :class="compact ? 'px-3 pb-2' : 'px-4 pb-2.5'"
      >
        仅显示前 {{ issues.length }} 条，可在 JQL 中缩小范围
      </p>
    </div>
  </div>
</template>

<style scoped>
.jira-list {
  font-family: var(--note-font);
}

.jira-key {
  font-size: calc(var(--note-font-size) * 0.7);
}

.jira-title {
  font-size: calc(var(--note-font-size) * 0.87);
}

.jira-meta,
.jira-empty {
  font-size: calc(var(--note-font-size) * 0.75);
}

.is-compact .jira-key {
  font-size: calc(var(--note-font-size) * 0.67);
}

.is-compact .jira-title {
  font-size: calc(var(--note-font-size) * 0.8);
}

.is-compact .jira-meta {
  font-size: calc(var(--note-font-size) * 0.7);
}
.jira-status {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--subtle);
}

.jira-status-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: currentColor;
}

.jira-status[data-category='indeterminate'] {
  color: #3d82c4;
}

.jira-status[data-category='done'] {
  color: #4d9a64;
}

:global(.dark) .jira-status[data-category='indeterminate'] {
  color: #7fb0de;
}

:global(.dark) .jira-status[data-category='done'] {
  color: #7fb984;
}
</style>
