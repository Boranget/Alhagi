// ============================================================
// BlogService - 博客检测 / 初始化 / 生成 / 预览
// ============================================================
//
// 纯生成逻辑在 electron/blog/；这里只负责 IPC 编排、输出目录打开、
// 主窗口内嵌预览的 loopback 服务，以及在系统浏览器中打开站点。
// 所有调用都显式带 folderPath，不维护全局“当前博客”。

import { shell } from 'electron'
import path from 'node:path'
import { promises as fs } from 'node:fs'
import { pathToFileURL } from 'node:url'
import {
  IPC_CHANNELS,
  IPCErrorCode,
  type BlogBuildResult,
  type BlogInitOptions,
  type BlogSiteInfo,
} from '../../electron-protocol'
import { registerHandler } from '../ipc-handler'
import { buildBlog, detectBlog } from '../blog'
import { BlogPreviewServer } from '../blog/previewServer'

export class BlogService {
  private readonly previewServer = new BlogPreviewServer()

  registerHandlers(): void {
    registerHandler(IPC_CHANNELS.BLOG.DETECT, IPCErrorCode.UNKNOWN_ERROR, async (_event, root: string) => {
      return this.detect(root)
    })

    registerHandler(IPC_CHANNELS.BLOG.INIT, IPCErrorCode.UNKNOWN_ERROR, async (_event, options: BlogInitOptions) => {
      return this.init(options)
    })

    registerHandler(IPC_CHANNELS.BLOG.BUILD, IPCErrorCode.UNKNOWN_ERROR, async (_event, root: string) => {
      return this.build(root)
    })

    registerHandler(IPC_CHANNELS.BLOG.OPEN_OUTPUT, IPCErrorCode.UNKNOWN_ERROR, async (_event, root: string) => {
      const site = await this.requireSite(root)
      const error = await shell.openPath(site.outputDir)
      if (error) throw new Error(error)
      return true
    })

    registerHandler(IPC_CHANNELS.BLOG.PREVIEW_URL, IPCErrorCode.UNKNOWN_ERROR, async (_event, root: string) => {
      return this.previewUrl(root)
    })

    registerHandler(IPC_CHANNELS.BLOG.OPEN_BROWSER, IPCErrorCode.UNKNOWN_ERROR, async (_event, root: string) => {
      return this.openInBrowser(root)
    })
  }

  private async detect(root: string): Promise<BlogSiteInfo | null> {
    this.assertFolder(root)
    const site = await detectBlog(root)
    return site
  }

  private async build(root: string): Promise<BlogBuildResult> {
    this.assertFolder(root)
    return buildBlog(root)
  }

  private async init(options: BlogInitOptions): Promise<BlogSiteInfo> {
    const root = options.root
    this.assertFolder(root)

    const existing = await detectBlog(root)
    if (existing) return existing

    const title = options.title?.trim() || path.basename(root)
    const config = {
      title,
      subtitle: '记录与分享',
      author: '',
      description: '',
      sourceDir: 'source/_posts',
      outputDir: 'blog-output',
      perPage: 10,
      permalink: ':year/:month/:day/:title/',
    }
    await fs.writeFile(path.join(root, 'blog.json'), `${JSON.stringify(config, null, 2)}\n`, 'utf-8')
    await fs.mkdir(path.join(root, config.sourceDir), { recursive: true })

    const postDir = path.join(root, config.sourceDir)
    const entries = await fs.readdir(postDir).catch(() => [])
    if (entries.length === 0) {
      const today = new Date()
      const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')} 00:00:00`
      const sample = `---\ntitle: Hello World\ndate: ${date}\ntags:\n  - 开始\ncategories:\n  - 随笔\n---\n\n# Hello World\n\n这是 Alhagi 生成的博客示例文章。\n`
      await fs.writeFile(path.join(postDir, 'hello-world.md'), sample, 'utf-8')
    }

    const site = await detectBlog(root)
    if (!site) throw new Error('Failed to initialize blog')
    return site
  }

  private async requireSite(root: string): Promise<BlogSiteInfo> {
    this.assertFolder(root)
    const site = await detectBlog(root)
    if (!site) throw new Error('Not a blog folder')
    return site
  }

  /** 输出不存在时先构建一次，避免预览只看到 404。 */
  private async ensureOutput(site: BlogSiteInfo): Promise<string> {
    const indexPath = path.join(site.outputDir, 'index.html')
    try {
      await fs.access(indexPath)
    } catch {
      await buildBlog(site.root)
    }
    return indexPath
  }

  private async previewUrl(root: string): Promise<string> {
    const site = await this.requireSite(root)
    await this.ensureOutput(site)
    return this.previewServer.register(site.root, site.outputDir)
  }

  private async openInBrowser(root: string): Promise<boolean> {
    const site = await this.requireSite(root)
    const indexPath = await this.ensureOutput(site)
    await shell.openExternal(pathToFileURL(indexPath).href)
    return true
  }

  private assertFolder(root: unknown): asserts root is string {
    if (typeof root !== 'string' || root.trim().length === 0) {
      throw new Error('Invalid folder path')
    }
  }
}
