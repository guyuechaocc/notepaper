import { computed, ref, watch, watchEffect } from 'vue'
import type { FontInfo, Settings } from '@shared/types'
import { FONT_PROTOCOL } from '@shared/ipc'
import { buildFontStack, customFontFamily, customFontId, isCustomFontPreset } from '../lib/fonts'

/**
 * 主题、字体与自定义字体的共享状态：
 * 主窗口与悬浮小窗共用，并通过主进程广播保持多窗口同步。
 */
export function useAppearance() {
  const settings = ref<Settings>({
    theme: 'system',
    fontPreset: 'system',
    fontSize: 15,
    closeToTray: true
  })
  const fonts = ref<FontInfo[]>([])
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)')
  const dark = ref(systemDark.matches)
  const loadedFaces = new Map<string, FontFace>()
  const unsubscribers: (() => void)[] = []

  const appStyle = computed(() => ({
    '--note-font': buildFontStack(settings.value.fontPreset, fonts.value),
    '--note-font-size': `${settings.value.fontSize}px`
  }))

  watch(
    () => settings.value.theme,
    (mode) => {
      dark.value = mode === 'system' ? systemDark.matches : mode === 'dark'
    },
    { immediate: true }
  )

  function onSystemThemeChange(event: MediaQueryListEvent): void {
    if (settings.value.theme === 'system') dark.value = event.matches
  }

  watchEffect(() => {
    document.documentElement.classList.toggle('dark', dark.value)
    document.documentElement.style.colorScheme = dark.value ? 'dark' : 'light'
  })

  /** 将导入的字体文件注册为 @font-face，并卸载已删除的字体 */
  async function syncFontFaces(list: FontInfo[]): Promise<void> {
    for (const [id, face] of [...loadedFaces]) {
      if (!list.some((f) => f.id === id)) {
        document.fonts.delete(face)
        loadedFaces.delete(id)
      }
    }

    await Promise.all(
      list.map(async (font) => {
        if (loadedFaces.has(font.id)) return
        try {
          const face = new FontFace(
            customFontFamily(font.id),
            `url("${FONT_PROTOCOL}://fonts/${encodeURIComponent(font.fileName)}")`
          )
          await face.load()
          document.fonts.add(face)
          loadedFaces.set(font.id, face)
        } catch (err) {
          console.error(`[fonts] 加载字体失败：${font.name}`, err)
        }
      })
    )
  }

  async function setFonts(next: FontInfo[]): Promise<void> {
    fonts.value = next
    await syncFontFaces(next)
  }

  function updateSettings(patch: Partial<Settings>): void {
    settings.value = { ...settings.value, ...patch }
    void window.api.settings.update(patch)
  }

  async function init(): Promise<void> {
    systemDark.addEventListener('change', onSystemThemeChange)
    unsubscribers.push(
      window.api.events.onSettingsChanged((next) => {
        settings.value = next
      }),
      window.api.events.onFontsChanged((next) => {
        void setFonts(next)
      })
    )

    const [loadedSettings, loadedFonts] = await Promise.all([
      window.api.settings.get(),
      window.api.fonts.list()
    ])
    settings.value = loadedSettings

    // 自定义字体已被删除时回退到系统字体
    if (isCustomFontPreset(loadedSettings.fontPreset)) {
      const id = customFontId(loadedSettings.fontPreset)
      if (!loadedFonts.some((f) => f.id === id)) {
        updateSettings({ fontPreset: 'system' })
      }
    }

    await setFonts(loadedFonts)
  }

  function dispose(): void {
    systemDark.removeEventListener('change', onSystemThemeChange)
    for (const off of unsubscribers.splice(0)) off()
  }

  return {
    settings,
    fonts,
    dark,
    appStyle,
    init,
    dispose,
    updateSettings,
    setFonts
  }
}
