import { Plugin, PluginKey, EditorState, Transaction, TextSelection } from '@milkdown/kit/prose/state'
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view'
import type { EditorView } from '@milkdown/kit/prose/view'
import type { Node } from '@milkdown/kit/prose/model'
import { $prose } from '@milkdown/kit/utils'
import type { SearchConfig } from '@/utils/search'
import { expandRegexReplacement } from '@/utils/searchReplace'
import { findTextMatches, type SearchSpec } from './searchMatcher'
import { leadingMarksAt } from './replaceMarks'
import type { SearchService, SearchResult, ReplaceResult } from './types'
import { useSearchStore } from '@/stores/search'
import { publishCodeBlockSearchState, clearAllCodeBlockSearch, updateCodeBlockSearchMatches, type GlobalCodeBlockMatch } from './codeBlockSearchHighlight'

interface SearchQuery {
  search: string
  caseSensitive: boolean
  wholeWord: boolean
  regexp: boolean
}

interface MatchInfo {
  from: number
  to: number
  match?: RegExpExecArray
  matchStart?: number
  /** ProseMirror position of the enclosing code_block node (for position conversion) */
  codeBlockPmPos?: number
  /** 侧栏结果用的上下文片段（纯文本） */
  preview?: string
  previewStart?: number
  previewEnd?: number
  matchedText?: string
  kind?: 'text' | 'code'
}

const searchPluginKey = new PluginKey<SearchState>('search-highlight')

interface SearchState {
  query: SearchQuery | null
  decorations: DecorationSet
  activeIndex: number
  totalMatches: number
  matches: MatchInfo[]
}


interface SearchBlockMeta {
  contentStart: number
  end: number
  text: string
  kind: 'text' | 'code'
  indexByPos: Map<number, number>
}

function collectSearchBlocks(doc: Node): SearchBlockMeta[] {
  const blocks: SearchBlockMeta[] = []
  doc.descendants((node: Node, pos: number) => {
    if (node.type.name === 'code_block') {
      const text = node.textContent
      const contentStart = pos + 1
      const indexByPos = new Map<number, number>()
      for (let i = 0; i < text.length; i++) indexByPos.set(contentStart + i, i)
      blocks.push({ contentStart, end: contentStart + node.content.size, text, kind: 'code', indexByPos })
      return false
    }

    if (node.isTextblock) {
      let text = ''
      let charIndex = 0
      const indexByPos = new Map<number, number>()
      node.descendants((child: Node, childPos: number) => {
        if (child.isText && child.text) {
          const absolute = pos + 1 + childPos
          for (let i = 0; i < child.text.length; i++) {
            indexByPos.set(absolute + i, charIndex)
            charIndex++
          }
          text += child.text
        } else if (child.isLeaf || child.isInline) {
          // 换行/图片等 inline 原子：占一个预览字符，但不参与命中
          indexByPos.set(pos + 1 + childPos, charIndex)
          text += child.type.name === 'hard_break' ? '\n' : ' '
          charIndex++
        }
        return true
      })
      blocks.push({ contentStart: pos + 1, end: pos + 1 + node.content.size, text, kind: 'text', indexByPos })
      return false
    }

    return true
  })
  return blocks
}

function enrichMatches(doc: Node, matches: MatchInfo[]): void {
  const blocks = collectSearchBlocks(doc)
  let blockIndex = 0

  for (const match of matches) {
    while (blockIndex < blocks.length && blocks[blockIndex].end <= match.from) blockIndex++
    const block = blocks[blockIndex]
    if (!block || match.from < block.contentStart || match.from > block.end) continue

    const local = block.indexByPos.get(match.from)
    if (local === undefined) continue
    const length = Math.max(0, match.to - match.from)
    const matchedText = block.text.slice(local, local + length)

    let previewStart: number
    let previewEnd: number
    if (block.kind === 'code') {
      const lineStart = block.text.lastIndexOf('\n', local - 1) + 1
      const nextBreak = block.text.indexOf('\n', local)
      const lineEnd = nextBreak === -1 ? block.text.length : nextBreak
      previewStart = Math.max(lineStart, local - 40)
      previewEnd = Math.min(lineEnd, local + length + 40)
    } else {
      previewStart = Math.max(0, local - 40)
      previewEnd = Math.min(block.text.length, local + length + 40)
    }

    match.preview = block.text.slice(previewStart, previewEnd)
    match.previewStart = local - previewStart
    match.previewEnd = local - previewStart + length
    match.matchedText = matchedText
    match.kind = block.kind
  }
}

export function findAllMatches(doc: Node, query: SearchQuery): MatchInfo[] {
  const matches: MatchInfo[] = []
  const seen = new Set<string>()
  const addMatch = (info: MatchInfo): void => {
    const key = `${info.from}:${info.to}`
    if (seen.has(key)) return
    seen.add(key)
    matches.push(info)
  }

  const spec: SearchSpec = query

  // Pass 1: 逐文本节点匹配（代码块内容也在这里命中；保留 codeBlockPmPos 供内嵌 CM 高亮）
  let currentCodeBlockPmPos: number | undefined
  let queryError = false
  doc.descendants((node: Node, pos: number) => {
    if (node.type.name === 'code_block') {
      currentCodeBlockPmPos = pos
    } else if (node.isBlock) {
      // 离开代码块进入下一个块时必须复位，否则后面的正文命中会被错误
      // 标记为“属于上一个代码块”，激活高亮会发错目标。
      currentCodeBlockPmPos = undefined
    }

    if (node.isText && node.text) {
      const result = findTextMatches(node.text, spec)
      if (result.error) {
        queryError = true
        return false
      }
      for (const range of result.matches) {
        addMatch({
          from: pos + range.from,
          to: pos + range.to,
          match: range.match,
          matchStart: pos,
          codeBlockPmPos: currentCodeBlockPmPos,
        })
      }
    }
  })
  if (queryError) return []

  // Pass 2: 同一文本块内跨 inline mark 拼接匹配。
  // ProseMirror 会把 "al**pha**" 拆成两个 text 节点；逐节点搜索会漏掉
  // 视觉上连续的 alpha。这里按文本块拼接文本，并用位置映射把命中转回 PM 位置。
  const SEPARATOR = '\u0000'
  doc.descendants((node: Node, pos: number) => {
    if (!node.isTextblock) return true

    let text = ''
    const posMap: number[] = []
    node.descendants((child: Node, childPos: number) => {
      if (child.isText && child.text) {
        const absolute = pos + 1 + childPos
        text += child.text
        for (let i = 0; i < child.text.length; i++) posMap.push(absolute + i)
      } else if (child.isLeaf || child.isInline) {
        // 图片/换行等 inline 原子：插入分隔符，避免把两侧文字误拼成一个词
        text += SEPARATOR
        posMap.push(pos + 1 + childPos)
      }
      return true
    })

    if (!text) return false
    const result = findTextMatches(text, spec)
    if (result.error) {
      queryError = true
      return false
    }
    for (const range of result.matches) {
      if (text.substring(range.from, range.to).includes(SEPARATOR)) continue
      const from = posMap[range.from]
      const to = posMap[range.to - 1] + 1
      if (from === undefined || to === undefined) continue
      addMatch({
        from,
        to,
        match: range.match,
        matchStart: pos,
        codeBlockPmPos: undefined,
      })
    }
    return false
  })

  if (queryError) return []
  matches.sort((a, b) => a.from - b.from || a.to - b.to)
  enrichMatches(doc, matches)
  return matches
}

function buildDecorationsFromMatches(doc: Node, matches: MatchInfo[], activeIndex: number): DecorationSet {
  const decorations: Decoration[] = []

  matches.forEach((match, i) => {
    decorations.push(
      Decoration.inline(match.from, match.to, {
        class: i === activeIndex ? 'ProseMirror-active-search-match' : 'ProseMirror-search-match',
      }),
    )
  })

  return DecorationSet.create(doc, decorations)
}

function findNextIndex(matches: MatchInfo[], from: number): number {
  const idx = matches.findIndex(m => m.from >= from)
  return idx !== -1 ? idx : 0
}

export const searchPlugin = $prose(() => new Plugin<SearchState>({
  key: searchPluginKey,
  props: {
    decorations: (state) => {
      const pluginState = searchPluginKey.getState(state)
      return pluginState?.decorations || DecorationSet.empty
    },
  },
  state: {
    init: (): SearchState => ({
      query: null,
      decorations: DecorationSet.empty,
      activeIndex: 0,
      totalMatches: 0,
      matches: [],
    }),
    apply: (tr: Transaction, value: SearchState, _prevState: EditorState, state: EditorState): SearchState => {
      const meta = tr.getMeta(searchPluginKey)

      if (!meta && !tr.docChanged) {
        return value
      }

      const newState = { ...value }

      // --- Path 1: Search query changed (set/clear) ---
      if (meta && (meta as { type: string }).type === 'set' && (meta as { query?: SearchQuery }).query) {
        const { query, activeIndex, matches: providedMatches } = meta as { type: string; query: SearchQuery; activeIndex?: number; matches?: MatchInfo[] }

        // 优先复用派发方已算好的匹配（search()/replaceNext 与本 apply 同批
        // 文档、同步执行，位置等价），同一次操作不再跑第二遍全量匹配；
        // 缺省回退自算，保持任何 'set' 派发的通用性
        const matches = providedMatches ?? findAllMatches(state.doc, query)

        newState.query = query
        newState.matches = matches
        newState.totalMatches = matches.length
        newState.activeIndex = activeIndex ?? 0
        newState.decorations = buildDecorationsFromMatches(state.doc, matches, newState.activeIndex)

        const store = useSearchStore()
        store.currentMatches = matches
        store.totalMatches = matches.length
        store.currentIndex = newState.activeIndex
        return newState
      }

      if (meta && (meta as { type: string }).type === 'clear') {
        newState.query = null
        newState.decorations = DecorationSet.empty
        newState.activeIndex = 0
        newState.totalMatches = 0
        newState.matches = []

        const store = useSearchStore()
        store.currentMatches = []
        store.totalMatches = 0
        store.currentIndex = -1
        return newState
      }

      // --- Path 2: Document changed — tiptap-style mapping ---
      if (tr.docChanged && value.query && value.query.search) {
        const matches = findAllMatches(state.doc, value.query)

        newState.matches = matches
        newState.totalMatches = matches.length

        // Map the previous active match's position through the transaction mapping
        let activeIndex = 0
        if (matches.length > 0 && value.activeIndex < value.matches.length) {
          const prevMatch = value.matches[value.activeIndex]
          if (prevMatch) {
            const mappedFrom = tr.mapping.map(prevMatch.from, 1)
            activeIndex = findNextIndex(matches, mappedFrom)
          }
        } else if (matches.length === 0) {
          activeIndex = 0
        }

        newState.activeIndex = activeIndex
        newState.decorations = buildDecorationsFromMatches(state.doc, matches, activeIndex)

        const store = useSearchStore()
        store.currentMatches = matches
        store.totalMatches = matches.length
        store.currentIndex = activeIndex
        updateCodeBlockSearchMatches(matches, activeIndex)
        return newState
      }

      if (tr.docChanged) {
        newState.decorations = DecorationSet.empty
        newState.matches = []
        newState.totalMatches = 0
        newState.activeIndex = 0

        const store = useSearchStore()
        store.currentMatches = []
        store.totalMatches = 0
        store.currentIndex = -1
        clearAllCodeBlockSearch()
        return newState
      }

      // --- Path 3: Non-doc-change transactions ---
      newState.decorations = newState.decorations.map(tr.mapping, tr.doc)

      if (meta) {
        const { type, activeIndex } = meta as { type: string; activeIndex?: number }
        if (type === 'setActive') {
          newState.activeIndex = activeIndex ?? 0
          newState.decorations = buildDecorationsFromMatches(state.doc, newState.matches, newState.activeIndex)
        }
      }

      const store = useSearchStore()
      store.currentIndex = newState.activeIndex

      return newState
    },
  },
}))

export function getSearchPlugin() {
  return searchPlugin
}

export function getSearchPluginKey() {
  return searchPluginKey
}

/**
 * CrepeSearchService - ProseMirror 编辑器搜索服务
 *
 * Architecture follows tiptap's find-and-replace plugin pattern:
 * - activeIndex is managed by the StateField (single source of truth)
 * - Document changes use tr.mapping.map() to track active match position
 * - Navigation (findNext/findPrev) is pure index-based, independent of cursor
 * - replaceNext uses a single dispatch with selection + meta
 */
export class CrepeSearchService implements SearchService {
  private get store() {
    return useSearchStore()
  }

  constructor(private getView: () => EditorView | null) {}

  get isReplacing(): boolean {
    return false
  }

  /** 文档变化时插件 apply（Path 2）已自行重算并写入共享计数 */
  readonly selfWritesStoreOnDocChange = true

  search(config: SearchConfig, options?: { select?: boolean }): SearchResult {
    const view = this.getView()
    if (!view) {
      return { current: 0, total: 0 }
    }

    const state = view.state
    const searchQuery: SearchQuery = {
      search: config.search,
      caseSensitive: config.caseSensitive ?? false,
      wholeWord: config.wholeWord ?? false,
      regexp: config.regexp ?? false,
    }

    // 始终从当前文档重新计算，避免跨 tab 缓存污染
    const matches = findAllMatches(state.doc, searchQuery)

    this.store.currentQuery = searchQuery
    this.store.currentMatches = matches

    // Determine active index: preserve if query unchanged, else start from 0
    const pluginState = searchPluginKey.getState(state)
    let activeIndex = 0
    if (pluginState?.query
      && pluginState.query.search === searchQuery.search
      && pluginState.query.caseSensitive === searchQuery.caseSensitive
      && pluginState.query.wholeWord === searchQuery.wholeWord
      && pluginState.query.regexp === searchQuery.regexp
      && pluginState.matches.length > 0
      && pluginState.activeIndex < pluginState.matches.length) {
      // Same query — preserve current active index
      activeIndex = pluginState.activeIndex
    } else if (options?.select !== false && matches.length > 0) {
      // New search — start from first match
      activeIndex = 0
    }

    const tr = state.tr.setMeta(searchPluginKey, { type: 'set', query: searchQuery, activeIndex, matches })

    if (matches.length > 0 && options?.select !== false) {
      const firstMatch = matches[activeIndex] ?? matches[0]
      tr.setSelection(
        new TextSelection(state.doc.resolve(firstMatch.from), state.doc.resolve(firstMatch.to)),
      ).scrollIntoView()
      this.ensureMatchVisible(view, firstMatch.from)
    }

    view.dispatch(tr)
    this.publishFromView(view)

    return {
      current: activeIndex,
      total: matches.length,
    }
  }

  clear(): void {
    this.store.currentQuery = null
    this.store.currentMatches = []
    this.store.currentIndex = -1

    clearAllCodeBlockSearch()

    const view = this.getView()
    if (view) {
      const tr = view.state.tr.setMeta(searchPluginKey, { type: 'clear' })
      view.dispatch(tr)
    }
    clearAllCodeBlockSearch()
  }

  findNext(): SearchResult {
    const view = this.getView()
    if (!view) {
      return { current: 0, total: 0 }
    }

    if (!this.store.currentQuery || !this.store.currentQuery.search) {
      return { current: 0, total: 0 }
    }

    const matches = this.store.currentMatches
    if (matches.length === 0) {
      return { current: 0, total: 0 }
    }

    // Pure index-based navigation (tiptap style)
    const pluginState = searchPluginKey.getState(view.state)
    let currentIndex = pluginState?.activeIndex ?? this.store.currentIndex
    if (currentIndex === -1 || currentIndex >= matches.length) {
      currentIndex = 0
    } else {
      currentIndex = (currentIndex + 1) % matches.length
    }

    const nextMatch = matches[currentIndex]
    const state = view.state
    const tr = state.tr.setMeta(searchPluginKey, { type: 'setActive', activeIndex: currentIndex }).setSelection(
      new TextSelection(state.doc.resolve(nextMatch.from), state.doc.resolve(nextMatch.to)),
    ).scrollIntoView()
    view.dispatch(tr)

    this.ensureMatchVisible(view, nextMatch.from)
    this.publishFromView(view)

    return {
      current: currentIndex,
      total: matches.length,
    }
  }

  findPrev(): SearchResult {
    const view = this.getView()
    if (!view) {
      return { current: 0, total: 0 }
    }

    if (!this.store.currentQuery || !this.store.currentQuery.search) {
      return { current: 0, total: 0 }
    }

    const matches = this.store.currentMatches
    if (matches.length === 0) {
      return { current: 0, total: 0 }
    }

    // Pure index-based navigation (tiptap style)
    const pluginState = searchPluginKey.getState(view.state)
    let currentIndex = pluginState?.activeIndex ?? this.store.currentIndex
    if (currentIndex === -1 || currentIndex >= matches.length) {
      currentIndex = matches.length - 1
    } else {
      currentIndex = currentIndex <= 0 ? matches.length - 1 : currentIndex - 1
    }

    const prevMatch = matches[currentIndex]
    const state = view.state
    const tr = state.tr.setMeta(searchPluginKey, { type: 'setActive', activeIndex: currentIndex }).setSelection(
      new TextSelection(state.doc.resolve(prevMatch.from), state.doc.resolve(prevMatch.to)),
    ).scrollIntoView()
    view.dispatch(tr)

    this.ensureMatchVisible(view, prevMatch.from)
    this.publishFromView(view)

    return {
      current: currentIndex,
      total: matches.length,
    }
  }

  replaceNext(replacement: string): SearchResult {
    const view = this.getView()
    if (!view) {
      return { current: 0, total: 0 }
    }

    if (!this.store.currentQuery || !this.store.currentQuery.search) {
      return { current: 0, total: 0 }
    }

    const matches = this.store.currentMatches
    if (matches.length === 0) {
      return { current: 0, total: 0 }
    }

    const state = view.state

    // tiptap style: use activeIndex from plugin state, not cursor position
    const pluginState = searchPluginKey.getState(state)
    let currentIndex = pluginState?.activeIndex ?? this.store.currentIndex
    if (currentIndex === -1 || currentIndex >= matches.length) {
      currentIndex = 0
    }

    const match = matches[currentIndex]
    const replacedText = this.store.currentQuery.regexp && match.match
      ? expandRegexReplacement(replacement, match.match)
      : replacement

    // Single dispatch: replacement + find next match + set selection (tiptap replaceResult pattern)
    const tr = state.tr
    const marks = leadingMarksAt(state.doc, match.from, match.to)
    if (replacedText === '') {
      tr.delete(match.from, match.to)
    } else {
      tr.replaceWith(match.from, match.to, state.schema.text(replacedText, marks))
    }

    // Re-search the entire new document state
    const newMatches = findAllMatches(tr.doc, this.store.currentQuery)
    this.store.currentMatches = newMatches

    // Find first match after the replacement text
    let newCurrentIndex = 0
    if (newMatches.length > 0) {
      const afterPos = match.from + replacedText.length
      newCurrentIndex = findNextIndex(newMatches, afterPos)

      const nextMatch = newMatches[newCurrentIndex]
      tr.setSelection(
        new TextSelection(tr.doc.resolve(nextMatch.from), tr.doc.resolve(nextMatch.to)),
      )
      tr.scrollIntoView()
    }

    tr.setMeta(searchPluginKey, { type: 'set', query: this.store.currentQuery, activeIndex: newCurrentIndex, matches: newMatches })

    view.dispatch(tr)
    this.publishFromView(view)

    return {
      current: newCurrentIndex,
      total: newMatches.length,
    }
  }

  replaceAll(replacement: string): ReplaceResult {
    const view = this.getView()
    if (!view) {
      return { replaced: 0 }
    }

    if (!this.store.currentQuery || !this.store.currentQuery.search) {
      return { replaced: 0 }
    }

    const matches = this.store.currentMatches
    if (matches.length === 0) {
      return { replaced: 0 }
    }

    const initialState = view.state
    const query = this.store.currentQuery
    let replacedCount = 0

    let tr = initialState.tr

    for (let i = matches.length - 1; i >= 0; i--) {
      const match = matches[i]

      if (match.to > initialState.doc.content.size) {
        continue
      }

      const replacedText = query.regexp && match.match
        ? expandRegexReplacement(replacement, match.match)
        : replacement

      const marks = leadingMarksAt(initialState.doc, match.from, match.to)
      tr = replacedText === ''
        ? tr.delete(match.from, match.to)
        : tr.replaceWith(match.from, match.to, initialState.schema.text(replacedText, marks))
      replacedCount++

      if (replacedCount > 10000) {
        break
      }
    }

    if (replacedCount > 0) {
      view.dispatch(tr)
      this.publishFromView(view)
    }

    return { replaced: replacedCount }
  }

  /**
   * 把当前插件状态里的代码块命中发布给内嵌 CodeMirror。
   * 每次 search/find/replace 后调用，快照会同步到所有已注册代码块；
   * 懒创建/滚动回收后的代码块注册时也会主动拉取这份快照。
   */
  private publishFromView(view: EditorView): void {
    const state = searchPluginKey.getState(view.state)
    if (!state?.query || state.matches.length === 0) {
      publishCodeBlockSearchState(null)
      return
    }

    const matches: GlobalCodeBlockMatch[] = []
    state.matches.forEach((match, index) => {
      if (match.codeBlockPmPos === undefined) return
      matches.push({
        from: match.from,
        to: match.to,
        codeBlockPmPos: match.codeBlockPmPos,
        index,
      })
    })

    publishCodeBlockSearchState({
      ownerView: view,
      matches,
      activeIndex: state.activeIndex,
    })
  }

  private ensureMatchVisible(view: EditorView, pos: number): void {
    setTimeout(() => {
      try {
        let scrollContainer: HTMLElement | null = null

        let el = view.dom.parentElement as HTMLElement | null
        while (el) {
          const style = window.getComputedStyle(el)
          if (style.overflowY === 'auto' || style.overflowY === 'scroll') {
            scrollContainer = el
            break
          }
          el = el.parentElement
        }

        if (!scrollContainer) return

        let targetElement: HTMLElement | null = null

        const domResult = view.domAtPos(pos)
        if (domResult && domResult.node) {
          if (domResult.node.nodeType === 1) {
            targetElement = domResult.node as HTMLElement
          } else if (domResult.node.nodeType === 3) {
            targetElement = (domResult.node as Text).parentElement
          }
        }

        if (!targetElement) return

        const elementRect = targetElement.getBoundingClientRect()
        const containerRect = scrollContainer.getBoundingClientRect()

        const isVisible = (
          elementRect.top >= containerRect.top &&
          elementRect.bottom <= containerRect.bottom
        )

        if (!isVisible) {
          const scrollTop = scrollContainer.scrollTop
          const relativeTop = elementRect.top - containerRect.top
          const targetScrollTop = scrollTop + relativeTop - 50

          scrollContainer.scrollTo({
            top: Math.max(0, targetScrollTop),
            behavior: 'smooth',
          })
        }
      } catch {
        // ignore scroll errors
      }
    }, 50)
  }
}
