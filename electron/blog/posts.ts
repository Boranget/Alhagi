// ============================================================
// Blog 文章扫描与 front-matter 归一化
// ============================================================

import { promises as fs } from 'node:fs'
import path from 'node:path'
import {
  frontmatterDate,
  frontmatterTitle,
  parseFrontmatter,
  parseDateValue,
  toBoolean,
  toStringList,
  toScalarString,
} from './frontmatter'
import type { BlogConfig, PostSeed } from './types'

const SKIP_DIRECTORIES = new Set(['node_modules', '_drafts'])
const HEXO_TAG = /\{%\s*[a-zA-Z_][\s\S]*?%\}/

export interface ScanResult {
  posts: PostSeed[]
  warnings: string[]
}

async function collectMarkdownFiles(
  directory: string,
  relativeDir: string,
  files: Array<{ absolute: string; relative: string }>
): Promise<void> {
  let entries
  try {
    entries = await fs.readdir(directory, { withFileTypes: true })
  } catch {
    return
  }

  entries.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'))

  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue
    const absolute = path.join(directory, entry.name)
    const relative = relativeDir === '' ? entry.name : `${relativeDir}/${entry.name}`

    if (entry.isDirectory()) {
      if (entry.name.startsWith('.') || SKIP_DIRECTORIES.has(entry.name)) continue
      await collectMarkdownFiles(absolute, relative, files)
      continue
    }

    if (!entry.isFile()) continue
    if (entry.name.startsWith('.')) continue
    if (!/\.md$/i.test(entry.name)) continue
    files.push({ absolute, relative })
  }
}

function comparePosts(a: PostSeed, b: PostSeed): number {
  const byDate = b.date.getTime() - a.date.getTime()
  if (byDate !== 0) return byDate
  const byTitle = a.title.localeCompare(b.title, 'zh-Hans-CN')
  if (byTitle !== 0) return byTitle
  return a.relativePath < b.relativePath ? -1 : a.relativePath > b.relativePath ? 1 : 0
}

function fallbackTitle(relativePath: string): string {
  return path.posix.basename(relativePath, path.posix.extname(relativePath))
}

async function toPostSeed(
  absolute: string,
  relative: string,
  stat: { mtime: Date },
  warnings: string[]
): Promise<PostSeed | null> {
  let source: string
  try {
    source = await fs.readFile(absolute, 'utf-8')
  } catch (error: unknown) {
    warnings.push(
      `无法读取文章，已跳过：${relative}（${error instanceof Error ? error.message : String(error)}）`
    )
    return null
  }

  const parsed = parseFrontmatter(source)
  const data = parsed.data

  if (parsed.unclosed) {
    warnings.push(`front-matter 缺少闭合分隔线，已按普通正文处理：${relative}`)
  }
  if (parsed.error) {
    warnings.push(`front-matter YAML 解析失败，已保留文章：${relative}（${parsed.error}）`)
  }

  const draft = toBoolean(data.draft) === true
  const published = toBoolean(data.published)
  if (draft || published === false) return null

  const dateResult = frontmatterDate(data, stat.mtime)
  if (dateResult.fallbackUsed) {
    warnings.push(`文章 date 无法解析，已使用文件修改时间：${relative}`)
  }

  if (HEXO_TAG.test(parsed.body)) {
    warnings.push(`检测到未支持的 Hexo 标签，原文将原样保留：${relative}`)
  }

  const description =
    toScalarString(data.description) ?? toScalarString(data.excerpt) ?? ''
  const cover = toScalarString(data.cover) ?? toScalarString(data.img)

  return {
    sourcePath: absolute,
    relativePath: relative,
    title: frontmatterTitle(data, fallbackTitle(relative)),
    date: dateResult.date,
    updated: parseDateValue(data.updated),
    tags: toStringList(data.tags),
    categories: toStringList(data.categories),
    description,
    cover,
    slugOverride: toScalarString(data.slug),
    permalinkOverride: toScalarString(data.permalink),
    body: parsed.body,
    assetDir: '',
    route: '',
  }
}

export async function scanPosts(config: BlogConfig): Promise<ScanResult> {
  const warnings: string[] = []
  const files: Array<{ absolute: string; relative: string }> = []

  try {
    const stat = await fs.stat(config.sourceDir)
    if (!stat.isDirectory()) {
      warnings.push(`文章源目录不是文件夹：${config.sourceDir}`)
    } else {
      await collectMarkdownFiles(config.sourceDir, '', files)
    }
  } catch {
    warnings.push(`文章源目录不存在：${config.sourceDir}`)
    return { posts: [], warnings }
  }

  const posts: PostSeed[] = []
  for (const file of files) {
    let stat
    try {
      stat = await fs.stat(file.absolute)
    } catch {
      warnings.push(`无法读取文章信息，已跳过：${file.relative}`)
      continue
    }
    const post = await toPostSeed(file.absolute, file.relative, stat, warnings)
    if (post) posts.push(post)
  }

  posts.sort(comparePosts)
  posts.forEach((post, index) => {
    post.assetDir = `assets/posts/${String(index + 1).padStart(3, '0')}`
  })

  return { posts, warnings }
}
