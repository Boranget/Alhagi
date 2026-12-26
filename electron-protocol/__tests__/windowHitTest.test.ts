import { describe, it, expect } from 'vitest'
import { pickWindowDropTarget, type HitTestWindow } from '../windowHitTest'

const win = (id: number, x: number, y: number, w = 600, h = 500, extra: Partial<HitTestWindow> = {}): HitTestWindow => ({
  id,
  bounds: { x, y, width: w, height: h },
  visible: true,
  minimized: false,
  ...extra,
})

describe('pickWindowDropTarget', () => {
  it('落在其他文档窗口内 → 可合并目标', () => {
    const target = pickWindowDropTarget({ x: 700, y: 100 }, 1, [win(1, 0, 0), win(2, 600, 0)], new Set([1, 2]))
    expect(target).toEqual({ id: 2, isSelf: false, mergeable: true })
  })

  it('落在本窗口内 → isSelf', () => {
    const target = pickWindowDropTarget({ x: 100, y: 100 }, 1, [win(1, 0, 0), win(2, 600, 0)], new Set([1, 2]))
    expect(target).toEqual({ id: 1, isSelf: true, mergeable: false })
  })

  it('边界重叠时优先其他文档窗口', () => {
    const target = pickWindowDropTarget({ x: 600, y: 100 }, 1, [win(1, 0, 0), win(2, 600, 0)], new Set([1, 2]))
    expect(target).toEqual({ id: 2, isSelf: false, mergeable: true })
  })

  it('落在设置窗等未跟踪窗口 → 不可合并，调用方不应新建窗口', () => {
    const target = pickWindowDropTarget({ x: 700, y: 100 }, 1, [win(1, 0, 0), win(9, 600, 0)], new Set([1]))
    expect(target).toEqual({ id: 9, isSelf: false, mergeable: false })
  })

  it('设置窗与文档窗口重叠时优先阻断，避免合并到背后窗口', () => {
    const target = pickWindowDropTarget(
      { x: 700, y: 100 },
      1,
      [win(1, 0, 0), win(2, 600, 0), win(9, 650, 50, 300, 200)],
      new Set([1, 2])
    )
    expect(target).toEqual({ id: 9, isSelf: false, mergeable: false })
  })

  it('落在桌面 → null', () => {
    expect(pickWindowDropTarget({ x: 1500, y: 900 }, 1, [win(1, 0, 0), win(2, 600, 0)], new Set([1, 2]))).toBeNull()
  })

  it('忽略最小化/不可见窗口', () => {
    const hidden = win(2, 600, 0, 600, 500, { visible: false })
    const minimized = win(3, 0, 0, 600, 500, { minimized: true })
    expect(pickWindowDropTarget({ x: 700, y: 100 }, 1, [win(1, 0, 0), hidden, minimized], new Set([1, 2, 3]))).toBeNull()
  })
})
