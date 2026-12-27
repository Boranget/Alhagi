// ============================================================
// Blog 目录识别
// ============================================================
//
// blog.json 为显式标记；否则要求 _config.yml 与 source/_posts/ 同时存在。

import { promises as fs } from 'node:fs'
import path from 'node:path'
import { loadBlogConfig } from './config'
import { scanPosts } from './posts'

export interface BlogSiteInfo {
  root: string
  title: string
  subtitle: string
  author: string
  description: string
  sourceDir: string
  outputDir: string
  postCount: number
}

async function isDirectory(target: string): Promise<boolean> {
  try {
    const stat = await fs.stat(target)
    return stat.isDirectory()
  } catch {
    return false
  }
}

export async function detectBlog(root: string): Promise<BlogSiteInfo | null> {
  const trimmed = root.trim()
  if (trimmed === '') return null
  const rootAbs = path.resolve(trimmed)
  if (!(await isDirectory(rootAbs))) return null

  const { config, hasBlogJson, hasHexoConfig } = await loadBlogConfig(rootAbs)

  if (!hasBlogJson) {
    if (!hasHexoConfig) return null
    const defaultPosts = path.join(rootAbs, 'source', '_posts')
    if (!(await isDirectory(defaultPosts))) return null
  }

  // blog.json 存在时直接按配置的源目录识别，不额外要求目录已创建。
  const { posts } = await scanPosts(config)

  return {
    root: config.root,
    title: config.title,
    subtitle: config.subtitle,
    author: config.author,
    description: config.description,
    sourceDir: config.sourceDir,
    outputDir: config.outputDir,
    postCount: posts.length,
  }
}
