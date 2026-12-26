export interface CaptureResult {
  dataUrl: string
  width: number
  height: number
}

export function useCapture() {
  async function captureEditor(targetElement?: HTMLElement): Promise<CaptureResult | null> {
    try {
      const element = targetElement || document.querySelector('.editor-content') as HTMLElement

      if (!element) {
        return null
      }

      // Electron 优先走主进程 capturePage：无需把整棵 DOM 交给 html2canvas，
      // 速度快、对复杂 CSS（oklch/color-mix 等）稳定，也不依赖屏幕内容可重绘。
      // 浏览器降级环境（纯 Web 调试/单测）再回退 html2canvas。
      const api = window.electronAPI
      if (api?.capturePage) {
        const rect = element.getBoundingClientRect()
        const resp = await api.capturePage({
          x: rect.left,
          y: rect.top,
          width: rect.width,
          height: rect.height,
        })
        if (resp.success && resp.data) return resp.data
      }

      // 按需加载 html2canvas（~200KB），避免在首屏 bundle 中包含
      const { default: html2canvas } = await import('html2canvas')

      const canvas = await html2canvas(element, {
        backgroundColor: getComputedStyle(document.documentElement).getPropertyValue('--bg-primary').trim() || '#ffffff',
        scale: 2,
        useCORS: true,
        logging: false
      })

      return {
        dataUrl: canvas.toDataURL('image/png'),
        width: canvas.width,
        height: canvas.height
      }
    } catch (error) {
      console.error('Failed to capture editor:', error)
      return null
    }
  }

  async function copyCaptureToClipboard(result: CaptureResult): Promise<boolean> {
    try {
      // Electron 的 file:// 渲染端通常不允许 navigator.clipboard.write(ClipboardItem)，
      // 统一走主进程 clipboard.writeImage。
      const api = window.electronAPI
      if (api?.writeClipboardImage) {
        const resp = await api.writeClipboardImage(result.dataUrl)
        if (resp.success) return true
      }
      const response = await fetch(result.dataUrl)
      const blob = await response.blob()
      await navigator.clipboard.write([
        new ClipboardItem({
          [blob.type]: blob
        })
      ])
      return true
    } catch (error) {
      console.error('Failed to copy capture to clipboard:', error)
      return false
    }
  }

  function downloadCapture(result: CaptureResult, filename: string = 'screenshot.png'): void {
    const link = document.createElement('a')
    link.href = result.dataUrl
    link.download = filename
    link.click()
  }

  return {
    captureEditor,
    copyCaptureToClipboard,
    downloadCapture
  }
}
