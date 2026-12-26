import { RangeSetBuilder, StateEffect, StateField, type Extension } from '@codemirror/state'
import { Decoration, DecorationSet, EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import type { SearchConfig } from '@/utils/search'
import { expandRegexReplacement } from '@/utils/searchReplace'
import { findTextMatches, type MatchedRange, type SearchSpec } from './searchMatcher'
import type { SearchService, SearchResult, ReplaceResult } from './types'
import { clearAllCodeBlockSearch } from './codeBlockSearchHighlight'

interface CmSearchState {
  matches: MatchedRange[]
  activeIndex: number
}

const setCmSearchState = StateEffect.define<CmSearchState>()

const emptySearchState: CmSearchState = { matches: [], activeIndex: -1 }

const searchMatchMark = Decoration.mark({ class: 'cm-searchMatch' })
const selectedSearchMatchMark = Decoration.mark({ class: 'cm-searchMatch cm-searchMatch-selected' })

const searchHighlightTheme = EditorView.baseTheme({
  '&light .cm-searchMatch': { backgroundColor: '#ffff0054' },
  '&dark .cm-searchMatch': { backgroundColor: '#00ffff8a' },
  '&light .cm-searchMatch-selected': { backgroundColor: '#ff6a0054' },
  '&dark .cm-searchMatch-selected': { backgroundColor: '#ff00ff8a' },
})

const searchHighlightField = StateField.define<CmSearchState>({
  create: () => emptySearchState,
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setCmSearchState)) return effect.value
    }
    if (tr.docChanged && value.matches.length > 0) {
      // 文档变化后、服务重算前：先把旧命中按事务映射，避免高亮瞬间错位。
      const mapped: MatchedRange[] = []
      for (const match of value.matches) {
        const from = tr.changes.mapPos(match.from)
        const to = tr.changes.mapPos(match.to, 1)
        if (from < to) mapped.push({ ...match, from, to })
      }
      return {
        matches: mapped,
        activeIndex: mapped.length === 0 ? -1 : Math.min(value.activeIndex, mapped.length - 1),
      }
    }
    return value
  },
})

function buildSearchDecorations(view: EditorView, matches: MatchedRange[], activeIndex: number): DecorationSet {
  if (matches.length === 0) return Decoration.none

  const builder = new RangeSetBuilder<Decoration>()
  let rangeIndex = 0
  for (let i = 0; i < matches.length; i++) {
    const match = matches[i]
    while (rangeIndex < view.visibleRanges.length && view.visibleRanges[rangeIndex].to <= match.from) {
      rangeIndex++
    }
    if (rangeIndex >= view.visibleRanges.length) break
    if (match.to < view.visibleRanges[rangeIndex].from) continue
    builder.add(match.from, match.to, i === activeIndex ? selectedSearchMatchMark : searchMatchMark)
  }
  return builder.finish()
}

export const codeMirrorSearchHighlight = (): Extension => {
  const searchHighlightPlugin = ViewPlugin.fromClass(class {
    decorations: DecorationSet

    constructor(private view: EditorView) {
      const state = view.state.field(searchHighlightField)
      this.decorations = buildSearchDecorations(view, state.matches, state.activeIndex)
    }

    update(update: ViewUpdate) {
      const state = update.state.field(searchHighlightField)
      if (state !== update.startState.field(searchHighlightField) || update.docChanged || update.viewportChanged) {
        this.decorations = buildSearchDecorations(this.view, state.matches, state.activeIndex)
      }
    }
  }, {
    decorations: plugin => plugin.decorations,
  })

  return [searchHighlightField, searchHighlightPlugin, searchHighlightTheme]
}

const queryKey = (spec: SearchSpec): string =>
  `${spec.caseSensitive ? 1 : 0}${spec.wholeWord ? 1 : 0}${spec.regexp ? 1 : 0}:${spec.search}`

export class CodeMirrorSearchService implements SearchService {
  private _isReplacing = false
  private lastSpec: SearchSpec | null = null
  private lastQueryKey = ''
  private lastActiveIndex = -1

  constructor(private getView: () => EditorView | null) {}

  get isReplacing(): boolean {
    return this._isReplacing
  }

  readonly selfWritesStoreOnDocChange = false

  private applyState(matches: MatchedRange[], activeIndex: number): void {
    const view = this.getView()
    if (!view) return
    this.lastActiveIndex = activeIndex
    view.dispatch({ effects: setCmSearchState.of({ matches, activeIndex }) })
  }

  search(config: SearchConfig, options?: { select?: boolean }): SearchResult {
    const view = this.getView()
    if (!view) return { current: 0, total: 0 }

    // 源码/分屏源码侧搜索时，WYSIWYG 侧代码块高亮不能残留。
    clearAllCodeBlockSearch()

    const spec: SearchSpec = config
    const result = findTextMatches(view.state.doc.toString(), spec)
    this.lastSpec = spec

    if (result.error || result.matches.length === 0) {
      this.lastQueryKey = queryKey(spec)
      this.lastActiveIndex = -1
      this.applyState([], -1)
      return { current: 0, total: 0 }
    }

    const key = queryKey(spec)
    let activeIndex = 0
    if (key === this.lastQueryKey && this.lastActiveIndex >= 0 && this.lastActiveIndex < result.matches.length) {
      activeIndex = this.lastActiveIndex
    }
    this.lastQueryKey = key

    this.applyState(result.matches, activeIndex)

    if (options?.select !== false) {
      const target = result.matches[activeIndex]
      view.dispatch({
        selection: { anchor: target.from, head: target.to },
        scrollIntoView: true,
      })
    }

    return { current: activeIndex, total: result.matches.length }
  }

  clear(): void {
    clearAllCodeBlockSearch()
    this.lastSpec = null
    this.lastQueryKey = ''
    this.lastActiveIndex = -1
    this.applyState([], -1)
  }

  findNext(): SearchResult {
    const view = this.getView()
    if (!view) return { current: 0, total: 0 }
    const state = view.state.field(searchHighlightField)
    const { matches } = state
    if (matches.length === 0) return { current: 0, total: 0 }

    const main = view.state.selection.main
    const current = matches.findIndex(m => m.from === main.from && m.to === main.to)
    const nextIndex = current === -1
      ? (state.activeIndex + 1) % matches.length
      : (current + 1) % matches.length
    const target = matches[nextIndex]

    view.dispatch({
      selection: { anchor: target.from, head: target.to },
      scrollIntoView: true,
      effects: setCmSearchState.of({ matches, activeIndex: nextIndex }),
    })
    this.lastActiveIndex = nextIndex
    return { current: nextIndex, total: matches.length }
  }

  findPrev(): SearchResult {
    const view = this.getView()
    if (!view) return { current: 0, total: 0 }
    const state = view.state.field(searchHighlightField)
    const { matches } = state
    if (matches.length === 0) return { current: 0, total: 0 }

    const main = view.state.selection.main
    const current = matches.findIndex(m => m.from === main.from && m.to === main.to)
    const prevIndex = current === -1
      ? (state.activeIndex - 1 + matches.length) % matches.length
      : (current - 1 + matches.length) % matches.length
    const target = matches[prevIndex]

    view.dispatch({
      selection: { anchor: target.from, head: target.to },
      scrollIntoView: true,
      effects: setCmSearchState.of({ matches, activeIndex: prevIndex }),
    })
    this.lastActiveIndex = prevIndex
    return { current: prevIndex, total: matches.length }
  }

  private replaceText(spec: SearchSpec, match: MatchedRange, replacement: string): string {
    return spec.regexp && match.match
      ? expandRegexReplacement(replacement, match.match)
      : replacement
  }

  replaceNext(replacement: string): SearchResult {
    const view = this.getView()
    const spec = this.lastSpec
    if (!view || !spec) return { current: 0, total: 0 }

    const matches = findTextMatches(view.state.doc.toString(), spec).matches
    if (matches.length === 0) return { current: 0, total: 0 }

    const cursor = view.state.selection.main.from
    let index = matches.findIndex(m => m.from >= cursor)
    if (index === -1) index = 0
    const match = matches[index]
    const text = this.replaceText(spec, match, replacement)

    this._isReplacing = true
    try {
      view.dispatch({ changes: { from: match.from, to: match.to, insert: text } })
    } finally {
      this._isReplacing = false
    }

    const after = findTextMatches(view.state.doc.toString(), spec)
    const newMatches = after.matches
    if (newMatches.length === 0) {
      this.applyState([], -1)
      return { current: 0, total: 0 }
    }
    let nextIndex = newMatches.findIndex(m => m.from >= match.from + text.length)
    if (nextIndex === -1) nextIndex = 0
    const target = newMatches[nextIndex]
    view.dispatch({
      selection: { anchor: target.from, head: target.to },
      scrollIntoView: true,
      effects: setCmSearchState.of({ matches: newMatches, activeIndex: nextIndex }),
    })
    this.lastActiveIndex = nextIndex
    return { current: nextIndex, total: newMatches.length }
  }

  replaceAll(replacement: string): ReplaceResult {
    const view = this.getView()
    const spec = this.lastSpec
    if (!view || !spec) return { replaced: 0 }

    const matches = findTextMatches(view.state.doc.toString(), spec).matches
    if (matches.length === 0) return { replaced: 0 }

    const changes = matches
      .map(match => ({
        from: match.from,
        to: match.to,
        insert: this.replaceText(spec, match, replacement),
      }))
      .reverse()

    this._isReplacing = true
    try {
      view.dispatch({ changes })
    } finally {
      this._isReplacing = false
    }

    const after = findTextMatches(view.state.doc.toString(), spec)
    this.applyState(after.matches, after.matches.length > 0 ? 0 : -1)
    this.lastActiveIndex = after.matches.length > 0 ? 0 : -1
    return { replaced: matches.length }
  }
}
