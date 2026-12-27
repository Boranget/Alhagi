// ============================================================
// Blog Front-matter 解析
// ============================================================

import { parse as parseYaml } from 'yaml'

export interface FrontmatterParseResult {
  /** 解析出的 YAML 对象；语法错误时为空对象 */
  data: Record<string, unknown>
  /** 不含 front-matter 的正文 */
  body: string
  /** YAML 语法错误信息；无错误为 null */
  error: string | null
  /** 有开头 --- 但没有闭合分隔线 */
  unclosed: boolean
}

const FRONTMATTER_KEY = /^[ \t]*---[ \t]*$/

export function splitFrontmatter(source: string): {
  yamlText: string | null
  body: string
  unclosed: boolean
} {
  const normalized = source.replace(/^\uFEFF/, '')
  const lines = normalized.split(/\r?\n/)
  if (lines.length === 0 || !FRONTMATTER_KEY.test(lines[0] ?? '')) {
    return { yamlText: null, body: normalized, unclosed: false }
  }

  for (let index = 1; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    const trimmed = line.trim()
    if (trimmed === '---' || trimmed === '...') {
      return {
        yamlText: lines.slice(1, index).join('\n'),
        body: lines.slice(index + 1).join('\n'),
        unclosed: false,
      }
    }
  }

  // 没有闭合分隔线：按普通 Markdown 处理，避免吞掉正文。
  return { yamlText: null, body: normalized, unclosed: true }
}

export function parseFrontmatter(source: string): FrontmatterParseResult {
  const split = splitFrontmatter(source)
  if (split.yamlText === null) {
    return { data: {}, body: split.body, error: null, unclosed: split.unclosed }
  }

  if (split.yamlText.trim() === '') {
    return { data: {}, body: split.body, error: null, unclosed: false }
  }

  try {
    const parsed: unknown = parseYaml(split.yamlText)
    if (parsed === null || parsed === undefined) {
      return { data: {}, body: split.body, error: null, unclosed: false }
    }
    if (!isRecord(parsed)) {
      return {
        data: {},
        body: split.body,
        error: 'front-matter 顶层必须是键值对象',
        unclosed: false,
      }
    }
    return { data: parsed, body: split.body, error: null, unclosed: false }
  } catch (error: unknown) {
    return {
      data: {},
      body: split.body,
      error: error instanceof Error ? error.message : String(error),
      unclosed: false,
    }
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 标量转字符串：仅接受 string/number/boolean，其余返回 null */
export function toScalarString(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    return trimmed.length > 0 ? trimmed : null
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  if (typeof value === 'boolean') return String(value)
  return null
}

/** tags/categories：字符串、字符串数组、嵌套数组（Hexo 分类层级） */
export function toStringList(value: unknown): string[] {
  const result: string[] = []
  const seen = new Set<string>()

  const push = (item: string): void => {
    const trimmed = item.trim()
    if (trimmed.length === 0) return
    const key = trimmed.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    result.push(trimmed)
  }

  const visit = (input: unknown): void => {
    if (Array.isArray(input)) {
      for (const item of input) visit(item)
      return
    }
    const scalar = toScalarString(input)
    if (scalar !== null) push(scalar)
  }

  visit(value)
  return result
}

/** 布尔字段：兼容 true / 'true' / 1 */
export function toBoolean(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value !== 0
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()
    if (normalized === 'true' || normalized === 'yes' || normalized === '1') return true
    if (normalized === 'false' || normalized === 'no' || normalized === '0') return false
  }
  return null
}

const DATE_ONLY = /^(\d{4})-(\d{1,2})-(\d{1,2})$/
const DATE_TIME =
  /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.(\d{1,3}))?$/

function makeLocalDate(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  millisecond = 0
): Date | null {
  const date = new Date(year, month - 1, day, hour, minute, second, millisecond)
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date.getHours() !== hour ||
    date.getMinutes() !== minute ||
    date.getSeconds() !== second
  ) {
    return null
  }
  return date
}

/**
 * 支持 YYYY-MM-DD、YYYY-MM-DD HH:mm[:ss]、带时区的 ISO 字符串与 Date 对象。
 * 日期时间按本地时区解释，避免仅日期的值因 UTC 偏移变成前一天。
 */
export function parseDateValue(value: unknown): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
  }

  if (typeof value !== 'string') return null
  const input = value.trim()
  if (input === '') return null

  const dateOnly = DATE_ONLY.exec(input)
  if (dateOnly) {
    return makeLocalDate(Number(dateOnly[1]), Number(dateOnly[2]), Number(dateOnly[3]))
  }

  const dateTime = DATE_TIME.exec(input)
  if (dateTime) {
    return makeLocalDate(
      Number(dateTime[1]),
      Number(dateTime[2]),
      Number(dateTime[3]),
      Number(dateTime[4]),
      Number(dateTime[5]),
      dateTime[6] ? Number(dateTime[6]) : 0,
      dateTime[7] ? Number(dateTime[7].padEnd(3, '0')) : 0
    )
  }

  // 带时区或其他 ISO 变体交给引擎解析。
  const parsed = new Date(input)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

export function frontmatterTitle(
  data: Record<string, unknown>,
  fallback: string
): string {
  return toScalarString(data.title) ?? fallback
}

export function frontmatterDate(
  data: Record<string, unknown>,
  fallback: Date
): { date: Date; fallbackUsed: boolean } {
  const parsed = parseDateValue(data.date)
  if (parsed) return { date: parsed, fallbackUsed: false }
  return { date: fallback, fallbackUsed: true }
}
