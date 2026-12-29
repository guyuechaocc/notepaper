<script setup lang="ts">
import type { FontInfo, JiraPublicConfig, Settings, ThemeMode } from '@shared/types'
import { FONT_PRESETS, buildFontStack } from '../lib/fonts'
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
