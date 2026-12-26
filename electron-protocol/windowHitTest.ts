// ============================================================
// Window drop-target hit testing (main/renderer shared, pure)
// ============================================================
//
// 跨窗口拖 tab 的最终落点由主进程计算：真实鼠标坐标 + 窗口几何。
// 这里只保留纯函数，便于单测覆盖边界重叠、设置窗、桌面等分支；
// Electron 的 BrowserWindow → HitTestWindow 映射留在 WindowIpcHandlers。

export interface HitTestWindow {
  id: number
  bounds: { x: number; y: number; width: number; height: number }
  visible: boolean
  minimized: boolean
}

export interface WindowDropTarget {
  id: number
  isSelf: boolean
  /** 只有真实的文档窗口可接收 tab；设置窗等返回 false。 */
  mergeable: boolean
}

export function containsPoint(
  bounds: HitTestWindow['bounds'],
  point: { x: number; y: number }
): boolean {
  return point.x >= bounds.x
    && point.x <= bounds.x + bounds.width
    && point.y >= bounds.y
    && point.y <= bounds.y + bounds.height
}

/**
 * 选择鼠标下的窗口：
 *   1. 不可接收 tab 的窗口（设置窗等）优先阻断：它们可能叠在文档窗口上方，
 *      无法可靠判断 z-order 时，宁可不合并，也不能把 tab 送进背后的窗口。
 *   2. 其他可接收 tab 的文档窗口（边界重叠也能合并）
 *   3. 本窗口
 *   4. 都不在 → null（桌面，调用方据此创建新窗口）
 */
export function pickWindowDropTarget(
  point: { x: number; y: number },
  senderId: number,
  windows: HitTestWindow[],
  trackedIds: ReadonlySet<number>
): WindowDropTarget | null {
  const atPoint = windows.filter(w => w.visible && !w.minimized && containsPoint(w.bounds, point))

  // 设置窗等不可接收 tab 的窗口可能压住文档窗口；没有可靠的 z-order 时优先阻断。
  const untracked = atPoint.find(w => w.id !== senderId && !trackedIds.has(w.id))
  if (untracked) return { id: untracked.id, isSelf: false, mergeable: false }

  const otherMergeable = atPoint.find(w => w.id !== senderId && trackedIds.has(w.id))
  if (otherMergeable) return { id: otherMergeable.id, isSelf: false, mergeable: true }

  const self = atPoint.find(w => w.id === senderId)
  if (self) return { id: self.id, isSelf: true, mergeable: false }

  return null
}
