/**
 * Frontmatter 结构约束插件
 *
 * 每次 doc 变化后扫一次顶层节点，保证：
 *   1. 文档中只允许 0 或 1 个 frontmatter；
 *   2. 唯一的 frontmatter 必须位于 doc 首位（offset === 0）。
 *
 * 拖拽 / 粘贴 / 撤销重做可能产生非法状态；这里删除多余或错位的节点。
 * 不“挪到首位”——那会覆盖预期之外的内容；删除是最安全的修复。
 */

import { $prose } from '@milkdown/kit/utils'
import { Plugin, PluginKey } from '@milkdown/kit/prose/state'
import type { Node } from '@milkdown/kit/prose/model'

const frontmatterPositionKey = new PluginKey('frontmatter-position-guard')

export const frontmatterPositionPlugin = $prose(
  () =>
    new Plugin({
      key: frontmatterPositionKey,
      appendTransaction: (_trs, _oldState, newState) => {
        const frontmatterType = newState.schema.nodes.frontmatter
        if (!frontmatterType) return null

        const offenders: { pos: number; node: Node }[] = []
        let seenFirst = false
        newState.doc.forEach((node, offset) => {
          if (node.type !== frontmatterType) return
          if (!seenFirst && offset === 0) {
            seenFirst = true
            return
          }
          offenders.push({ pos: offset, node })
        })

        if (offenders.length === 0) return null

        // 从后往前删，避免 pos 偏移失效。
        const tr = newState.tr
        for (let i = offenders.length - 1; i >= 0; i--) {
          const { pos, node } = offenders[i]
          tr.delete(pos, pos + node.nodeSize)
        }
        return tr
      },
    })
)
