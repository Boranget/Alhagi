// ============================================================
// Blog 永久链接与路径段安全化
// ============================================================

import type { PostSeed } from './types'

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i
// eslint-disable-next-line no-control-regex -- 路径段安全化必须覆盖控制字符
const INVALID_SEGMENT_CHARS = /[<>:"/\\|?*#%\u0000-\u001f\u007f]/g

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value)
}

/**
 * 路径段安全化：移除文件系统非法字符、控制字符，处理结尾点/空格
 * 和 Windows 保留名。中文与空格（空格转 -）保留。
 */
export function sanitizeSegment(input: string): string {
  let value = input.normalize('NFC').replace(INVALID_SEGMENT_CHARS, '-')
  value = value.replace(/\s+/g, '-').replace(/-{2,}/g, '-')
  value = value.replace(/^[.\s-]+|[.\s-]+$/g, '')
  if (value.length > 80) value = value.slice(0, 80).replace(/[.\s-]+$/g, '')
  if (value === '' || value === '.' || value === '..') return 'untitled'
  if (WINDOWS_RESERVED.test(value)) return `_${value}`
  return value
}

/** 标题转 slug：保留中文，英文/数字/中文之外的分隔统一成 '-' */
export function slugifyTitle(title: string): string {
  return sanitizeSegment(title)
}

export interface PermalinkSource {
  title: string
  slug: string
  date: Date
  categories: string[]
}

const TOKEN_PATTERN = /:([a-zA-Z_]+)/g

/**
 * 展开 Hexo 风格永久链接模板。
 * 支持 :year :month :day :hour :minute :second :title :slug :category。
 * 未知 token 记入 warnings 并替换为空。
 */
export function expandPermalink(
  template: string,
  source: PermalinkSource,
  warnings?: string[]
): string {
  const category = source.categories[0] ?? 'uncategorized'
  const tokens: Record<string, string> = {
    year: String(source.date.getFullYear()),
    month: pad2(source.date.getMonth() + 1),
    day: pad2(source.date.getDate()),
    hour: pad2(source.date.getHours()),
    minute: pad2(source.date.getMinutes()),
    second: pad2(source.date.getSeconds()),
    title: source.slug,
    slug: source.slug,
    category: sanitizeSegment(category),
  }

  const unknown = new Set<string>()
  const expanded = template
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(TOKEN_PATTERN, (_match, token: string) => {
      const key = token.toLowerCase()
      const value = tokens[key]
      if (value === undefined) {
        unknown.add(token)
        return ''
      }
      return value
    })

  if (unknown.size > 0 && warnings) {
    warnings.push(`永久链接模板包含未支持的占位符：${[...unknown].map((t) => `:${t}`).join(', ')}`)
  }

  const segments = expanded
    .split('/')
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0)
    .map((segment) => sanitizeSegment(segment))

  if (segments.length === 0) {
    segments.push('posts', source.slug)
  }

  return `${segments.join('/')}/`
}

function withSuffix(route: string, suffix: number): string {
  const segments = route.replace(/\/+$/, '').split('/')
  const last = segments.pop() ?? 'post'
  segments.push(`${last}-${suffix}`)
  return `${segments.join('/')}/`
}

/**
 * 为扫描结果分配路由；URL 冲突时保留先出现者，后者追加 -2/-3，
 * 并写入 warnings，避免静默覆盖。
 */
export function assignRoutes(posts: PostSeed[], defaultPermalink: string, warnings: string[]): void {
  const used = new Map<string, PostSeed>()

  for (const post of posts) {
    const slug = post.slugOverride ?? slugifyTitle(post.title)
    const source: PermalinkSource = {
      title: post.title,
      slug,
      date: post.date,
      categories: post.categories,
    }

    let template = defaultPermalink
    if (post.permalinkOverride) {
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(post.permalinkOverride)) {
        warnings.push(`忽略外部永久链接：${post.relativePath} -> ${post.permalinkOverride}`)
      } else {
        template = post.permalinkOverride
      }
    }

    let route = expandPermalink(template, source, warnings)
    const existing = used.get(route)
    if (existing) {
      let suffix = 2
      let candidate = withSuffix(route, suffix)
      while (used.has(candidate)) {
        suffix += 1
        candidate = withSuffix(route, suffix)
      }
      warnings.push(
        `URL 冲突：${existing.relativePath} 与 ${post.relativePath} 都指向 ${route}，后者改为 ${candidate}`
      )
      route = candidate
    }

    used.set(route, post)
    post.route = route
  }
}
