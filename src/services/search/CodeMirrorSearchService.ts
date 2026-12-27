import { RangeSetBuilder, StateEffect, StateField, type Extension } from '@codemirror/state'
import { Decoration, DecorationSet, EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import type { SearchConfig } from '@/utils/search'
import { expandRegexReplacement } from '@/utils/searchReplace'
import { findTextMatches, type MatchedRange, type SearchSpec } from './searchMatcher'
import type { SearchService, SearchResult, ReplaceResult } from './types'
import { clearAllCodeBlockSearch } from './codeBlockSearchHighlight'
import { useSearchStore } from '@/stores/search'

interface CmSearchState {
  matches: MatchedRange[]
  activeIndex: number
}

const setCmSearchState = StateEffect.define<CmSearchState>()

const emptySearchState: CmSearchState = { matches: [], activeIndex: -1 }

const searchMatchMark = Decoration.mark({ class: 'cm-searchMatch' })
const selectedSearchMatchMark = Decoration.mark({ class: 'cm-searchMatch cm-searchMatch-selected' })

const searchHighlightTheme = EditorView.baseTheme({
  '&light .cm-searchMatch': { backgroundColor: 'rgba(255, 204, 0, 0.4)' },
  '&dark .cm-searchMatch': { backgroundColor: 'rgba(255, 204, 0, 0.32)' },
  '&light .cm-searchMatch-selected': { backgroundColor: 'rgba(255, 153, 0, 0.7)' },
  '&dark .cm-searchMatch-selected': { backgroundColor: 'rgba(255, 153, 0, 0.62)' },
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

interface CmMatch extends MatchedRange {
  preview?: string
  previewStart?: number
  previewEnd?: number
  matchedText?: string
  kind?: 'source'
  line?: number
  column?: number
}

function enrichMatches(view: EditorView, matches: MatchedRange[]): CmMatch[] {
  const doc = view.state.doc
  return matches.map(match => {
    const line = doc.lineAt(match.from)
    const column = match.from - line.from
    const length = match.to - match.from
    const previewStart = Math.max(0, column - 40)
    const previewEnd = Math.min(line.text.length, column + length + 40)
    return {
      ...match,
      preview: line.text.slice(previewStart, previewEnd),
      previewStart: column - previewStart,
      previewEnd: column - previewStart + length,
      matchedText: line.text.slice(column, column + length),
      kind: 'source',
      line: line.number,
      column: column + 1,
    }
  })
}

function getSearchStoreSafe(): ReturnType<typeof useSearchStore> | null {
  try {
    return useSearchStore()
  } catch {
    // 单测/无 Pinia 环境（EditorPool 直接构造服务）下静默降级
    return null
  }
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
    const matches = enrichMatches(view, result.matches)
    this.lastSpec = spec

    const store = getSearchStoreSafe()
    if (store) store.currentQuery = spec

    if (result.error || matches.length === 0) {
      this.lastQueryKey = queryKey(spec)
      this.lastActiveIndex = -1
      if (store) {
        store.currentMatches = []
        store.totalMatches = 0
        store.currentIndex = -1
      }
      this.applyState([], -1)
      return { current: 0, total: 0 }
    }

    const key = queryKey(spec)
    let activeIndex = 0
    if (key === this.lastQueryKey && this.lastActiveIndex >= 0 && this.lastActiveIndex < matches.length) {
      activeIndex = this.lastActiveIndex
    }
    this.lastQueryKey = key

    if (store) {
      store.currentMatches = matches
      store.totalMatches = matches.length
      store.currentIndex = activeIndex
    }
    this.applyState(matches, activeIndex)

    if (options?.select !== false) {
      const target = matches[activeIndex]
      view.dispatch({
        selection: { anchor: target.from, head: target.to },
        scrollIntoView: true,
      })
    }

    return { current: activeIndex, total: matches.length }
  }

  clear(): void {
    clearAllCodeBlockSearch()
    const store = getSearchStoreSafe()
    if (store) {
      store.currentQuery = null
      store.currentMatches = []
      store.totalMatches = 0
      store.currentIndex = -1
    }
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
    const store = getSearchStoreSafe()
    if (store) store.currentIndex = nextIndex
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
    const store = getSearchStoreSafe()
    if (store) store.currentIndex = prevIndex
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
    const newMatches = enrichMatches(view, after.matches)
    const store = getSearchStoreSafe()
    if (store) {
      store.currentMatches = newMatches
      store.totalMatches = newMatches.length
    }
    if (newMatches.length === 0) {
      if (store) store.currentIndex = -1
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
    if (store) store.currentIndex = nextIndex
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
    const newMatches = enrichMatches(view, after.matches)
    const store = getSearchStoreSafe()
    if (store) {
      store.currentMatches = newMatches
      store.totalMatches = newMatches.length
      store.currentIndex = newMatches.length > 0 ? 0 : -1
    }
    this.applyState(newMatches, newMatches.length > 0 ? 0 : -1)
    this.lastActiveIndex = newMatches.length > 0 ? 0 : -1
    return { replaced: matches.length }
  }
}
