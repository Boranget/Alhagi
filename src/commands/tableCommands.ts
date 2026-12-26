/**
 * 表格操作命令
 */
import { findTableNode, findCurrentCell } from '@/utils/tableHelpers'
import { Selection, TextSelection, type Transaction } from '@milkdown/kit/prose/state'
import { TableMap } from '@milkdown/kit/prose/tables'
import type { EditorState } from '@milkdown/kit/prose/state'
import type { EditorView } from '@milkdown/kit/prose/view'
import type { Node } from '@milkdown/kit/prose/model'

/**
 * 结构变更后把光标放进目标单元格。
 *
 * 只 insert 新行/列而不设置选区的话，Crepe 的表格块重渲染会丢掉 DOM
 * 选区：从命令面板/菜单执行后，用户接着打字要么落进错误的单元格，
 * 要么落到表格外（"加了行却打不了字"）。
 */
function selectionForCell(doc: Node, tablePos: number, row: number, col: number): Selection | null {
  const table = doc.nodeAt(tablePos)
  if (!table) return null

  const map = TableMap.get(table)
  const rowIndex = Math.max(0, Math.min(row, map.height - 1))
  const colIndex = Math.max(0, Math.min(col, map.width - 1))
  const cellPos = tablePos + 1 + map.map[rowIndex * map.width + colIndex]
  const $pos = doc.resolve(Math.min(cellPos + 1, doc.content.size))

  return TextSelection.near($pos, 1)
}

function selectTableCell(tr: Transaction, tablePos: number, row: number, col: number): void {
  const selection = selectionForCell(tr.doc, tablePos, row, col)
  if (selection) tr.setSelection(selection)
}

/**
 * Crepe 的表格块在结构变化后会重渲染整张表，DOM 选区随之漂移
 * （实测：加一行后光标跑到右边一格，加一列后跑到别的行）。dispatch 里
 * 设置的选区会被覆盖，所以重渲染之后再补一次。
 */
export function focusCellAfterRender(view: EditorView, tablePos: number, row: number, col: number): void {
  const apply = () => {
    const selection = selectionForCell(view.state.doc, tablePos, row, col)
    if (!selection) return
    if (view.state.selection.eq(selection)) {
      view.focus()
      return
    }
    view.dispatch(view.state.tr.setSelection(selection).scrollIntoView())
    view.focus()
  }
  apply()
  setTimeout(apply, 0)
  setTimeout(apply, 40)
}

/**
 * 删除行列后不能同步补选区：Crepe 的表格块用 Vue 重渲染 tbody，
 * 同一 tick 里再 dispatch 选区会把尚未同步的（空）单元格当成用户输入，
 * 把相邻单元格的文本一起抹掉。等渲染稳定后再补。
 */
export function focusCellAfterDelete(view: EditorView, tablePos: number, row: number, col: number): void {
  const apply = () => {
    const selection = selectionForCell(view.state.doc, tablePos, row, col)
    if (!selection) return
    if (!view.state.selection.eq(selection)) {
      view.dispatch(view.state.tr.setSelection(selection).scrollIntoView())
    }
    view.focus()
  }
  setTimeout(apply, 50)
}

/**
 * 插入表格行（在上方）
 */
export function insertTableRowAbove(state: EditorState, view: EditorView): boolean {
  const cellInfo = findCurrentCell(state)
  if (!cellInfo) return false

  const tableInfo = findTableNode(state)
  if (!tableInfo) return false

  const { node: tableNode, pos: tablePos } = tableInfo
  const { row } = cellInfo

  const firstRow = tableNode.child(0)
  const colCount = firstRow.childCount

  const newCells: Node[] = []
  for (let i = 0; i < colCount; i++) {
    const cellType = row === 0 ? state.schema.nodes.table_header : state.schema.nodes.table_cell
    newCells.push(cellType.create(null, state.schema.nodes.paragraph.create()))
  }
  const newRow = state.schema.nodes.table_row.create(null, newCells)

  let insertPos = tablePos + 1
  for (let i = 0; i < row; i++) {
    insertPos += tableNode.child(i).nodeSize
  }

  const tr = state.tr.insert(insertPos, newRow)
  selectTableCell(tr, tablePos, cellInfo.row, cellInfo.col)
  view.dispatch(tr)
  focusCellAfterRender(view, tablePos, cellInfo.row, cellInfo.col)
  return true
}

/**
 * 插入表格行（在下方）
 */
export function insertTableRowBelow(state: EditorState, view: EditorView): boolean {
  const cellInfo = findCurrentCell(state)
  if (!cellInfo) return false

  const tableInfo = findTableNode(state)
  if (!tableInfo) return false

  const { node: tableNode, pos: tablePos } = tableInfo
  const { row } = cellInfo

  const newCells: Node[] = []
  for (let i = 0; i < tableNode.child(0).childCount; i++) {
    newCells.push(state.schema.nodes.table_cell.create(null, state.schema.nodes.paragraph.create()))
  }
  const newRow = state.schema.nodes.table_row.create(null, newCells)

  let insertPos = tablePos + 1
  for (let i = 0; i <= row; i++) {
    insertPos += tableNode.child(i).nodeSize
  }

  const tr = state.tr.insert(insertPos, newRow)
  selectTableCell(tr, tablePos, cellInfo.row + 1, cellInfo.col)
  view.dispatch(tr)
  focusCellAfterRender(view, tablePos, cellInfo.row + 1, cellInfo.col)
  return true
}

/**
 * 插入表格列（在左侧）
 */
export function insertTableColumnLeft(state: EditorState, view: EditorView): boolean {
  const cellInfo = findCurrentCell(state)
  if (!cellInfo) return false

  const tableInfo = findTableNode(state)
  if (!tableInfo) return false

  const { node: tableNode, pos: tablePos } = tableInfo
  const { col } = cellInfo

  const newRows: Node[] = []
  for (let rowIdx = 0; rowIdx < tableNode.childCount; rowIdx++) {
    const rowNode = tableNode.child(rowIdx)
    const newCells: Node[] = []

    for (let cellIdx = 0; cellIdx < rowNode.childCount; cellIdx++) {
      if (cellIdx === col) {
        const cellType = rowIdx === 0 ? state.schema.nodes.table_header : state.schema.nodes.table_cell
        newCells.push(cellType.create(null, state.schema.nodes.paragraph.create()))
      }
      newCells.push(rowNode.child(cellIdx))
    }

    newRows.push(rowNode.type.create(rowNode.attrs, newCells))
  }

  const newTable = tableNode.type.create(tableNode.attrs, newRows)
  const tr = state.tr.replaceWith(tablePos, tablePos + tableNode.nodeSize, newTable)
  selectTableCell(tr, tablePos, cellInfo.row, cellInfo.col)

  view.dispatch(tr)
  focusCellAfterRender(view, tablePos, cellInfo.row, cellInfo.col)
  return true
}

/**
 * 插入表格列（在右侧）
 */
export function insertTableColumnRight(state: EditorState, view: EditorView): boolean {
  const cellInfo = findCurrentCell(state)
  if (!cellInfo) return false

  const tableInfo = findTableNode(state)
  if (!tableInfo) return false

  const { node: tableNode, pos: tablePos } = tableInfo
  const { col } = cellInfo

  const newRows: Node[] = []
  for (let rowIdx = 0; rowIdx < tableNode.childCount; rowIdx++) {
    const rowNode = tableNode.child(rowIdx)
    const newCells: Node[] = []

    for (let cellIdx = 0; cellIdx < rowNode.childCount; cellIdx++) {
      newCells.push(rowNode.child(cellIdx))
      if (cellIdx === col) {
        const cellType = rowIdx === 0 ? state.schema.nodes.table_header : state.schema.nodes.table_cell
        newCells.push(cellType.create(null, state.schema.nodes.paragraph.create()))
      }
    }

    newRows.push(rowNode.type.create(rowNode.attrs, newCells))
  }

  const newTable = tableNode.type.create(tableNode.attrs, newRows)
  const tr = state.tr.replaceWith(tablePos, tablePos + tableNode.nodeSize, newTable)
  selectTableCell(tr, tablePos, cellInfo.row, cellInfo.col + 1)

  view.dispatch(tr)
  focusCellAfterRender(view, tablePos, cellInfo.row, cellInfo.col + 1)
  return true
}
