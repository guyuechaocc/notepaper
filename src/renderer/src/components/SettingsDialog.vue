<script setup lang="ts">
import { onMounted, ref } from 'vue'
import type { AutoLaunchStatus, FontInfo, JiraPublicConfig, Settings, ThemeMode } from '@shared/types'
import { FONT_PRESETS, buildFontStack } from '../lib/fonts'
import { friendlyError } from '../lib/errors'
import BaseIcon from './BaseIcon.vue'
import JiraSettings from './JiraSettings.vue'

const props = defineProps<{
  settings: Settings
  fonts: FontInfo[]
  jira: JiraPublicConfig
}>()

const emit = defineEmits<{
  update: [patch: Partial<Settings>]
  'import-font': []
  'delete-font': [id: string]
  'jira-saved': [config: JiraPublicConfig]
  'jira-cleared': []
  close: []
}>()

const themeOptions: { value: ThemeMode; label: string; icon: string }[] = [
  { value: 'system', label: '跟随系统', icon: 'monitor' },
  { value: 'light', label: '浅色', icon: 'sun' },
  { value: 'dark', label: '深色', icon: 'moon' }
]

function isCustomSelected(fontId: string): boolean {
  return props.settings.fontPreset === `custom:${fontId}`
}

function selectCustomFont(font: FontInfo): void {
  emit('update', { fontPreset: `custom:${font.id}` })
}

function onFontSizeInput(event: Event): void {
  emit('update', { fontSize: Number((event.target as HTMLInputElement).value) })
}

// ---------- 开机自动启动（以系统实际配置为准） ----------
const autoLaunch = ref<AutoLaunchStatus | null>(null)
const autoLaunchBusy = ref(false)
const autoLaunchError = ref('')

async function loadAutoLaunch(): Promise<void> {
  try {
    autoLaunch.value = await window.api.app.getAutoLaunch()
  } catch (err) {
    console.error('[autostart] 读取开机自启状态失败', err)
    autoLaunch.value = {
      available: false,
      enabled: false,
      reason: friendlyError(err, '无法读取开机自启状态')
    }
  }
}

async function toggleAutoLaunch(): Promise<void> {
  if (autoLaunchBusy.value || !autoLaunch.value?.available) return
  autoLaunchBusy.value = true
  autoLaunchError.value = ''
  try {
    autoLaunch.value = await window.api.app.setAutoLaunch(!autoLaunch.value.enabled)
  } catch (err) {
    console.error('[autostart] 设置开机自启失败', err)
    autoLaunchError.value = friendlyError(err, '设置开机自启失败，请检查系统权限后重试')
  } finally {
    autoLaunchBusy.value = false
  }
}

onMounted(loadAutoLaunch)
</script>

<template>
  <div class="fixed inset-0 z-50 flex items-center justify-center p-6">
    <div
      class="absolute inset-0 bg-black/35 backdrop-blur-[2px]"
      aria-hidden="true"
      @click="emit('close')"
    ></div>

    <div
      role="dialog"
      aria-modal="true"
      aria-label="设置"
      class="relative z-10 flex max-h-[86vh] w-full max-w-[540px] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-soft)]"
    >
      <header class="flex shrink-0 items-center justify-between px-6 pb-3 pt-5">
        <h2 class="text-[15px] font-semibold">设置</h2>
        <button
          type="button"
          class="icon-btn -mr-1.5"
          title="关闭"
          aria-label="关闭设置"
          @click="emit('close')"
        >
          <BaseIcon name="x" :size="17" />
        </button>
      </header>

      <div class="min-h-0 flex-1 overflow-y-auto px-6 pb-6">
        <!-- 外观 -->
        <section>
          <h3 class="section-title">外观</h3>
          <div class="mt-2.5 grid grid-cols-3 gap-2">
            <button
              v-for="opt in themeOptions"
              :key="opt.value"
              type="button"
              class="flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-[13px] font-medium transition-colors"
              :class="
                settings.theme === opt.value
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-line text-subtle hover:bg-black/[0.03] hover:text-ink dark:hover:bg-white/[0.05]'
              "
              @click="emit('update', { theme: opt.value })"
            >
              <BaseIcon :name="opt.icon" :size="15" />
              <span>{{ opt.label }}</span>
            </button>
          </div>
        </section>

        <!-- 字体 -->
        <section class="mt-6">
          <div class="flex items-baseline justify-between">
            <h3 class="section-title">便签字体</h3>
            <span class="text-[11.5px] text-faint">中英文混排自动回退</span>
          </div>

          <div class="mt-2.5 grid grid-cols-2 gap-2">
            <button
              v-for="preset in FONT_PRESETS"
              :key="preset.id"
              type="button"
              class="rounded-xl border px-3.5 py-3 text-left transition-colors"
              :class="
                settings.fontPreset === preset.id
                  ? 'border-accent bg-accent-soft'
                  : 'border-line hover:border-faint/60 hover:bg-black/[0.025] dark:hover:bg-white/[0.04]'
              "
              :title="preset.description"
              @click="emit('update', { fontPreset: preset.id })"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="text-[13px] font-medium">{{ preset.label }}</span>
                <BaseIcon
                  v-if="settings.fontPreset === preset.id"
                  name="check"
                  :size="14"
                  :stroke-width="2.2"
                  class="text-accent"
                />
              </div>
              <div
                class="mt-1.5 truncate text-[12.5px] text-subtle"
                :style="{ fontFamily: preset.stack }"
              >
                The quick brown fox 敏捷的棕色狐狸
              </div>
            </button>
          </div>

          <!-- 自定义字体 -->
          <div class="mt-4 flex items-center justify-between">
            <h4 class="text-[12.5px] font-medium text-subtle">我的字体</h4>
            <button
              type="button"
              class="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium text-accent transition-colors hover:bg-accent-soft"
              @click="emit('import-font')"
            >
              <BaseIcon name="upload" :size="14" />
              <span>导入字体文件</span>
            </button>
          </div>

          <p
            v-if="fonts.length === 0"
            class="mt-1.5 rounded-xl border border-dashed border-line px-3.5 py-3 text-[12px] leading-relaxed text-faint"
          >
            支持 ttf / otf / woff / woff2。导入的字体只保存在本机，可随时删除；缺少中文或英文字形时会自动回退到系统字体。
          </p>

          <div v-else class="mt-1.5 flex flex-col gap-1.5">
            <div
              v-for="font in fonts"
              :key="font.id"
              class="flex items-center gap-2 rounded-xl border px-3.5 py-2.5 transition-colors"
              :class="isCustomSelected(font.id) ? 'border-accent bg-accent-soft' : 'border-line'"
            >
              <button
                type="button"
                class="min-w-0 flex-1 text-left"
                :aria-pressed="isCustomSelected(font.id)"
                @click="selectCustomFont(font)"
              >
                <div class="flex items-center gap-1.5">
                  <span class="truncate text-[13px] font-medium">{{ font.name }}</span>
                  <BaseIcon
                    v-if="isCustomSelected(font.id)"
                    name="check"
                    :size="14"
                    :stroke-width="2.2"
                    class="text-accent"
                  />
                </div>
                <div
                  class="mt-1 truncate text-[12.5px] text-subtle"
                  :style="{ fontFamily: buildFontStack(`custom:${font.id}`, fonts) }"
                >
                  The quick brown fox 敏捷的棕色狐狸 0123
                </div>
              </button>
              <button
                type="button"
                class="icon-btn h-7 w-7 hover:bg-danger/10 hover:text-danger dark:hover:bg-danger/15 dark:hover:text-danger"
                :title="`删除字体 ${font.name}`"
                :aria-label="`删除字体 ${font.name}`"
                @click="emit('delete-font', font.id)"
              >
                <BaseIcon name="trash" :size="14" />
              </button>
            </div>
          </div>
        </section>

        <!-- 字号 -->
        <section class="mt-6">
          <div class="flex items-center justify-between">
            <h3 class="section-title">字号</h3>
            <span class="tabular-nums text-[12px] text-subtle">{{ settings.fontSize }} px</span>
          </div>
          <div class="mt-2.5 flex items-center gap-3">
            <span class="text-[12px] text-faint">小</span>
            <input
              type="range"
              min="12"
              max="28"
              step="1"
              :value="settings.fontSize"
              class="font-range min-w-0 flex-1"
              aria-label="便签字号"
              @input="onFontSizeInput"
            />
            <span class="text-[16px] text-faint">大</span>
          </div>
          <div
            class="note-text mt-3 rounded-xl border border-line px-4 py-3 text-ink"
            :style="{ fontFamily: buildFontStack(settings.fontPreset, fonts) }"
          >
            便利贴上的字迹，记录着今天的灵感。The quick brown fox jumps over the lazy dog. 0123456789
          </div>
        </section>

        <!-- 集成 -->
        <section class="mt-6">
          <h3 class="section-title">集成</h3>
          <JiraSettings
            :config="jira"
            @saved="emit('jira-saved', $event)"
            @cleared="emit('jira-cleared')"
          />
        </section>

        <!-- 启动 -->
        <section class="mt-6">
          <h3 class="section-title">启动</h3>
          <div
            class="mt-2.5 flex items-center justify-between gap-4 rounded-xl border border-line px-3.5 py-3"
          >
            <div class="min-w-0">
              <div class="text-[13px] font-medium">开机自动启动</div>
              <p class="mt-1 text-[12px] leading-relaxed text-subtle">
                {{
                  autoLaunch?.available
                    ? '登录系统后自动启动 Notepaper，并恢复上次的悬浮便签与 Jira 小窗。'
                    : autoLaunch?.reason || '仅打包后的应用支持开机自动启动。'
                }}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              :aria-checked="autoLaunch?.enabled === true"
              aria-label="开机自动启动"
              class="relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-45"
              :class="autoLaunch?.enabled ? 'bg-accent' : 'bg-line'"
              :disabled="!autoLaunch?.available || autoLaunchBusy"
              @click="toggleAutoLaunch"
            >
              <span
                class="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform"
                :class="autoLaunch?.enabled ? 'translate-x-5' : 'translate-x-0.5'"
              ></span>
            </button>
          </div>
          <p v-if="autoLaunchError" class="mt-2 text-[12px] leading-relaxed text-danger">
            {{ autoLaunchError }}
          </p>

          <div
            class="mt-2 flex items-center justify-between gap-4 rounded-xl border border-line px-3.5 py-3"
          >
            <div class="min-w-0">
              <div class="text-[13px] font-medium">关闭主窗口时最小化到托盘</div>
              <p class="mt-1 text-[12px] leading-relaxed text-subtle">
                点击关闭按钮后隐藏到系统托盘继续运行；应用只在托盘显示（不在任务栏显示图标），可通过托盘图标或菜单恢复，最小化后也可从托盘恢复。退出请使用托盘菜单「退出 Notepaper」。
              </p>
            </div>
            <button
              type="button"
              role="switch"
              :aria-checked="settings.closeToTray"
              aria-label="关闭主窗口时最小化到托盘"
              class="relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors"
              :class="settings.closeToTray ? 'bg-accent' : 'bg-line'"
              @click="emit('update', { closeToTray: !settings.closeToTray })"
            >
              <span
                class="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform"
                :class="settings.closeToTray ? 'translate-x-5' : 'translate-x-0.5'"
              ></span>
            </button>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.section-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
}

.font-range {
  accent-color: var(--accent);
  cursor: pointer;
}
</style>
