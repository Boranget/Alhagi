import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CreateTab } from '../CreateTab'
import type { ITabRepository } from '@core/domain/ports/repositories/ITabRepository'
import type { IEventBus } from '@core/domain/ports/gateways/IEventBus'
import type { IElectronSync } from '@core/domain/ports/gateways/IElectronSync'

describe('CreateTab', () => {
  let createTab: CreateTab
  let mockTabRepository: ITabRepository
  let mockEventBus: IEventBus
  let mockElectronSync: IElectronSync

  beforeEach(() => {
    mockTabRepository = {
      getAll: vi.fn().mockReturnValue([]),
      getById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      getActiveTab: vi.fn(),
      getActiveTabId: vi.fn().mockReturnValue(null),
      setActiveTab: vi.fn(),
      getDirtyTabs: vi.fn(),
      markDirty: vi.fn(),
      markClean: vi.fn(),
      setViewMode: vi.fn(),
      setSplitRatio: vi.fn(),
      findTabByFilePath: vi.fn(),
      getTabCount: vi.fn(),
      getTabOrder: vi.fn(),
      hasOpenFiles: vi.fn(),
      insert: vi.fn(),
    }

    mockEventBus = {
      on: vi.fn(),
      off: vi.fn(),
      emit: vi.fn(),
      once: vi.fn(),
      subscribe: vi.fn(),
      clear: vi.fn(),
      hasListeners: vi.fn(),
      getListenerCount: vi.fn(),
    }

    mockElectronSync = { syncOpenedFiles: vi.fn().mockResolvedValue(undefined) } as unknown as IElectronSync

    createTab = new CreateTab(mockTabRepository, mockEventBus, mockElectronSync)
  })

  it('should insert tab into repository and emit events', async () => {
    const result = await createTab.execute({ title: 'Test Tab' })

    expect(mockTabRepository.insert).toHaveBeenCalled()
    expect(mockTabRepository.setActiveTab).toHaveBeenCalled()
    expect(mockEventBus.emit).toHaveBeenCalledWith('app:tab:created', expect.anything())
    expect(result.title).toBe('Test Tab')
  })

  it('should emit FILE_OPENED when filePath is provided', async () => {
    await createTab.execute({ filePath: '/path/to/file.md' })

    expect(mockEventBus.emit).toHaveBeenCalledWith('app:file:opened', expect.objectContaining({ filePath: '/path/to/file.md' }))
  })

  it('should sync opened files with Electron', async () => {
    vi.mocked(mockTabRepository.getAll).mockReturnValue([])

    await createTab.execute({ title: 'Tab' })

    expect(mockElectronSync.syncOpenedFiles).toHaveBeenCalled()
  })

  // ============================================================
  // fileType 重算契约（3b）：不信任持久化的旧 fileType，
  // 一律按当前 filePath 经 registry 重算 —— 会话/跨窗口恢复同链路。
  // ============================================================
  describe('fileType 按路径重算', () => {
    it('.md → editor', async () => {
      const tab = await createTab.execute({ filePath: '/docs/readme.md' })
      expect(tab.fileType).toBe('editor')
    })

    it('.txt → text', async () => {
      const tab = await createTab.execute({ filePath: '/docs/notes.txt' })
      expect(tab.fileType).toBe('text')
    })

    it('.png → image', async () => {
      const tab = await createTab.execute({ filePath: '/img/logo.png' })
      expect(tab.fileType).toBe('image')
    })

    it('未知扩展名 → unsupported', async () => {
      const tab = await createTab.execute({ filePath: '/a/file.xyz' })
      expect(tab.fileType).toBe('unsupported')
    })

    it('无 filePath（欢迎页/新建）→ editor', async () => {
      const tab = await createTab.execute({ title: 'Untitled' })
      expect(tab.fileType).toBe('editor')
    })

    it('显式传入 fileType 时尊重调用方（覆盖通道保留，调用方须传 registry id）', async () => {
      const tab = await createTab.execute({ filePath: '/docs/x.md', fileType: 'text' })
      expect(tab.fileType).toBe('text')
    })
  })

  // ============================================================
  // 大文档保护：Crepe 无法承载数 MB 文档，必须在落库时改走 source。
  // ============================================================
  describe('大文档强制源码模式', () => {
    const largeContent = 'a'.repeat(1_000_001)

    it('大 markdown 文档忽略传入的 wysiwyg，落库为 source', async () => {
      const tab = await createTab.execute({
        filePath: '/docs/huge.md',
        content: largeContent,
        viewMode: 'wysiwyg',
      })
      expect(tab.fileType).toBe('editor')
      expect(tab.viewMode).toBe('source')
    })

    it('会话恢复传入 split 时同样纠正为 source', async () => {
      const tab = await createTab.execute({
        filePath: '/docs/huge.md',
        content: largeContent,
        viewMode: 'split',
      })
      expect(tab.viewMode).toBe('source')
    })

    it('未达阈值的文档保留调用方 viewMode', async () => {
      const tab = await createTab.execute({
        filePath: '/docs/ok.md',
        content: 'a'.repeat(1000),
        viewMode: 'split',
      })
      expect(tab.viewMode).toBe('split')
    })

    it('大纯文本文件不受 markdown WYSIWYG 阈值影响', async () => {
      const tab = await createTab.execute({
        filePath: '/docs/huge.txt',
        content: largeContent,
        viewMode: 'wysiwyg',
      })
      expect(tab.fileType).toBe('text')
      expect(tab.viewMode).toBe('wysiwyg')
    })
  })

  // ============================================================
  // 同一路径去重：双击文件树会并发触发两次打开，重复 insert 会产生重复标签页
  // ============================================================
  describe('同一文件路径去重', () => {
    it('已存在同路径 tab 时不新建，直接切回去', async () => {
      const existing = { id: 'tab-existing', filePath: '/docs/a.md', title: 'a' } as never
      vi.mocked(mockTabRepository.findTabByFilePath).mockReturnValue(existing as never)
      vi.mocked(mockTabRepository.getActiveTabId).mockReturnValue('tab-other')

      const result = await createTab.execute({ filePath: '/docs/a.md', content: 'x' })

      expect(result).toBe(existing)
      expect(mockTabRepository.insert).not.toHaveBeenCalled()
      expect(mockTabRepository.setActiveTab).toHaveBeenCalledWith('tab-existing')
      expect(mockEventBus.emit).toHaveBeenCalledWith('app:tab:switched', {
        tabId: 'tab-existing',
        previousTabId: 'tab-other',
      })
    })

    it('无 filePath 的新建 tab 不做去重', async () => {
      await createTab.execute({ title: '未命名' })
      expect(mockTabRepository.findTabByFilePath).not.toHaveBeenCalled()
      expect(mockTabRepository.insert).toHaveBeenCalled()
    })

    it('按 UI 传入的基名生成未命名标签并递增编号', async () => {
      const first = await createTab.execute({ untitledBase: 'Untitled' })
      expect(first.title).toBe('Untitled')

      vi.mocked(mockTabRepository.getAll).mockReturnValue([
        { title: 'Untitled' },
        { title: 'Untitled-1' },
        { title: 'notes' },
      ] as never)
      const second = await createTab.execute({ untitledBase: 'Untitled' })
      expect(second.title).toBe('Untitled-2')
    })
  })
})
