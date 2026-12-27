import { RangeSetBuilder, StateEffect, StateField, type Extension } from '@codemirror/state'
import { Decoration, DecorationSet, EditorView as CmEditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import type { EditorView as PmEditorView } from '@milkdown/kit/prose/view'
import { findEditorViewForDom } from './editorViewRegistry'

export interface BlockLocation {
  ownerView: PmEditorView
  /** 代码块节点在 ProseMirror 文档中的起始位置。 */
  blockPos: number
  /** 代码块内容的起始位置（本地偏移 0 对应的 PM 位置）。 */
  contentStart: number
}

interface BlockSearchState {
  matches: Array<{ from: number; to: number }>
  activeIndex: number
}

const setBlockSearchState = StateEffect.define<BlockSearchState>()

const emptyBlockState: BlockSearchState = { matches: [], activeIndex: -1 }

const searchMatchMark = Decoration.mark({ class: 'cm-searchMatch' })
const selectedSearchMatchMark = Decoration.mark({ class: 'cm-searchMatch cm-searchMatch-selected' })

const codeBlockSearchTheme = CmEditorView.baseTheme({
  '&light .cm-searchMatch': { backgroundColor: 'rgba(255, 204, 0, 0.4)' },
  '&dark .cm-searchMatch': { backgroundColor: 'rgba(255, 204, 0, 0.32)' },
  '&light .cm-searchMatch-selected': { backgroundColor: 'rgba(255, 153, 0, 0.7)' },
  '&dark .cm-searchMatch-selected': { backgroundColor: 'rgba(255, 153, 0, 0.62)' },
})

function buildSearchDecorations(view: CmEditorView, matches: BlockSearchState['matches'], activeIndex: number): DecorationSet {
  if (matches.length === 0) return Decoration.none
  const builder = new RangeSetBuilder<Decoration>()
  let rangeIndex = 0
  for (let i = 0; i < matches.length; i++) {
    const match = matches[i]
    const isActive = i === activeIndex
    while (rangeIndex < view.visibleRanges.length && view.visibleRanges[rangeIndex].to <= match.from) {
      rangeIndex++
    }
    const inView = rangeIndex < view.visibleRanges.length && match.to >= view.visibleRanges[rangeIndex].from
    // 激活命中即使暂时在可视区外也保留装饰：外层编辑器滚动到该行时可直接显示。
    if (!isActive && !inView) continue
    builder.add(match.from, match.to, isActive ? selectedSearchMatchMark : searchMatchMark)
  }
  return builder.finish()
}

const blockSearchField = StateField.define<BlockSearchState>({
  create: () => emptyBlockState,
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setBlockSearchState)) return effect.value
    }
    if (tr.docChanged && value.matches.length > 0) {
      const mapped = value.matches
        .map(match => {
          const from = tr.changes.mapPos(match.from)
          const to = tr.changes.mapPos(match.to, 1)
          return from < to ? { from, to } : null
        })
        .filter((match): match is { from: number; to: number } => match !== null)
      return {
        matches: mapped,
        activeIndex: mapped.length === 0 ? -1 : Math.min(value.activeIndex, mapped.length - 1),
      }
    }
    return value
  },
})

// ---------------------------------------------------------------------------
// 注册表与搜索快照：代码块内部 CM 只负责画，匹配/顺序/激活都由外层搜索服务提供。
// 快照保留在模块级：代码块可能因滚动离开视野被销毁，重新创建时可直接拉取当前状态，
// 不能依赖“下一次搜索变化”再补发。
// ---------------------------------------------------------------------------

export interface GlobalCodeBlockMatch {
  from: number
  to: number
  /** 所属代码块节点在 PM 文档里的位置。 */
  codeBlockPmPos: number
  /** 外层总命中列表中的全局序号。 */
  index: number
}

export interface CodeBlockSearchSnapshot {
  ownerView: PmEditorView
  matches: GlobalCodeBlockMatch[]
  activeIndex: number
}

let currentSnapshot: CodeBlockSearchSnapshot | null = null
const registrations = new Map<CmEditorView, () => BlockLocation | null>()

function ownerMatchesBlock(location: BlockLocation, snapshot: CodeBlockSearchSnapshot): boolean {
  return location.ownerView === snapshot.ownerView
}

function applySnapshotToView(view: CmEditorView, locator: () => BlockLocation | null): void {
  const snapshot = currentSnapshot
  if (!snapshot) {
    view.dispatch({ effects: setBlockSearchState.of(emptyBlockState) })
    return
  }

  const location = locator()
  if (!location || !ownerMatchesBlock(location, snapshot)) {
    view.dispatch({ effects: setBlockSearchState.of(emptyBlockState) })
    return
  }

  const matches: BlockSearchState['matches'] = []
  let activeIndex = -1
  for (const match of snapshot.matches) {
    if (match.codeBlockPmPos !== location.blockPos) continue
    if (match.index === snapshot.activeIndex) activeIndex = matches.length
    matches.push({
      from: match.from - location.contentStart,
      to: match.to - location.contentStart,
    })
  }
  view.dispatch({ effects: setBlockSearchState.of({ matches, activeIndex }) })
  if (activeIndex >= 0 && matches[activeIndex]) {
    const active = matches[activeIndex]
    view.dispatch({ effects: CmEditorView.scrollIntoView(active.from, { y: 'nearest' }) })
    // 长代码块通常没有自己的滚动条（高度随内容展开，外层编辑器滚动）。
    // 用 DOM 节点 scrollIntoView 把内部激活行带到外层可视区。
    requestAnimationFrame(() => {
      try {
        const result = view.domAtPos(active.from)
        const node = result.node
        const el = node.nodeType === 1 ? node as HTMLElement : node.parentElement
        el?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      } catch {
        // DOM 已销毁时忽略
      }
    })
  }
}

export function registerCodeBlock(
  view: CmEditorView,
  locator: () => BlockLocation | null,
  applyImmediately = true,
): void {
  registrations.set(view, locator)
  // 视图仍在构造中时不能 dispatch；生产扩展传入 false，改为下一帧拉取。
  if (applyImmediately) applySnapshotToView(view, locator)
}

/**
 * 发布/清除代码块搜索快照。由外层搜索服务在 search / findNext / findPrev /
 * replace 之后调用；快照变化会同步刷新所有已注册代码块。
 */
export function publishCodeBlockSearchState(snapshot: CodeBlockSearchSnapshot | null): void {
  currentSnapshot = snapshot
  registrations.forEach((locator, view) => applySnapshotToView(view, locator))
}

export function clearAllCodeBlockSearch(): void {
  publishCodeBlockSearchState(null)
}

/**
 * 文档变化后（搜索插件 Path 2 重算）刷新代码块命中。
 * 复用上一次搜索的 ownerView；没有进行中的搜索时不做任何事。
 */
export function updateCodeBlockSearchMatches(
  matches: Array<{ from: number; to: number; codeBlockPmPos?: number }>,
  activeIndex: number
): void {
  const ownerView = currentSnapshot?.ownerView
  if (!ownerView) return

  const codeBlockMatches: GlobalCodeBlockMatch[] = []
  matches.forEach((match, index) => {
    if (match.codeBlockPmPos === undefined) return
    codeBlockMatches.push({
      from: match.from,
      to: match.to,
      codeBlockPmPos: match.codeBlockPmPos,
      index,
    })
  })
  publishCodeBlockSearchState({ ownerView, matches: codeBlockMatches, activeIndex })
}

/** 用公开 posAtDOM 解析代码块位置；不依赖 pmViewDesc/getPos 内部字段。 */
export function resolveBlockLocation(view: CmEditorView): BlockLocation | null {
  const ownerView = findEditorViewForDom(view.dom)
  if (!ownerView) return null

  try {
    const pos = ownerView.posAtDOM(view.contentDOM, 0)
    const $pos = ownerView.state.doc.resolve(pos)

    let depth = $pos.depth
    while (depth > 0) {
      const node = $pos.node(depth)
      if (node.type.name === 'code_block') {
        return {
          ownerView,
          blockPos: $pos.before(depth),
          contentStart: $pos.start(depth),
        }
      }
      depth--
    }

    // 某些节点视图下 posAtDOM 可能返回节点边界而不是内部内容起点，做一次兜底。
    const after = $pos.nodeAfter
    if (after?.type.name === 'code_block') {
      return { ownerView, blockPos: pos, contentStart: pos + 1 }
    }
    const before = $pos.nodeBefore
    if (before?.type.name === 'code_block') {
      const blockPos = pos - before.nodeSize
      return { ownerView, blockPos, contentStart: blockPos + 1 }
    }
  } catch {
    // DOM 尚未挂载/正在销毁
  }

  return null
}

export function codeBlockSearchHighlight(): Extension {
  const searchHighlightPlugin = ViewPlugin.fromClass(class {
    decorations: DecorationSet
    private retryTimer: ReturnType<typeof setTimeout> | null = null

    constructor(private view: CmEditorView) {
      const locator = () => resolveBlockLocation(this.view)
      registerCodeBlock(this.view, locator, false)
      // 构造期不能 dispatch；0ms 后再拉取当前快照。
      setTimeout(() => {
        if (this.view.dom.isConnected && registrations.has(this.view)) {
          applySnapshotToView(this.view, locator)
        }
      }, 0)
      // CodeMirrorBlock 在 Crepe.create() 期间就可能创建；宿主 view 注册表
      // 稍后才就绪。短延迟重试一次，保证已有搜索快照也能立即补上。
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null
        if (this.view.dom.isConnected && registrations.has(this.view)) {
          applySnapshotToView(this.view, locator)
        }
      }, 50)

      const state = this.view.state.field(blockSearchField)
      this.decorations = buildSearchDecorations(this.view, state.matches, state.activeIndex)
    }

    update(update: ViewUpdate) {
      const state = update.state.field(blockSearchField)
      if (state !== update.startState.field(blockSearchField) || update.docChanged || update.viewportChanged) {
        this.decorations = buildSearchDecorations(this.view, state.matches, state.activeIndex)
      }
    }

    destroy() {
      if (this.retryTimer) clearTimeout(this.retryTimer)
      registrations.delete(this.view)
    }
  }, {
    decorations: plugin => plugin.decorations,
  })

  return [blockSearchField, searchHighlightPlugin, codeBlockSearchTheme]
}
