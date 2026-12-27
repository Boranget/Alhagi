// ============================================================
// Blog HTML / 文本工具（无 DOM 依赖）
// ============================================================

const HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  '#39': "'",
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** 用于 style 属性中的 CSS 变量值，过滤明显危险的字符 */
export function escapeCssValue(value: string): string {
  return value.replace(/[<>{};\\]/g, '').trim()
}

/** 删除标签、脚本与样式，返回可读纯文本 */
export function htmlToText(html: string): string {
  const withoutBlocks = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<pre\b[\s\S]*?<\/pre>/gi, ' ')
  const withoutTags = withoutBlocks.replace(/<[^>]+>/g, ' ')
  const decoded = withoutTags.replace(/&(#x?[0-9a-f]+|[a-z0-9]+);/gi, (match, name: string) => {
    const key = name.toLowerCase()
    if (key.startsWith('#x')) {
      const code = Number.parseInt(key.slice(2), 16)
      return Number.isFinite(code) ? String.fromCodePoint(code) : match
    }
    if (key.startsWith('#')) {
      const code = Number.parseInt(key.slice(1), 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : match
    }
    return HTML_ENTITIES[key] ?? match
  })
  return decoded.replace(/\s+/g, ' ').trim()
}

export function truncateText(text: string, maxLength: number): string {
  const chars = Array.from(text)
  if (chars.length <= maxLength) return text
  return `${chars.slice(0, maxLength).join('').trimEnd()}…`
}

/**
 * 中英文混合字数统计：CJK 字符按字计，拉丁词按词计。
 * 忽略纯数字与标点。
 */
export function countWords(text: string): number {
  const cjk = text.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g)
  const latin = text.match(/[A-Za-z][A-Za-z0-9_'-]*/g)
  return (cjk?.length ?? 0) + (latin?.length ?? 0)
}

export function readingTimeOf(wordCount: number): number {
  return Math.max(1, Math.ceil(wordCount / 300))
}

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value)
}

/** 本地时区 YYYY-MM-DD */
export function formatDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** 本地时区 YYYY-MM-DD HH:mm */
export function formatDateTime(date: Date): string {
  return `${formatDate(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** RFC 822（RSS pubDate） */
export function formatRfc822(date: Date): string {
  return date.toUTCString()
}
