import { describe, it, expect } from 'vitest'
import { computeSyncedScrollTop } from '../splitScrollSync'

describe('computeSyncedScrollTop', () => {
  it('按比例映射滚动位置', () => {
    expect(computeSyncedScrollTop(500, 1000, 2000)).toBe(1000)
    expect(computeSyncedScrollTop(250, 1000, 2000)).toBe(500)
  })

  it('任一侧不可滚动时返回 null', () => {
    expect(computeSyncedScrollTop(100, 0, 2000)).toBeNull()
    expect(computeSyncedScrollTop(100, 1000, 0)).toBeNull()
  })

  it('越界比例夹紧到 0..1', () => {
    expect(computeSyncedScrollTop(-50, 1000, 2000)).toBe(0)
    expect(computeSyncedScrollTop(5000, 1000, 2000)).toBe(2000)
  })
})
