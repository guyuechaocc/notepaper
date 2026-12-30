<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useAppearance } from './composables/useAppearance'
import { useIntegrations } from './composables/useIntegrations'
import { formatClock } from './lib/time'
import { useWindowResize } from './composables/useWindowResize'
import BaseIcon from './components/BaseIcon.vue'
import JiraIssueList from './components/JiraIssueList.vue'

const { appStyle, init: initAppearance, dispose: disposeAppearance } = useAppearance()
const {
  config,
  issues,
  loading,
  error,
  fetchedAt,
  truncated,
  init: initIntegrations,
  refresh,
  dispose: disposeIntegrations
} = useIntegrations()

const ready = ref(false)
const alwaysOnTop = ref(new URLSearchParams(window.location.search).get('alwaysOnTop') !== '0')
let closing = false

const { resizing, onPointerDown: onResizePointerDown } = useWindowResize({
  minWidth: 260,
  minHeight: 280,
  onResize: (width, height) => window.api.jiraWindow.resize(width, height)
})

const fetchedText = computed(() =>
  fetchedAt.value ? `更新于 ${formatClock(fetchedAt.value)}` : '尚未刷新'
)

async function closeWindow(): Promise<void> {
  if (closing) return
  closing = true
  await window.api.jiraWindow.close().catch(() => {})
}

async function showMain(): Promise<void> {
  try {
    await window.api.app.showMainWindow()
  } catch (err) {
    console.error('[jira-window] 回到主窗口失败', err)
  }
}

async function toggleAlwaysOnTop(): Promise<void> {
  const next = !alwaysOnTop.value
  alwaysOnTop.value = next
  try {
    alwaysOnTop.value = await window.api.jiraWindow.setAlwaysOnTop(next)
  } catch (err) {
    alwaysOnTop.value = !next
    console.error('[jira-window] 切换置顶状态失败', err)
  }
}

onMounted(async () => {
  void window.api.jiraWindow
    .getAlwaysOnTop()
    .then((value) => {
      alwaysOnTop.value = value
    })
    .catch((err) => {
      console.error('[jira-window] 读取置顶状态失败', err)
    })

  try {
    await initAppearance()
  } catch (err) {
    console.error('[jira-window] 初始化外观失败', err)
  }

  try {
    await initIntegrations()
  } catch (err) {
    console.error('[jira-window] 初始化 Jira 失败', err)
  } finally {
    ready.value = true
  }
})

onBeforeUnmount(() => {
  disposeIntegrations()
  disposeAppearance()
})
</script>

<template>
  <div class="h-full w-full p-2" :style="appStyle">
    <section
      class="relative flex h-full w-full flex-col overflow-hidden rounded-[16px] border border-line bg-surface text-ink shadow-[0_8px_24px_rgba(0,0,0,0.18)]"
    >
      <!-- 拖动条 -->
      <header class="drag-bar flex h-10 shrink-0 items-center gap-1.5 pl-3.5 pr-2">
        <span
          class="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent"
        >
          <BaseIcon name="link" :size="12" />
        </span>
        <span class="min-w-0 flex-1 truncate text-[12px] font-semibold">Jira 未完成</span>
        <span
          class="shrink-0 rounded-full bg-accent-soft px-1.5 py-0.5 text-[10.5px] font-semibold leading-none tabular-nums text-accent"
        >
          {{ issues.length }}
        </span>

        <div class="no-drag flex items-center gap-0.5">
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
            title="刷新 Jira 列表"
            aria-label="刷新 Jira 列表"
            :disabled="loading"
            :class="{ 'cursor-default opacity-50': loading }"
            @click="refresh"
          >
            <BaseIcon name="refresh" :size="13" :class="{ 'animate-spin': loading }" />
          </button>
          <button
            type="button"
            class="float-btn"
            title="打开主窗口"
            aria-label="打开主窗口"
            @click="showMain"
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
        </div>
      </header>

      <div class="flex min-h-0 flex-1 flex-col border-t border-line">
        <p v-if="!ready" class="px-3.5 py-3.5 text-[12px] text-faint">正在加载 Jira 配置…</p>
        <p v-else-if="!config.configured" class="px-3.5 py-3.5 text-[12px] text-faint">
          尚未配置 Jira，请在设置中连接
        </p>
        <JiraIssueList
          v-else
          compact
          :issues="issues"
          :loading="loading"
          :error="error"
          :truncated="truncated"
          @refresh="refresh"
        />
      </div>

      <footer
        class="flex shrink-0 items-center justify-between border-t border-line py-2 pl-3.5 pr-5 text-[10.5px] text-faint"
      >
        <span class="truncate">{{ fetchedText }}</span>
        <span>每 5 分钟自动刷新</span>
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
