/**
 * Frontmatter 删除键绑定
 *
 * 只负责把 Backspace/Delete 映射到标准 ProseMirror 命令；命令本身在
 * deleteCommands.ts，可独立单测。Milkdown 的 baseKeymap 在自定义
 * prose plugin 之后注册，因此这里返回 false 时会正常落回默认行为。
 */

import { $prose } from '@milkdown/kit/utils'
import { keymap } from '@milkdown/kit/prose/keymap'

import { deleteFrontmatterBackward, deleteFrontmatterForward } from './deleteCommands'

export const frontmatterDeletePlugin = $prose(() =>
  keymap({
    Backspace: deleteFrontmatterBackward,
    Delete: deleteFrontmatterForward,
  })
)
