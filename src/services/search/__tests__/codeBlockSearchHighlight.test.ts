import { describe, expect, it, vi } from 'vitest'
import type { EditorView as CmEditorView } from '@codemirror/view'
import type { EditorView as PmEditorView } from '@milkdown/kit/prose/view'
import {
  clearAllCodeBlockSearch,
  publishCodeBlockSearchState,
  registerCodeBlock,
  updateCodeBlockSearchMatches,
  type BlockLocation,
  type CodeBlockSearchSnapshot,
} from '../codeBlockSearchHighlight'

function cmView(dom: HTMLElement): { view: CmEditorView; dispatch: ReturnType<typeof vi.fn> } {
  const dispatch = vi.fn()
  return { view: { dom, dispatch } as unknown as CmEditorView, dispatch }
}

function locator(ownerView: PmEditorView, blockPos = 5, contentStart = 6): () => BlockLocation {
  return () => ({ ownerView, blockPos, contentStart })
}

function effectState(dispatch: ReturnType<typeof vi.fn>) {
  // 一次应用会 dispatch 状态效果 + 激活行滚动效果；这里取状态快照那一次。
  for (let i = dispatch.mock.calls.length - 1; i >= 0; i--) {
    const effect = (dispatch.mock.calls[i]?.[0] as {
      effects?: { value?: { matches?: Array<{ from: number; to: number }>; activeIndex?: number } }
    } | undefined)?.effects?.value
    if (effect && Array.isArray(effect.matches)) {
      return effect as { matches: Array<{ from: number; to: number }>; activeIndex: number }
    }
  }
  return undefined
}

describe('codeBlockSearchHighlight — 快照分发与注册拉取', () => {
  it('只把命中发给 owner 编辑器下的代码块，并换算成本地偏移', () => {
    const ownerA = {} as PmEditorView
    const ownerB = {} as PmEditorView
    const a = cmView(document.createElement('div'))
    const b = cmView(document.createElement('div'))
    registerCodeBlock(a.view, locator(ownerA))
    registerCodeBlock(b.view, locator(ownerB))
    a.dispatch.mockClear()
    b.dispatch.mockClear()

    const snapshot: CodeBlockSearchSnapshot = {
      ownerView: ownerA,
      matches: [{ from: 7, to: 10, codeBlockPmPos: 5, index: 0 }],
      activeIndex: 0,
    }
    publishCodeBlockSearchState(snapshot)

    expect(effectState(a.dispatch)).toEqual({
      matches: [{ from: 1, to: 4 }],
      activeIndex: 0,
    })
    expect(effectState(b.dispatch)).toEqual({ matches: [], activeIndex: -1 })
  })

  it('同位置不同 owner 的代码块不会串 active', () => {
    const ownerA = {} as PmEditorView
    const ownerB = {} as PmEditorView
    const a = cmView(document.createElement('div'))
    const b = cmView(document.createElement('div'))
    registerCodeBlock(a.view, locator(ownerA, 5, 6))
    registerCodeBlock(b.view, locator(ownerB, 5, 6))
    a.dispatch.mockClear()
    b.dispatch.mockClear()

    publishCodeBlockSearchState({
      ownerView: ownerA,
      matches: [
        { from: 7, to: 9, codeBlockPmPos: 5, index: 0 },
        { from: 12, to: 15, codeBlockPmPos: 5, index: 1 },
      ],
      activeIndex: 1,
    })

    expect(effectState(a.dispatch)).toEqual({
      matches: [{ from: 1, to: 3 }, { from: 6, to: 9 }],
      activeIndex: 1,
    })
    expect(effectState(b.dispatch)).toEqual({ matches: [], activeIndex: -1 })
  })

  it('代码块在搜索打开后才注册时，注册即拉取当前快照（懒创建/回收重建）', () => {
    const owner = {} as PmEditorView
    publishCodeBlockSearchState({
      ownerView: owner,
      matches: [{ from: 20, to: 24, codeBlockPmPos: 18, index: 2 }],
      activeIndex: 2,
    })

    const late = cmView(document.createElement('div'))
    registerCodeBlock(late.view, locator(owner, 18, 19))

    expect(effectState(late.dispatch)).toEqual({
      matches: [{ from: 1, to: 5 }],
      activeIndex: 0,
    })
  })

  it('文档继续输入后 updateCodeBlockSearchMatches 复用 owner 并刷新代码块', () => {
    const owner = {} as PmEditorView
    const a = cmView(document.createElement('div'))
    registerCodeBlock(a.view, locator(owner, 5, 6))
    publishCodeBlockSearchState({ ownerView: owner, matches: [], activeIndex: -1 })
    a.dispatch.mockClear()

    // 模拟新建代码块后继续输入命中文档变化（搜索插件 Path 2）
    updateCodeBlockSearchMatches([
      { from: 7, to: 12, codeBlockPmPos: 5 },
      { from: 20, to: 25 },
    ], 0)

    expect(effectState(a.dispatch)).toEqual({
      matches: [{ from: 1, to: 6 }],
      activeIndex: 0,
    })
  })

  it('clearAllCodeBlockSearch 清空所有已注册代码块', () => {
    const owner = {} as PmEditorView
    const a = cmView(document.createElement('div'))
    const b = cmView(document.createElement('div'))
    registerCodeBlock(a.view, locator(owner))
    registerCodeBlock(b.view, locator(owner))
    a.dispatch.mockClear()
    b.dispatch.mockClear()

    clearAllCodeBlockSearch()

    expect(effectState(a.dispatch)).toEqual({ matches: [], activeIndex: -1 })
    expect(effectState(b.dispatch)).toEqual({ matches: [], activeIndex: -1 })
  })
})
