/**
 * Frontmatter 选区同步插件
 *
 * 点击 frontmatter 后，浏览器会立刻更新 DOM 选区，但 ProseMirror 的
 * `state.selection` 要等 selectionchange 才对齐。若用户在同一个事件循环里
 * 紧接着按 Enter / Backspace / 方向键，PM 会拿旧 selection 执行命令：
 * 典型表现是「光标在第一行，回车却插到 frontmatter 开头」。
 *
 * 这里在 PM 处理按键前，把 DOM 选区同步进 state。插件只在本插件认为
 * 选区落在 frontmatter 内时动手，其他位置完全走原生逻辑。
 */

import { $prose } from '@milkdown/kit/utils'
import { Plugin, Selection, TextSelection } from '@milkdown/kit/prose/state'
import type { Node as ProseNode } from '@milkdown/kit/prose/model'
import type { EditorView } from '@milkdown/kit/prose/view'

function isInsideFrontmatter(doc: ProseNode, pos: number): boolean {
  const frontmatter = doc.firstChild
  if (!frontmatter || frontmatter.type.name !== 'frontmatter') return false
  // frontmatter 占据 [0, nodeSize]；内容区间是 (0, nodeSize)。
  return pos > 0 && pos < frontmatter.nodeSize
}

function syncSelectionFromDom(view: EditorView): boolean {
  const domSelection = window.getSelection()
  if (!domSelection || domSelection.rangeCount === 0) return false

  const { anchorNode, focusNode } = domSelection
  if (!anchorNode || !focusNode) return false
  if (!view.dom.contains(anchorNode) || !view.dom.contains(focusNode)) return false

  const clamp = (pos: number) => Math.min(Math.max(pos, 0), view.state.doc.content.size)
  let anchorPos: number
  let focusPos: number
  try {
    anchorPos = clamp(view.posAtDOM(anchorNode, domSelection.anchorOffset))
    focusPos = clamp(view.posAtDOM(focusNode, domSelection.focusOffset))
  } catch {
    return false
  }

  const doc = view.state.doc
  if (!isInsideFrontmatter(doc, anchorPos) && !isInsideFrontmatter(doc, focusPos)) {
    return false
  }

  let selection: Selection
  if (anchorPos !== focusPos) {
    selection = TextSelection.between(doc.resolve(anchorPos), doc.resolve(focusPos), -1)
  } else {
    selection = Selection.near(doc.resolve(focusPos), -1)
  }
  if (!selection || view.state.selection.eq(selection)) return false

  view.dispatch(view.state.tr.setSelection(selection))
  return true
}

export const frontmatterSelectionPlugin = $prose(
  () =>
    new Plugin({
      props: {
        handleKeyDown: (view, event) => {
          // 输入法组合期间 Enter 是确认候选词，不能动选区。
          if (view.composing || event.isComposing) return false
          // 带修饰键的按键是命令/快捷键，不应该因为一次点击被改选区。
          if (event.ctrlKey || event.metaKey || event.altKey) return false
          syncSelectionFromDom(view)
          // 同步后继续交给后面的 keymap（Enter/newlineInCode 等）执行。
          return false
        },
      },
    })
)
