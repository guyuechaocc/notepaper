<script setup lang="ts">
import { computed } from 'vue'
import type { JiraIssue } from '@shared/types'
import { formatClock } from '../lib/time'
import BaseIcon from './BaseIcon.vue'
import JiraIssueList from './JiraIssueList.vue'

const props = defineProps<{
  issues: JiraIssue[]
  loading: boolean
  error: string | null
  fetchedAt: number | null
  truncated: boolean
  floating: boolean
}>()

const emit = defineEmits<{
  refresh: []
  'toggle-floating': []
  'open-settings': []
}>()

const fetchedText = computed(() =>
  props.fetchedAt ? `更新于 ${formatClock(props.fetchedAt)}` : '尚未刷新'
)
</script>

<template>
  <section class="flex h-full min-w-0 flex-1 flex-col bg-surface">
    <!-- 工具条 -->
    <div class="flex items-center justify-between px-7 pt-5">
      <div class="flex items-center gap-1">
        <button
          type="button"
          class="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium transition-colors"
          :class="
            floating
              ? 'bg-accent-soft text-accent'
              : 'text-subtle hover:bg-black/[0.05] hover:text-ink dark:hover:bg-white/[0.07]'
          "
          :title="floating ? '关闭 Jira 悬浮置顶小窗' : '悬浮 Jira 置顶小窗'"
          @click="emit('toggle-floating')"
        >
          <BaseIcon name="float" :size="15" />
          <span>{{ floating ? '悬浮中' : '悬浮' }}</span>
        </button>
      </div>

      <div class="flex items-center gap-1">
        <button
          type="button"
          class="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium text-subtle transition-colors hover:bg-black/[0.05] hover:text-ink disabled:cursor-default disabled:opacity-50 dark:hover:bg-white/[0.07]"
          title="刷新 Jira 列表"
          :disabled="loading"
          @click="emit('refresh')"
        >
          <BaseIcon name="refresh" :size="15" :class="{ 'animate-spin': loading }" />
          <span>刷新</span>
        </button>
        <button
          type="button"
          class="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium text-subtle transition-colors hover:bg-black/[0.05] hover:text-ink dark:hover:bg-white/[0.07]"
          title="Jira 集成设置"
          @click="emit('open-settings')"
        >
          <BaseIcon name="settings" :size="15" />
          <span>配置</span>
        </button>
      </div>
    </div>

    <!-- 标题 -->
    <div class="flex items-center gap-2.5 px-8 pt-6">
      <span
        class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent"
      >
        <BaseIcon name="link" :size="17" />
      </span>
      <div class="min-w-0">
        <div class="flex items-center gap-2">
          <h2
            class="truncate font-semibold leading-tight text-ink"
            style="font-family: var(--note-font); font-size: calc(var(--note-font-size) * 1.35)"
          >
            Jira 未完成
          </h2>
          <span
            class="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold leading-none tabular-nums text-accent"
          >
            {{ issues.length }}
          </span>
        </div>
        <p class="mt-1 text-[11.5px] text-faint">
          分配给我的未完成 ticket · 点击条目在系统浏览器中打开
        </p>
      </div>
    </div>

    <!-- ticket 列表 -->
    <div class="mt-4 flex min-h-0 flex-1 flex-col overflow-hidden px-3 pb-2">
      <JiraIssueList
        :issues="issues"
        :loading="loading"
        :error="error"
        :truncated="truncated"
        @refresh="emit('refresh')"
      />
    </div>

    <!-- 状态栏 -->
    <footer class="flex items-center justify-between px-8 py-3.5 text-[11.5px] text-faint">
      <span class="flex items-center gap-1.5">
        <span class="inline-block h-1.5 w-1.5 rounded-full bg-accent opacity-70"></span>
        {{ fetchedText }} · 每 5 分钟自动刷新
      </span>
      <span class="tabular-nums">{{ issues.length }} 条未完成</span>
    </footer>
  </section>
</template>
