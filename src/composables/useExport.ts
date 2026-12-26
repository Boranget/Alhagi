import { useTabsStore } from '@/stores/tabs'
import { getEditorServiceGateway } from '@adapters/gateways/EditorServiceGateway'
import { useSelectDialog } from '@/composables/useSelectDialog'
import { toast } from '@/composables/useToast'
import { electronService } from '@/services/electron/ElectronService'
import { xssSanitizer } from '@/services/xssSanitizer'

export function useExport() {
  const tabsStore = useTabsStore()
  const selectDialog = useSelectDialog()

  function getFullHtml(title: string): string {
    let content = ''
    try {
      content = getEditorServiceGateway().getHTML()
    } catch (error) {
      content = ''
    }

    if (!content && tabsStore.activeTab) {
      content = `<div class="markdown-body">${tabsStore.activeTab.content}</div>`
    }

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${xssSanitizer.escapeHtml(title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 20px; max-width: 900px; margin: 0 auto; }
    code { background: #f4f4f4; padding: 2px 6px; border-radius: 3px; font-family: 'SF Mono', Monaco, 'Courier New', monospace; }
    blockquote { border-left: 4px solid #ddd; margin: 0; padding-left: 16px; color: #666; }
    pre { background: #f4f4f4; padding: 16px; overflow-x: auto; border-radius: 4px; }
    img { max-width: 100%; }
    a { color: #0066cc; }
  </style>
</head>
<body>
${content}
</body>
</html>`
  }

  function baseNameOf(title: string): string {
    return title.replace(/\.md$/i, '')
  }

  async function exportFile(content: string, title: string, format: 'md' | 'html' | 'txt') {
    let exportContent = content
    let mimeType = 'text/markdown'
    let extension = '.md'

    if (format === 'html') {
      exportContent = getFullHtml(title)
      mimeType = 'text/html'
      extension = '.html'
    } else if (format === 'txt') {
      exportContent = content
      mimeType = 'text/plain'
      extension = '.txt'
    }

    const baseName = baseNameOf(title)

    // Electron 里用主进程的保存对话框直接落盘：<a download> 会被 Electron
    // 当成浏览器下载，另弹一个系统对话框，且导出失败时用户毫无反馈。
    if (electronService.isAvailable()) {
      const resp = await electronService.exportText(exportContent, `${baseName}${extension}`, format)
      if (!resp.success) {
        toast.error('导出失败')
        return
      }
      if (resp.data) toast.success(`已导出：${resp.data}`)
      return
    }

    // 浏览器环境回退：Blob 下载
    const blob = new Blob([exportContent], { type: mimeType })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${baseName}${extension}`
    a.click()
    URL.revokeObjectURL(url)
  }

  async function exportPdf(html: string, title: string) {
    if (!electronService.isAvailable()) {
      toast.error('当前环境不支持 PDF 导出')
      return
    }
    const resp = await electronService.exportPdf(html, `${baseNameOf(title)}.pdf`)
    if (!resp.success) {
      toast.error('PDF 导出失败')
      return
    }
    if (resp.data) toast.success(`已导出：${resp.data}`)
  }

  async function showExportDialog() {
    const activeTab = tabsStore.activeTab
    if (!activeTab) return

    const exportOptions = [
      { label: 'Markdown (.md)', value: 'md' },
      { label: 'HTML (.html)', value: 'html' },
      { label: 'Plain Text (.txt)', value: 'txt' }
    ]

    const selectedValue = await selectDialog.select({
      title: '选择导出格式',
      options: exportOptions,
    })

    if (selectedValue) {
      void exportFile(activeTab.content, activeTab.title, selectedValue as 'md' | 'html' | 'txt')
    }
  }

  return {
    showExportDialog,
    exportFile,
    exportPdf,
    getFullHtml
  }
}
