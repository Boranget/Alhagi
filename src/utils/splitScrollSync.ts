/**
 * 分屏滚动同步的纯计算：把一侧的滚动位置按可滚动高度比例映射到另一侧。
 * 返回 null 表示任一侧不可滚动，调用方应跳过本次同步。
 */
export function computeSyncedScrollTop(
  fromScrollTop: number,
  fromMaxScroll: number,
  toMaxScroll: number
): number | null {
  if (fromMaxScroll <= 0 || toMaxScroll <= 0) return null
  const ratio = Math.min(1, Math.max(0, fromScrollTop / fromMaxScroll))
  return ratio * toMaxScroll
}
