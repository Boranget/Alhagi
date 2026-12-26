import { $command } from '@milkdown/utils'
import { listItemSchema } from '@milkdown/preset-commonmark'
import { findWrapping } from '@milkdown/prose/transform'
import type { EditorState, Transaction } from '@milkdown/prose/state'

/**
 * 任务列表开关。
 *
 * 之前用 `wrapIn(bulletListType)` + 手工 setNodeMarkup 的写法，在 Crepe 的
 * GFM 扩展 schema 下会抛 "Invalid content for node type list_item"，命令
 * 静默失败。这里改为与 Crepe 斜杠菜单相同的实现：用 findWrapping 一次性
 * 包出 bullet_list > list_item（带 checked 属性）。
 */
export const toggleTaskListCommand = $command(
  'ToggleTaskList',
  (ctx) => () => {
    const listItemType = listItemSchema.type(ctx)

    const toggle = (state: EditorState, dispatch?: (tr: Transaction) => void): boolean => {
      const { $from, $to } = state.selection

      // 光标已在列表项里：普通列表 ↔ 未勾选 ↔ 已勾选 循环
      for (let depth = $from.depth; depth > 0; depth--) {
        const node = $from.node(depth)
        if (node.type.name !== listItemType.name) continue
        const pos = $from.before(depth)
        const checked = node.attrs.checked as boolean | null | undefined
        const next = checked == null ? false : checked === false ? true : null
        if (dispatch) {
          dispatch(state.tr.setNodeMarkup(pos, listItemType, { ...node.attrs, checked: next }))
        }
        return true
      }

      // 不在列表里：包一层任务项
      const blockRange = $from.blockRange($to)
      if (!blockRange) return false
      const wrapping = findWrapping(blockRange, listItemType, { checked: false })
      if (!wrapping) return false
      if (dispatch) {
        dispatch(state.tr.wrap(blockRange, wrapping))
      }
      return true
    }

    return toggle
  }
)
