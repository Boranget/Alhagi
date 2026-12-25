import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { eventBus } from '@/events/eventBus'
import { useLayoutRepository } from '../layout'
import { usePreferencesRepository } from '../preferences'
import { useLayoutStore } from '@/stores/layout'
import { usePreferencesStore } from '@/stores/preferences'

type ElectronApiStub = Record<string, unknown>

function clearElectronAPI(): void {
  delete (window as unknown as { electronAPI?: ElectronApiStub }).electronAPI
}

describe('LayoutRepository', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    clearElectronAPI()
  })

  it('应即时反映 layout store 的状态', () => {
    const repo = useLayoutRepository()
    const store = useLayoutStore()

    expect(repo.getShowSidebar()).toBe(true)

    store.setSidebar(false)

    expect(repo.getShowSidebar()).toBe(false)
  })

  it('应反映三种窗口模式状态', () => {
    const repo = useLayoutRepository()
    const store = useLayoutStore()

    store.setStickyNoteMode(true)

    expect(repo.isStickyNoteMode()).toBe(true)
    expect(repo.isImmersiveMode()).toBe(false)
  })

  it('应反映标签栏与状态栏开关', () => {
    const repo = useLayoutRepository()
    const store = useLayoutStore()

    store.setTabBar(false)
    store.setStatusBar(false)

    expect(repo.getShowTabBar()).toBe(false)
    expect(repo.getShowStatusBar()).toBe(false)
  })
})

describe('PreferencesRepository', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    eventBus.clear()
    clearElectronAPI()
    localStorage.clear()
  })

  afterEach(() => {
    eventBus.clear()
    clearElectronAPI()
    localStorage.clear()
  })

  it('get 应读到 store 当前值', () => {
    const repo = usePreferencesRepository()
    const store = usePreferencesStore()
    store.setOne('fontSize', 19)

    expect(repo.get('fontSize')).toBe(19)
  })

  it('set 应写入 store', async () => {
    const repo = usePreferencesRepository()
    const store = usePreferencesStore()

    await repo.set('fontSize', 21)

    expect(store.fontSize).toBe(21)
  })

  it('setMany 应批量写入', async () => {
    const repo = usePreferencesRepository()
    const store = usePreferencesStore()

    await repo.setMany({ fontSize: 23, lineHeight: 1.8 })

    expect(store.fontSize).toBe(23)
    expect(store.lineHeight).toBe(1.8)
  })

  it('subscribe 应在 setOne 时收到增量补丁，并支持取消订阅', async () => {
    const repo = usePreferencesRepository()
    const listener = vi.fn()

    const unsubscribe = repo.subscribe(listener)
    await repo.set('fontSize', 25)

    expect(listener).toHaveBeenCalledWith({ fontSize: 25 })

    listener.mockClear()
    unsubscribe()
    await repo.set('fontSize', 26)

    expect(listener).not.toHaveBeenCalled()
  })

  it('缩放方法应返回 Promise 并生效', async () => {
    const repo = usePreferencesRepository()
    const store = usePreferencesStore()
    store.setOne('zoom', 100)

    await repo.zoomIn()
    expect(store.zoom).toBe(110)

    await repo.zoomOut()
    expect(store.zoom).toBe(100)

    store.setOne('zoom', 140)
    await repo.resetZoom()
    expect(store.zoom).toBe(100)
  })

  it('addRecentFile / removeRecentFile 应透传', async () => {
    const repo = usePreferencesRepository()
    const store = usePreferencesStore()

    await repo.addRecentFile('C:\\a.md')
    expect(store.recentFiles.some(f => f.filePath === 'C:\\a.md')).toBe(true)

    await repo.removeRecentFile('C:\\a.md')
    expect(store.recentFiles.some(f => f.filePath === 'C:\\a.md')).toBe(false)
  })

  it('toggleWordCountDisplayType 应切换显示模式', async () => {
    const repo = usePreferencesRepository()
    const store = usePreferencesStore()
    const before = store.wordCountDisplayType

    await repo.toggleWordCountDisplayType()

    expect(store.wordCountDisplayType).not.toBe(before)
  })
})
