// ============================================================
// Blog 配置读取与归一化
// ============================================================
//
// 优先级：blog.json > _config.yml > 默认值。
// 所有目录都限制在博客根目录内，拒绝绝对路径与 .. 逃逸。

import { promises as fs } from 'node:fs'
import path from 'node:path'
import { parse as parseYaml } from 'yaml'
import {
  isRecord,
  toBoolean,
  toScalarString,
} from './frontmatter'
import type { BlogConfig, BlogThemeSettings } from './types'

export const DEFAULT_SOURCE_DIR = 'source/_posts'
export const DEFAULT_OUTPUT_DIR = 'blog-output'
export const DEFAULT_PERMALINK = ':year/:month/:day/:title/'
export const DEFAULT_PER_PAGE = 10
export const DEFAULT_ACCENT = '#49b1f5'

export interface LoadedBlogConfig {
  config: BlogConfig
  warnings: string[]
  /** 是否存在 blog.json（显式博客标记） */
  hasBlogJson: boolean
  /** 是否存在 _config.yml */
  hasHexoConfig: boolean
}

function isInsideOrEqual(parent: string, child: string): boolean {
  const relative = path.relative(parent, child)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

export function resolveInsideRoot(
  root: string,
  value: string,
  fallback: string,
  field: string,
  warnings: string[]
): string {
  const raw = value.trim()
  if (raw === '') return path.resolve(root, fallback)

  const normalized = raw.replace(/\\/g, '/')
  const isAbsolute = path.isAbsolute(raw) || /^[a-zA-Z]:/.test(normalized) || normalized.startsWith('/')
  const escapes = normalized.split('/').includes('..')
  if (isAbsolute || escapes) {
    warnings.push(`配置 ${field} 必须是博客根目录内的相对路径，已回退为 ${fallback}：${raw}`)
    return path.resolve(root, fallback)
  }

  const resolved = path.resolve(root, normalized)
  if (!isInsideOrEqual(root, resolved) || resolved === path.resolve(root)) {
    warnings.push(`配置 ${field} 不能指向博客根目录或目录之外，已回退为 ${fallback}：${raw}`)
    return path.resolve(root, fallback)
  }
  return resolved
}

/** 输出目录安全校验；返回错误信息，null 表示安全 */
export function validateOutputDirectory(
  root: string,
  sourceDir: string,
  outputDir: string
): string | null {
  const rootAbs = path.resolve(root)
  const sourceAbs = path.resolve(sourceDir)
  const outputAbs = path.resolve(outputDir)

  if (isInsideOrEqual(outputAbs, rootAbs)) {
    return `输出目录不能是博客根目录或其父目录：${outputAbs}`
  }
  if (isInsideOrEqual(outputAbs, sourceAbs)) {
    return `输出目录不能是文章源目录或其父目录：${outputAbs}`
  }
  if (isInsideOrEqual(sourceAbs, outputAbs)) {
    return `输出目录不能位于文章源目录内：${outputAbs}`
  }
  return null
}

function normalizeUrl(value: string): string {
  return value.trim().replace(/\/+$/, '')
}

function parsePositiveInt(value: unknown, fallback: number, field: string, warnings: string[]): number {
  if (value === undefined || value === null || value === '') return fallback
  const number = typeof value === 'number' ? value : Number.parseInt(String(value), 10)
  if (!Number.isFinite(number) || number < 1 || number > 1000) {
    warnings.push(`配置 ${field} 必须是 1-1000 的整数，已使用默认值 ${fallback}`)
    return fallback
  }
  return Math.floor(number)
}

function readStringArray(value: unknown): string[] {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    return trimmed.length > 0 ? [trimmed] : []
  }
  if (!Array.isArray(value)) return []
  return value
    .map((item) => toScalarString(item))
    .filter((item): item is string => item !== null)
}

function pickValue(
  blogJson: Record<string, unknown>,
  hexo: Record<string, unknown>,
  jsonKey: string,
  hexoKey: string
): unknown {
  const fromJson = blogJson[jsonKey]
  if (fromJson !== undefined && fromJson !== null) return fromJson
  return hexo[hexoKey]
}

function buildTheme(blogJson: Record<string, unknown>, warnings: string[]): BlogThemeSettings {
  const themeValue = blogJson.theme
  const theme = isRecord(themeValue) ? themeValue : {}

  const rawAccent = toScalarString(theme.accent) ?? DEFAULT_ACCENT
  const accent = /^#[0-9a-fA-F]{3,8}$/.test(rawAccent) ? rawAccent : DEFAULT_ACCENT
  if (accent !== rawAccent) {
    warnings.push(`主题强调色必须是十六进制颜色，已使用默认值 ${DEFAULT_ACCENT}：${rawAccent}`)
  }

  const rawSince = theme.since
  let since: number | null = null
  if (typeof rawSince === 'number' && Number.isFinite(rawSince)) {
    since = Math.floor(rawSince)
  } else if (typeof rawSince === 'string' && /^\d{4}$/.test(rawSince.trim())) {
    since = Number(rawSince.trim())
  }

  return {
    accent,
    since,
    announcement: toScalarString(theme.announcement) ?? '',
    subtitle: readStringArray(theme.subtitle),
  }
}

export async function loadBlogConfig(root: string): Promise<LoadedBlogConfig> {
  const rootAbs = path.resolve(root)
  const warnings: string[] = []

  let blogJson: Record<string, unknown> = {}
  let hasBlogJson = false
  try {
    const raw = await fs.readFile(path.join(rootAbs, 'blog.json'), 'utf-8')
    hasBlogJson = true
    const parsed: unknown = JSON.parse(raw)
    if (isRecord(parsed)) {
      blogJson = parsed
    } else {
      warnings.push('blog.json 顶层必须是 JSON 对象，已忽略其内容')
    }
  } catch (error: unknown) {
    const code = (error as { code?: unknown }).code
    if (code !== 'ENOENT') {
      hasBlogJson = true
      warnings.push(
        `blog.json 解析失败，已回退到 _config.yml：${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  let hexo: Record<string, unknown> = {}
  let hasHexoConfig = false
  try {
    const raw = await fs.readFile(path.join(rootAbs, '_config.yml'), 'utf-8')
    hasHexoConfig = true
    const parsed: unknown = parseYaml(raw)
    if (isRecord(parsed)) {
      hexo = parsed
    } else {
      warnings.push('_config.yml 顶层必须是键值对象，已忽略其内容')
    }
  } catch (error: unknown) {
    const code = (error as { code?: unknown }).code
    if (code !== 'ENOENT') {
      hasHexoConfig = true
      warnings.push(
        `_config.yml 解析失败，已使用默认配置：${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  const title =
    toScalarString(pickValue(blogJson, hexo, 'title', 'title')) ?? path.basename(rootAbs)
  const subtitle =
    toScalarString(pickValue(blogJson, hexo, 'subtitle', 'subtitle')) ?? ''
  const rawAuthor = pickValue(blogJson, hexo, 'author', 'author')
  const author = isRecord(rawAuthor)
    ? toScalarString(rawAuthor.name) ?? ''
    : toScalarString(rawAuthor) ?? ''
  const description =
    toScalarString(pickValue(blogJson, hexo, 'description', 'description')) ?? ''
  const language =
    toScalarString(pickValue(blogJson, hexo, 'language', 'language')) ?? 'zh-CN'
  const url = normalizeUrl(toScalarString(pickValue(blogJson, hexo, 'url', 'url')) ?? '')

  const perPage = parsePositiveInt(
    pickValue(blogJson, hexo, 'perPage', 'per_page'),
    DEFAULT_PER_PAGE,
    'perPage',
    warnings
  )

  const rawPermalink =
    toScalarString(pickValue(blogJson, hexo, 'permalink', 'permalink')) ?? DEFAULT_PERMALINK
  const permalink = rawPermalink.replace(/^\/+/, '') || DEFAULT_PERMALINK

  const rawSource =
    toScalarString(pickValue(blogJson, hexo, 'sourceDir', 'source_dir')) ?? DEFAULT_SOURCE_DIR
  const sourceDir = resolveInsideRoot(rootAbs, rawSource, DEFAULT_SOURCE_DIR, 'sourceDir', warnings)

  const rawOutput = toScalarString(blogJson.outputDir)
  if (rawOutput === null && toScalarString(hexo.public_dir) !== null) {
    warnings.push('已忽略 Hexo public_dir，博客输出仍使用 blog-output；如需自定义请在 blog.json 中设置 outputDir')
  }
  const outputDir = resolveInsideRoot(
    rootAbs,
    rawOutput ?? DEFAULT_OUTPUT_DIR,
    DEFAULT_OUTPUT_DIR,
    'outputDir',
    warnings
  )

  const assetFolder =
    toBoolean(pickValue(blogJson, hexo, 'postAssetFolder', 'post_asset_folder')) ?? false

  const config: BlogConfig = {
    root: rootAbs,
    sourceDir,
    outputDir,
    title,
    subtitle,
    author,
    description,
    language,
    url,
    perPage,
    permalink,
    postAssetFolder: assetFolder,
    theme: buildTheme(blogJson, warnings),
  }

  return { config, warnings, hasBlogJson, hasHexoConfig }
}
