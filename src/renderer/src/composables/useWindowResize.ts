import { onBeforeUnmount, ref } from 'vue'

interface WindowResizeOptions {
  minWidth: number
  minHeight: number
  onResize: (width: number, height: number) => Promise<void>
}

/**
 * 无边框小窗右下角拖拽调整大小：
 * 以按下时的窗口尺寸与指针位置为基准，通过主进程 setBounds 调整窗口大小。
 */
export function useWindowResize(options: WindowResizeOptions) {
  const resizing = ref(false)

  let startX = 0
  let startY = 0
  let startWidth = 0
  let startHeight = 0
  let latest: { width: number; height: number } | null = null
  let applying = false
  let frame = 0
  let activePointer: number | null = null

  function clamp(width: number, height: number): { width: number; height: number } {
    return {
      width: Math.max(options.minWidth, Math.round(width)),
      height: Math.max(options.minHeight, Math.round(height))
    }
  }

  function schedule(): void {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      void pump()
    })
  }

  async function pump(): Promise<void> {
    if (applying || !latest) return
    const target = latest
    latest = null
    applying = true
    try {
      await options.onResize(target.width, target.height)
    } catch (err) {
      console.error('[resize] 调整小窗大小失败', err)
    } finally {
      applying = false
      if (latest) schedule()
    }
  }

  function onPointerMove(event: PointerEvent): void {
    if (activePointer !== event.pointerId) return
    const next = clamp(
      startWidth + (event.screenX - startX),
      startHeight + (event.screenY - startY)
    )
    latest = next
    schedule()
  }

  function stop(event?: PointerEvent): void {
    if (event && activePointer !== event.pointerId) return
    activePointer = null
    resizing.value = false
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerCancel)
  }

  function onPointerUp(event: PointerEvent): void {
    stop(event)
  }

  function onPointerCancel(event: PointerEvent): void {
    stop(event)
  }

  function onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    if (activePointer !== null) stop()
    activePointer = event.pointerId
    startX = event.screenX
    startY = event.screenY
    startWidth = window.innerWidth
    startHeight = window.innerHeight
    latest = null
    resizing.value = true
    try {
      ;(event.currentTarget as HTMLElement | null)?.setPointerCapture?.(event.pointerId)
    } catch {
      // 某些环境不支持指针捕获时退回到 window 监听
    }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
  }

  onBeforeUnmount(() => {
    stop()
    if (frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }
  })

  return { resizing, onPointerDown }
}
