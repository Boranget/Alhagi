export interface IEditorContent {
  getMarkdown(tabId?: string): string
  getHTML(tabId?: string): string
  /** 可见编辑器里是否有尚未写入权威的编辑（防抖窗口内）。 */
  hasPendingChanges?(tabId?: string): boolean
  getCachedContent(tabId: string): string | undefined
  setCachedContent(tabId: string, content: string): void
  clearCache(): void
}
