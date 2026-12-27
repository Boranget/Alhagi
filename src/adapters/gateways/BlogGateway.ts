// ============================================================
// BlogGateway - 博客 IPC 唯一渲染端封装
// ============================================================

import { ElectronService } from '@/services/electron/ElectronService'
import type { BlogBuildResult, BlogInitOptions, BlogSiteInfo } from '@electron-protocol/index'

export class BlogGateway {
  private electron = ElectronService.getInstance()

  async detect(folderPath: string): Promise<BlogSiteInfo | null> {
    const response = await this.electron.blogDetect(folderPath)
    if (!response.success) throw new Error(response.error?.message || 'Failed to detect blog')
    return response.data ?? null
  }

  async init(options: BlogInitOptions): Promise<BlogSiteInfo> {
    const response = await this.electron.blogInit(options)
    if (!response.success) throw new Error(response.error?.message || 'Failed to initialize blog')
    return response.data as BlogSiteInfo
  }

  async build(folderPath: string): Promise<BlogBuildResult> {
    const response = await this.electron.blogBuild(folderPath)
    if (!response.success) throw new Error(response.error?.message || 'Failed to build blog')
    return response.data as BlogBuildResult
  }

  async openOutput(folderPath: string): Promise<void> {
    const response = await this.electron.blogOpenOutput(folderPath)
    if (!response.success) throw new Error(response.error?.message || 'Failed to open output')
  }

  async previewUrl(folderPath: string): Promise<string> {
    const response = await this.electron.blogPreviewUrl(folderPath)
    if (!response.success || !response.data) {
      throw new Error(response.error?.message || 'Failed to create preview')
    }
    return response.data
  }

  async openInBrowser(folderPath: string): Promise<void> {
    const response = await this.electron.blogOpenBrowser(folderPath)
    if (!response.success) throw new Error(response.error?.message || 'Failed to open browser')
  }
}

let instance: BlogGateway | null = null

export function getBlogGateway(): BlogGateway {
  if (!instance) instance = new BlogGateway()
  return instance
}
