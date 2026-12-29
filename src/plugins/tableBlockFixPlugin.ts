/**
 * 表格 NodeView 的点击选区修复
 *
 * Crepe 的 `TableNodeView.#handleClick` 在 mousedown 时捕获 `view.state`，
 * 然后在 requestAnimationFrame / setTimeout 里用这个旧 state 构造并 dispatch
 * 事务。若中间发生过任何文档变化（例如刚编辑完列表、表格 Vue 重渲染），
 * ProseMirror 会抛出 “Applying a mismatched transaction”。
 *
 * 这里复用官方 `TableNodeView`，只覆盖 `stopEvent`：延迟回调执行时重新读取
 * `view.state`，并按当前坐标重新定位单元格，保证事务基于最新文档。
 */

import { findParent } from '@milkdown/kit/prose'
import { NodeSelection, TextSelection } from '@milkdown/kit/prose/state'
import { CellSelection } from '@milkdown/kit/prose/tables'
import type { Node } from '@milkdown/kit/prose/model'
import type { EditorView } from '@milkdown/kit/prose/view'
import { TableNodeView } from '@milkdown/kit/component/table-block'
import { tableSchema } from '@milkdown/kit/preset/gfm'
import { $view } from '@milkdown/kit/utils'

function findCell(node: Node, pos: number) {
  return findParent(
    (candidate) =>
      candidate.type.name === 'table_cell' || candidate.type.name === 'table_header',
  )(node.resolve(pos))
}

class FixedTableNodeView extends TableNodeView {
  private selectCell(event: PointerEvent): boolean {
    const view: EditorView = this.view
    if (!view.editable) return false

    const coords = { left: event.clientX, top: event.clientY }
    const pos = view.posAtCoords(coords)
    if (!pos) return false

    const cell = findCell(view.state.doc, pos.inside)
    if (!cell) return false

    if (view.state.selection instanceof TextSelection) {
      const current = findCell(view.state.doc, view.state.selection.from)
      if (current?.node === cell.node) return false
    }

    const initial = NodeSelection.create(view.state.doc, cell.from + 1)
    if (view.state.selection.eq(initial)) return false

    const applySelection = () => {
      if (view.isDestroyed) return
      const currentPos = view.posAtCoords(coords)
      if (!currentPos) return
      const currentCell = findCell(view.state.doc, currentPos.inside)
      if (!currentCell) return

      let selection: NodeSelection
      try {
        selection = NodeSelection.create(view.state.doc, currentCell.from + 1)
      } catch {
        return
      }
      if (view.state.selection.eq(selection)) return
      view.dispatch(view.state.tr.setSelection(selection).scrollIntoView())
    }

    if (view.state.selection instanceof CellSelection) setTimeout(applySelection, 20)
    else requestAnimationFrame(applySelection)
    return true
  }

  override stopEvent(e: Event): boolean {
    if (e.type === 'drop' || e.type.startsWith('drag')) return true

    if (e.type === 'mousedown' || e.type === 'pointerdown') {
      if (e.target instanceof Element && e.target.closest('button')) return true

      const target = e.target
      if (target instanceof HTMLElement && (target.closest('th') || target.closest('td'))) {
        return this.selectCell(e as PointerEvent)
      }
    }

    return false
  }
}

export const tableBlockFixPlugin = $view(
  tableSchema.node,
  (ctx) => (node, view, getPos) => new FixedTableNodeView(ctx, node, view, getPos),
)
