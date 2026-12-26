// ============================================================
// MilkdownCommands — Milkdown 命令薄壳（基础设施层）
// ============================================================
//
// 把 Milkdown 标准的 `crepe.editor.action(callCommand(commandKey, payload))`
// 模板抽象到一个 `runCommand` 私有方法，避免 28 个 try-catch 复制粘贴。
// 经 MilkdownAdapter.getCommands() 实现 IEditorCommandSource 端口，
// Crepe 实例不出适配器边界。
//
// 设计：
//   - 无参 milkdown 内置命令 → 一行调 `runCommand(commandKey)`
//   - 带参命令（heading level）→ 一行调 `runCommand(commandKey, payload)`
//   - 非 milkdown 命令（如 insertImage 直接 insert 字符串、表格 ctx 操作）
//     → 单独写实现，复用 `runAction` 处理 ctx 与错误
//   - 所有 catch 不再 silent：console.warn 含命令信息，方便定位

import { Crepe } from '@milkdown/crepe'
import { insert, callCommand } from '@milkdown/kit/utils'
import { undoCommand, redoCommand } from '@milkdown/plugin-history'
import {
  toggleEmphasisCommand,
  toggleStrongCommand,
  toggleInlineCodeCommand,
  toggleLinkCommand,
  wrapInBulletListCommand,
  wrapInOrderedListCommand,
  wrapInBlockquoteCommand,
  wrapInHeadingCommand,
  createCodeBlockCommand,
} from '@milkdown/preset-commonmark'
import {
  insertTableCommand,
  toggleStrikethroughCommand,
  selectColCommand,
  selectRowCommand,
  deleteSelectedCellsCommand,
} from '@milkdown/preset-gfm'
import { toggleTaskListCommand } from '@/commands/taskListCommands'
import { toggleHighlightCommand } from '@/plugins/inlineMarksPlugin'
import {
  insertTableRowAbove,
  insertTableRowBelow,
  insertTableColumnLeft,
  insertTableColumnRight,
  focusCellAfterDelete,
} from '@/commands/tableCommands'
import { findCurrentCell, findTableNode } from '@/utils/tableHelpers'
import { Selection } from '@milkdown/kit/prose/state'
import { editorStateCtx, editorViewCtx } from '@milkdown/kit/core'
import type { CmdKey } from '@milkdown/core'
import type { EditorView as ProseMirrorEditorView } from '@milkdown/kit/prose/view'
import type { Ctx } from '@milkdown/ctx'
import type { IEditorCommands } from '@core/domain/ports/IEditorCommands'

export class MilkdownCommands implements IEditorCommands {
  private getCrepeFn: () => Crepe | null

  constructor(getCrepe: () => Crepe | null) {
    this.getCrepeFn = getCrepe
  }

  private get crepe(): Crepe | null {
    return this.getCrepeFn()
  }

  /**
   * 执行 Milkdown 命令：包装 `editor.action(callCommand(key, payload))`，
   * 统一处理"未 ready 跳过"和"throw 时打 warn"。
   */
  private runCommand<T>(commandKey: CmdKey<T>, payload?: T): void {
    const crepe = this.crepe
    if (!crepe) return
    try {
      crepe.editor.action(callCommand(commandKey, payload))
    } catch (e) {
      console.warn(`[editor] command ${String(commandKey)} failed:`, e)
    }
  }

  /**
   * 执行需要直接拿 ctx 的自定义动作（如表格命令需要 state/view）。
   * 与 runCommand 一样统一错误处理。
   */
  private runAction(label: string, fn: (ctx: Ctx) => void): void {
    if (!this.crepe) return
    try {
      this.crepe.editor.action(fn)
    } catch (e) {
      console.warn(`[editor] action ${label} failed:`, e)
    }
  }

  // ---------- 历史 ----------
  undo(): void { this.runCommand(undoCommand.key) }
  redo(): void { this.runCommand(redoCommand.key) }

  // ---------- 行内格式 ----------
  toggleBold(): void          { this.runCommand(toggleStrongCommand.key) }
  toggleItalic(): void        { this.runCommand(toggleEmphasisCommand.key) }
  toggleStrikethrough(): void { this.runCommand(toggleStrikethroughCommand.key) }
  toggleInlineCode(): void    { this.runCommand(toggleInlineCodeCommand.key) }
  toggleLink(): void          { this.runCommand(toggleLinkCommand.key) }

  insertLink(url: string): void {
    this.runAction('insertLink', (ctx) => {
      const view = ctx.get(editorViewCtx)
      const { state } = view
      const { from, to, empty } = state.selection
      const linkType = state.schema.marks.link
      if (!linkType) {
        callCommand(toggleLinkCommand.key, { href: url })(ctx)
        return
      }

      const mark = linkType.create({ href: url })
      if (empty) {
        // 无选区：插入 URL 作为链接文字，否则 mark 只落在零宽位置上，
        // 视觉上完全没反应。
        const tr = state.tr.insertText(url, from, to)
        tr.addMark(from, from + url.length, mark)
        view.dispatch(tr.scrollIntoView())
      } else {
        view.dispatch(state.tr.addMark(from, to, mark).scrollIntoView())
      }
    })
  }
  toggleHighlight(): void     { this.runCommand(toggleHighlightCommand.key) }

  // ---------- 段落/标题 ----------
  toggleHeading(level: number): void { this.runCommand(wrapInHeadingCommand.key, level) }
  toggleParagraph(): void            { this.runCommand(wrapInHeadingCommand.key, 0) }
  toggleBulletList(): void           { this.runCommand(wrapInBulletListCommand.key) }
  toggleOrderedList(): void          { this.runCommand(wrapInOrderedListCommand.key) }
  toggleTaskList(): void             { this.runCommand(toggleTaskListCommand.key) }
  toggleBlockQuote(): void           { this.runCommand(wrapInBlockquoteCommand.key) }
  toggleCodeBlock(): void            { this.runCommand(createCodeBlockCommand.key) }
  toggleCodeFence(): void            { this.runCommand(createCodeBlockCommand.key) }
  insertCodeBlock(): void            { this.runCommand(createCodeBlockCommand.key) }

  // ---------- 块级插入 ----------
  // Crepe 的数学支持是「latex 代码块 + KaTeX 预览」，不是 $$ 语法；
  // 插 $$ 只会得到两个空段落。这里插入 latex 围栏代码块。
  insertMathBlock(): void       { this.runAction('insertMathBlock', (ctx) => insert('\n$$\n\n$$\n', false)(ctx)) }
  insertHorizontalRule(): void  { this.runAction('insertHorizontalRule', (ctx) => insert('\n---\n', true)(ctx)) }

  // ---------- 表格 ----------
  insertTable(): void {
    this.runAction('insertTable', (ctx) => {
      const view = ctx.get(editorViewCtx)
      const insertAt = view.state.selection.from
      callCommand(insertTableCommand.key)(ctx)

      // Milkdown 默认把光标放到表格之后，插入后继续打字会落到表格外面的
      // 段落里（「表格是空的，字全跑到上面去了」）。这里把光标送进第一个
      // 单元格。Crepe 的表格块随后会重渲染一次，ProseMirror 从 DOM 读回的
      // 选区会被挪到第二个单元格（首个空段落节点被重建），所以立刻设置一次
      // 不够，还要在下一个任务里补正一次。
      const focusFirstCell = () => {
        const tablePos = this.findTablePos(view, insertAt)
        if (tablePos === null) return
        const { state } = view
        const table = state.doc.nodeAt(tablePos)
        if (!table) return
        let firstText = -1
        state.doc.nodesBetween(tablePos + 1, tablePos + table.nodeSize, (node, pos) => {
          if (firstText < 0 && node.isTextblock) {
            firstText = pos + 1
            return false
          }
          return true
        })
        if (firstText < 0) return
        const next = Selection.near(state.doc.resolve(firstText), 1)
        if (next && next.from !== state.selection.from) {
          view.dispatch(state.tr.setSelection(next).scrollIntoView())
        }
      }
      focusFirstCell()
      setTimeout(focusFirstCell, 0)
    })
  }

  /** 插入点之后最近的 table 节点位置（插入表格时用来定位新表格）。 */
  private findTablePos(view: ProseMirrorEditorView, after: number): number | null {
    const { doc } = view.state
    let tablePos: number | null = null
    doc.nodesBetween(Math.min(after, doc.content.size), doc.content.size, (node, pos) => {
      if (node.type.name === 'table') {
        tablePos = pos
        return false
      }
      return true
    })
    return tablePos
  }
  insertTableRowAbove(): void     { this.runAction('insertTableRowAbove', (ctx) => insertTableRowAbove(ctx.get(editorStateCtx), ctx.get(editorViewCtx))) }
  insertTableRowBelow(): void     { this.runAction('insertTableRowBelow', (ctx) => insertTableRowBelow(ctx.get(editorStateCtx), ctx.get(editorViewCtx))) }
  deleteTableRow(): void {
    this.runAction('deleteTableRow', (ctx) => {
      const view = ctx.get(editorViewCtx)
      const cell = findCurrentCell(view.state)
      const table = findTableNode(view.state)
      if (cell && table) {
        callCommand(selectRowCommand.key, { pos: table.pos + 1, index: cell.row })(ctx)
        callCommand(deleteSelectedCellsCommand.key)(ctx)
        focusCellAfterDelete(view, table.pos, cell.row, cell.col)
        return
      }
      view.focus()
    })
  }
  insertTableColumnLeft(): void   { this.runAction('insertTableColumnLeft', (ctx) => insertTableColumnLeft(ctx.get(editorStateCtx), ctx.get(editorViewCtx))) }
  insertTableColumnRight(): void  { this.runAction('insertTableColumnRight', (ctx) => insertTableColumnRight(ctx.get(editorStateCtx), ctx.get(editorViewCtx))) }
  deleteTableColumn(): void {
    this.runAction('deleteTableColumn', (ctx) => {
      const view = ctx.get(editorViewCtx)
      const cell = findCurrentCell(view.state)
      const table = findTableNode(view.state)
      if (cell && table) {
        callCommand(selectColCommand.key, { pos: table.pos + 1, index: cell.col })(ctx)
        callCommand(deleteSelectedCellsCommand.key)(ctx)
        focusCellAfterDelete(view, table.pos, cell.row, cell.col)
        return
      }
      view.focus()
    })
  }

  // ---------- 图片（自定义 markdown 插入，非 milkdown 命令） ----------
  insertImage(imageUrl: string, altText: string): void {
    this.runAction('insertImage', (ctx) => {
      const imageMarkdown = `![${altText || 'image'}](${imageUrl})`
      insert(imageMarkdown, true)(ctx)
    })
  }
}
