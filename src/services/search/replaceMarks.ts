import type { Mark, Node } from '@milkdown/kit/prose/model'

/**
 * 命中区间首尾字符共同拥有的 mark。
 *
 * 替换规则：只保留整个命中区间都覆盖的格式。纯加粗命中 → 新文字保持加粗；
 * 跨“普通 + 加粗”的命中 → 没有共同格式，按纯文本写入，避免猜错样式。
 */
export function commonMarksAt(doc: Node, from: number, to: number): readonly Mark[] {
  if (from >= to || from < 0 || to > doc.content.size) return []

  try {
    let common: readonly Mark[] | null = null
    doc.nodesBetween(from, to, (node, pos) => {
      if (!node.isText) return
      const overlapStart = Math.max(from, pos)
      const overlapEnd = Math.min(to, pos + node.nodeSize)
      if (overlapStart >= overlapEnd) return
      common = common === null
        ? node.marks
        : common.filter(mark => node.marks.some(other => other.eq(mark)))
    })
    return common ?? []
  } catch {
    return []
  }
}
