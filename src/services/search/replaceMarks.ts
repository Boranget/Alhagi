import type { Mark, Node } from '@milkdown/kit/prose/model'

/**
 * 命中区间第一个字符的 mark。
 *
 * 用户视角：替换后的文字跟随“从哪里开始替换”的格式。
 * - 整个命中都在加粗内 → 新文字保持加粗；
 * - 从普通文字开始、跨到加粗 → 新文字按普通；
 * - 从加粗开始、跨到普通 → 新文字保持加粗。
 * 混合格式无法完整复制，起始位置是规则最稳定、最可预期的选择。
 */
export function leadingMarksAt(doc: Node, from: number, to: number): readonly Mark[] {
  if (from >= to || from < 0 || to > doc.content.size) return []

  try {
    const firstText = doc.resolve(from).nodeAfter
    if (firstText?.isText) return firstText.marks
  } catch {
    return []
  }
  return []
}
