import type { FontInfo } from '@shared/types'

export interface FontPresetDef {
  id: string
  label: string
  description: string
  stack: string
}

const SANS_FALLBACK =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", "WenQuanYi Micro Hei", sans-serif'
const SERIF_CJK =
  '"Songti SC", "STSong", "SimSun", "Noto Serif CJK SC", "Noto Serif SC", "Source Han Serif SC", "AR PL UMing CN", serif'
const ROUND_CJK =
  '"Yuanti SC", "YouYuan", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif'
const MONO_CJK =
  '"Sarasa Mono SC", "Noto Sans Mono CJK SC", "PingFang SC", "Microsoft YaHei", monospace'

export const FONT_PRESETS: FontPresetDef[] = [
  {
    id: 'system',
    label: '系统默认',
    description: '跟随系统的中英文字体',
    stack: SANS_FALLBACK
  },
  {
    id: 'sans',
    label: '现代黑体',
    description: '清晰利落的无衬线中英文',
    stack: `"Inter", "Helvetica Neue", Helvetica, Arial, ${SANS_FALLBACK}`
  },
  {
    id: 'serif',
    label: '书卷宋体',
    description: '偏阅读感的中英文衬线字体',
    stack: `Georgia, "Times New Roman", "Noto Serif", ${SERIF_CJK}`
  },
  {
    id: 'rounded',
    label: '柔和圆体',
    description: '圆润友好的手账风格',
    stack: `"Nunito", "Quicksand", "Avenir Next", "Helvetica Neue", Arial, ${ROUND_CJK}`
  },
  {
    id: 'mono',
    label: '等宽字体',
    description: '适合代码与结构化笔记',
    stack: `"JetBrains Mono", "SFMono-Regular", Consolas, "Liberation Mono", Menlo, ${MONO_CJK}`
  }
]

/** 自定义字体通过 @font-face 注册时使用的唯一 family 名，避免与系统字体重名 */
export function customFontFamily(id: string): string {
  return `npfont-${id}`
}

export function isCustomFontPreset(preset: string): boolean {
  return preset.startsWith('custom:')
}

export function customFontId(preset: string): string {
  return preset.startsWith('custom:') ? preset.slice('custom:'.length) : ''
}

/** 计算实际 CSS font-family：自定义字体排在最前，后面接完整的中英文回退栈 */
export function buildFontStack(preset: string, fonts: FontInfo[]): string {
  if (isCustomFontPreset(preset)) {
    const id = customFontId(preset)
    const font = fonts.find((f) => f.id === id)
    if (font) return `"${customFontFamily(font.id)}", ${SANS_FALLBACK}`
  }
  const def = FONT_PRESETS.find((p) => p.id === preset)
  return (def ?? FONT_PRESETS[0]).stack
}
