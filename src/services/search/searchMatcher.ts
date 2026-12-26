/**
 * 统一的文本匹配器：ProseMirror 正文、代码块内嵌 CodeMirror、源码 CodeMirror
 * 必须使用同一套查询语义，避免“正文能搜到、代码块搜不到”的分叉。
 *
 * 说明：整词沿用 JS `\b` 语义（与现有行为一致）；中文等无空格语言下
 * 整词选项仍按非单词字符边界判断，属于已知限制。
 */

export interface SearchSpec {
  search: string
  caseSensitive: boolean
  wholeWord: boolean
  regexp: boolean
}

export type SearchMatchError = 'invalidRegex' | 'matchEmpty'

export interface MatchedRange {
  from: number
  to: number
  /** 正则模式下的 exec 结果（用于 $1/$& 等替换展开）；字面量匹配为 undefined。 */
  match?: RegExpExecArray
}

export interface TextMatchResult {
  matches: MatchedRange[]
  error: SearchMatchError | null
}

export const SEARCH_MATCH_LIMIT = 10000

export function escapeSearchText(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function buildPattern(spec: SearchSpec): string {
  return spec.regexp ? spec.search : escapeSearchText(spec.search)
}

// 整词边界按 ASCII 单词字符判断：这样 note 不会命中 notebook，
// 同时“笔记”能在“顾念笔记”中命中（中文不被当作  所需的单词字符，
// 直接用  包裹会因为两侧都是非单词字符而永远不匹配）。
const isAsciiWordChar = (ch: string): boolean => /[A-Za-z0-9_]/.test(ch)

/**
 * 在纯文本中查找所有命中。
 * - 无效正则 / 可匹配空串的正则返回 error，调用方应展示错误而不是当作 0 命中。
 * - 结果按位置升序，最多 limit 条。
 */
export function findTextMatches(
  text: string,
  spec: SearchSpec,
  limit: number = SEARCH_MATCH_LIMIT
): TextMatchResult {
  if (!spec.search) return { matches: [], error: null }

  const pattern = buildPattern(spec)
  const flags = spec.caseSensitive ? 'gu' : 'giu'
  let regex: RegExp
  try {
    regex = new RegExp(pattern, flags)
  } catch {
    return { matches: [], error: 'invalidRegex' }
  }

  // 空匹配会让高亮/替换陷入零长度循环，这里提前拒绝。
  try {
    const emptyProbe = new RegExp(pattern, flags.replace('g', ''))
    if (emptyProbe.test('')) return { matches: [], error: 'matchEmpty' }
  } catch {
    return { matches: [], error: 'invalidRegex' }
  }

  const matches: MatchedRange[] = []
  let found: RegExpExecArray | null
  while ((found = regex.exec(text)) !== null) {
    if (found[0].length === 0) {
      regex.lastIndex++
      continue
    }
    if (spec.wholeWord) {
      const before = found.index > 0 ? text[found.index - 1] : ''
      const after = text[found.index + found[0].length] ?? ''
      if ((before && isAsciiWordChar(before)) || (after && isAsciiWordChar(after))) continue
    }
    matches.push({
      from: found.index,
      to: found.index + found[0].length,
      match: spec.regexp ? found : undefined,
    })
    if (matches.length >= limit) break
  }

  return { matches, error: null }
}
