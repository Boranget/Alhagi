import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { eventBus } from '@/events/eventBus'
import { usePreferencesStore } from '../preferences'
import { useErrorStore } from '../error'

type ElectronApiStub = Record<string, unknown>

function setElectronAPI(api: ElectronApiStub): void {
  const win = window as unknown as { electronAPI?: ElectronApiStub }
  win.electronAPI = api
}

function clearElectronAPI(): void {
  delete (window as unknown as { electronAPI?: ElectronApiStub }).electronAPI
}

const THEME_COLORS = {
  '--bg-primary': '#003',
  '--bg-secondary': '#004',
  '--text-primary': '#fff',
  '--text-secondary': '#ccc',
  '--border-color': '#555',
  '--primary-color': '#08f',
  '--sidebar-bg': '#111',
  '--sidebar-hover-bg': '#222',
  '--input-bg': '#333',
}

describe('preferences store — 写入与复合操作', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    eventBus.clear()
    clearElectronAPI()
    localStorage.clear()
    vi.clearAllMocks()
  })

  afterEach(() => {
    eventBus.clear()
    clearElectronAPI()
    localStorage.clear()
  })

  describe('setOne（无 IPC 环境）', () => {
    it('应直接更新状态并写入 localStorage', () => {
      const store = usePreferencesStore()

      store.setOne('fontSize', 18)

      expect(store.fontSize).toBe(18)
      const saved = JSON.parse(localStorage.getItem('alhagi-preferences') ?? '{}')
      expect(saved.fontSize).toBe(18)
    })

    it('对象值应被深拷贝后写入，避免外部引用污染', () => {
      const store = usePreferencesStore()
      const themes = [{ id: 'a', name: 'A', path: '', colors: THEME_COLORS }]

      store.setOne('customThemes', themes)
      themes[0]!.name = '被篡改'

      expect(store.customThemes[0]?.name).toBe('A')
    })

    it('localStorage 写入失败时不应抛错', () => {
      const store = usePreferencesStore()
      const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('QuotaExceeded')
      })

      expect(() => store.setOne('fontSize', 20)).not.toThrow()
      spy.mockRestore()
    })
  })

  describe('setOne（有 IPC 环境）', () => {
    it('应调用主进程 preferencesSetOne', () => {
      const preferencesSetOne = vi.fn().mockResolvedValue(undefined)
      setElectronAPI({ preferencesSetOne, setZoom: vi.fn(), setTheme: vi.fn() })
      const store = usePreferencesStore()

      store.setOne('autoSave', false)

      expect(preferencesSetOne).toHaveBeenCalledWith('autoSave', false)
    })

    it('IPC 失败应记录到 error store', async () => {
      const preferencesSetOne = vi.fn().mockRejectedValue(new Error('IPC 挂了'))
      setElectronAPI({ preferencesSetOne, setZoom: vi.fn(), setTheme: vi.fn() })
      const store = usePreferencesStore()
      const errorStore = useErrorStore()

      store.setOne('autoSave', false)
      await Promise.resolve()
      await Promise.resolve()

      expect(errorStore.getErrors().some(e => e.message.includes('IPC 挂了'))).toBe(true)
    })
  })

  describe('setMany', () => {
    it('应批量应用所有非 undefined 项', () => {
      const store = usePreferencesStore()

      store.setMany({ fontSize: 22, lineHeight: 2.0, zoom: 120 })

      expect(store.fontSize).toBe(22)
      expect(store.lineHeight).toBe(2.0)
      expect(store.zoom).toBe(120)
    })

    it('应忽略 undefined 值', () => {
      const store = usePreferencesStore()
      const before = store.fontSize

      store.setMany({ fontSize: undefined })

      expect(store.fontSize).toBe(before)
    })
  })

  describe('resetToDefaults', () => {
    it('应恢复全部默认值', () => {
      const store = usePreferencesStore()
      store.setMany({ fontSize: 30, zoom: 150, autoSave: false, wordWrap: false })

      store.resetToDefaults()

      expect(store.fontSize).not.toBe(30)
      expect(store.zoom).toBe(100)
      expect(store.autoSave).toBe(true)
      expect(store.wordWrap).toBe(true)
    })
  })

  describe('缩放', () => {
    it('zoomIn 每次 +10', () => {
      const store = usePreferencesStore()
      store.zoomIn()
      expect(store.zoom).toBe(110)
    })

    it('zoomIn 上限 200', () => {
      const store = usePreferencesStore()
      store.setOne('zoom', 195)
      store.zoomIn()
      expect(store.zoom).toBe(200)
    })

    it('zoomOut 下限 50', () => {
      const store = usePreferencesStore()
      store.setOne('zoom', 55)
      store.zoomOut()
      expect(store.zoom).toBe(50)
    })

    it('resetZoom 回到 100', () => {
      const store = usePreferencesStore()
      store.setOne('zoom', 130)
      store.resetZoom()
      expect(store.zoom).toBe(100)
    })
  })

  describe('字数显示切换', () => {
    it('应在 raw 与 rendered 之间切换', () => {
      const store = usePreferencesStore()
      const initial = store.wordCountDisplayType

      store.toggleWordCountDisplayType()
      expect(store.wordCountDisplayType).not.toBe(initial)

      store.toggleWordCountDisplayType()
      expect(store.wordCountDisplayType).toBe(initial)
    })
  })

  describe('主题', () => {
    it('toggleLightDark 应在明暗之间切换', () => {
      const store = usePreferencesStore()
      store.setOne('theme', 'light')

      store.toggleLightDark()

      expect(store.theme).toBe('dark')
    })

    it('applyCustomTheme 应把变量写到根元素并切换主题标识', () => {
      const store = usePreferencesStore()
      store.setOne('customThemes', [
        { id: 'ocean', name: 'Ocean', path: '/t/ocean.json', colors: THEME_COLORS },
      ])

      store.applyCustomTheme('ocean')

      expect(document.documentElement.style.getPropertyValue('--bg-primary')).toBe('#003')
      expect(store.theme).toBe('custom-ocean')
    })

    it('applyCustomTheme 对不存在的主题应静默忽略', () => {
      const store = usePreferencesStore()
      const before = store.theme

      expect(() => store.applyCustomTheme('不存在')).not.toThrow()
      expect(store.theme).toBe(before)
    })

    it('resetToBuiltInTheme 应恢复默认主题', () => {
      const store = usePreferencesStore()
      store.setOne('theme', 'dark')

      store.resetToBuiltInTheme()

      expect(store.theme).not.toBe('dark')
    })
  })

  describe('会话', () => {
    it('saveSession / getLastSession 应往返一致', () => {
      const store = usePreferencesStore()
      const session = { tabs: [], activeTabId: 'x' } as unknown as Parameters<typeof store.saveSession>[0]

      store.saveSession(session)

      expect(store.getLastSession()).toEqual(session)
    })

    it('clearSession 应清空会话', () => {
      const store = usePreferencesStore()
      store.saveSession({ tabs: [] } as unknown as Parameters<typeof store.saveSession>[0])

      store.clearSession()

      expect(store.getLastSession()).toBeUndefined()
    })
  })

  describe('loadPreferences', () => {
    it('无 IPC 时应从 localStorage 恢复', async () => {
      localStorage.setItem('alhagi-preferences', JSON.stringify({ fontSize: 26, zoom: 130 }))
      const store = usePreferencesStore()

      await store.loadPreferences()

      expect(store.fontSize).toBe(26)
      expect(store.zoom).toBe(130)
    })

    it('localStorage 内容损坏时应回退默认值而不抛错', async () => {
      localStorage.setItem('alhagi-preferences', '{ 不是合法 JSON')
      const store = usePreferencesStore()
      const before = store.fontSize

      await expect(store.loadPreferences()).resolves.not.toThrow()
      expect(store.fontSize).toBe(before)
    })

    it('有 IPC 时应优先采用主进程数据', async () => {
      const preferencesGetAll = vi.fn().mockResolvedValue({
        success: true,
        data: { fontSize: 30, theme: 'dark' },
      })
      setElectronAPI({
        preferencesGetAll,
        preferencesSetAll: vi.fn().mockResolvedValue(undefined),
        onPreferencesChanged: vi.fn(),
        setZoom: vi.fn(),
        setTheme: vi.fn(),
      })
      const store = usePreferencesStore()

      await store.loadPreferences()

      expect(preferencesGetAll).toHaveBeenCalled()
      expect(store.fontSize).toBe(30)
      expect(store.theme).toBe('dark')
    })

    it('主进程返回失败时应回退 localStorage', async () => {
      localStorage.setItem('alhagi-preferences', JSON.stringify({ fontSize: 33 }))
      setElectronAPI({
        preferencesGetAll: vi.fn().mockResolvedValue({ success: false }),
        preferencesSetAll: vi.fn().mockResolvedValue(undefined),
        onPreferencesChanged: vi.fn(),
        setZoom: vi.fn(),
        setTheme: vi.fn(),
      })
      const store = usePreferencesStore()

      await store.loadPreferences()

      expect(store.fontSize).toBe(33)
    })

    it('应订阅主进程的偏好变更广播', async () => {
      let handler: ((patch: Record<string, unknown>) => void) | undefined
      setElectronAPI({
        preferencesGetAll: vi.fn().mockResolvedValue({ success: true, data: {} }),
        preferencesSetAll: vi.fn().mockResolvedValue(undefined),
        onPreferencesChanged: vi.fn((cb: (patch: Record<string, unknown>) => void) => {
          handler = cb
        }),
        setZoom: vi.fn(),
        setTheme: vi.fn(),
      })
      const store = usePreferencesStore()

      await store.loadPreferences()
      handler?.({ fontSize: 40 })

      expect(store.fontSize).toBe(40)
    })
  })
})
