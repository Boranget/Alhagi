/**
 * Frontmatter 删除命令
 *
 * frontmatter 是 isolating 节点，ProseMirror 默认 Backspace/Delete 在节点
 * 边界处不会合并或删除。命令的行为约定：
 * - 光标在节点内容最开头按 Backspace（或最末尾按 Delete）：
 *   - 空节点直接删除；
 *   - 非空节点先选中整块，第二次按键再删，避免一次误删元数据。
 * - 节点已被选中时，Backspace/Delete 删除整块。
 * - 文档只有 frontmatter 时，删除后补一个空段落，保持文档合法。
 *
 * 命令只操作 ProseMirror state，不依赖 Milkdown/Electron，便于单元测试。
 */

import { NodeSelection, TextSelection, type Command, type Transaction } from '@milkdown/kit/prose/state'
import type { Node as ProseNode } from '@milkdown/kit/prose/model'

function isFrontmatter(node: ProseNode | null | undefined): boolean {
  return node?.type.name === 'frontmatter'
}

function removalTransaction(state: Parameters<Command>[0], node: ProseNode): Transaction {
  const tr = state.tr

  if (state.doc.childCount === 1) {
    // topNode 要求 block+，不能留下空文档。
    const paragraph = state.schema.nodes.paragraph.create()
    tr.replaceWith(0, node.nodeSize, paragraph)
    tr.setSelection(TextSelection.near(tr.doc.resolve(1), 1))
  } else {
    tr.delete(0, node.nodeSize)
    tr.setSelection(TextSelection.near(tr.doc.resolve(0), 1))
  }

  return tr.scrollIntoView()
}

function runRemoval(state: Parameters<Command>[0], node: ProseNode, dispatch?: (tr: Transaction) => void): true {
  const tr = removalTransaction(state, node)
  dispatch?.(tr)
  return true
}

function isComposing(view: Parameters<Command>[2]): boolean {
  return view?.composing === true
}

export const deleteFrontmatterBackward: Command = (state, dispatch, view) => {
  if (isComposing(view)) return false

  const { selection } = state
  if (selection instanceof NodeSelection && isFrontmatter(selection.node)) {
    return runRemoval(state, selection.node, dispatch)
  }

  if (!selection.empty) return false
  const { $from } = selection
  if (!isFrontmatter($from.parent)) return false
  if ($from.before() !== 0) return false
  if ($from.parentOffset !== 0) return false

  if ($from.parent.content.size === 0) {
    return runRemoval(state, $from.parent, dispatch)
  }

  // 非空时先选中整块，让用户明确看到即将删除的内容。
  dispatch?.(state.tr.setSelection(NodeSelection.create(state.doc, 0)))
  return true
}

export const deleteFrontmatterForward: Command = (state, dispatch, view) => {
  if (isComposing(view)) return false

  const { selection } = state
  if (selection instanceof NodeSelection && isFrontmatter(selection.node)) {
    return runRemoval(state, selection.node, dispatch)
  }

  if (!selection.empty) return false
  const { $from } = selection
  if (!isFrontmatter($from.parent)) return false
  if ($from.before() !== 0) return false
  if ($from.parentOffset !== $from.parent.content.size) return false

  if ($from.parent.content.size === 0) {
    return runRemoval(state, $from.parent, dispatch)
  }

  dispatch?.(state.tr.setSelection(NodeSelection.create(state.doc, 0)))
  return true
}
