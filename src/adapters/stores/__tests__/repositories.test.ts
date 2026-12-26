import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useLayoutRepository } from '../layout'
import { useLayoutStore } from '@/stores/layout'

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
