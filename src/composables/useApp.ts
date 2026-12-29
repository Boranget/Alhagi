import { watch, provide } from 'vue'
import { useTabsStore } from '@/stores/tabs'
import { usePreferencesStore } from '@/stores/preferences'
import { useFileExplorerStore } from '@/stores/fileExplorer'
import { useWritingEnhancement } from '@/adapters/composables/useWritingEnhancement'
import { useAutoSave } from '@/composables/useAutoSave'
import { useFolderOpenHandler } from '@/composables/useFolderOpenHandler'
import { initCommandSystem } from '@/commands'
import { electronService } from '@/services/electron/ElectronService'
import { AppEvents } from '@shared/types/appEvents'
import { useEventBusGateway } from '@adapters/gateways/EventBusGateway'
import type { IEventBus } from '@core/domain/ports/gateways/IEventBus'
import { useCapture } from '@/services/capture'
import { t } from '@/services/i18n'
import { setupEditorTypography } from '@/services/typography/EditorTypographyService'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { useToast } from '@/composables/useToast'
import { useSelectDialog } from '@/composables/useSelectDialog'
import { getEditorServiceGateway } from '@adapters/gateways/EditorServiceGateway'
import { useTabActions } from '@/composables/useTabActions'
import { useTabService } from '@/services/tabService'
import { isLargeDocumentContent } from '@/utils/largeDocument'
import { restoreDetachedTab, confirmTabTransferred } from '@/services/crossWindowTab'

// 模块级闭包：多次 useApp() 调用共享同一份状态，但不在模块顶层暴露 ref
let bootCleanup: (() => void) | null = null

export function useApp(bus?: IEventBus) {
  const eventBus = bus ?? useEventBusGateway()
  const tabsStore = useTabsStore()
  const prefsStore = usePreferencesStore()
  const fileStore = useFileExplorerStore()
  const editorGateway = getEditorServiceGateway()
  const { confirmWithExtra } = useConfirmDialog()
  const toast = useToast()
  const selectDialog = useSelectDialog()
  const { createTab } = useTabActions()
  const tabService = useTabService()

  const { initialize: initWritingEnhancement, cleanup: cleanupWritingEnhancement } = useWritingEnhancement()
  const { captureEditor, copyCaptureToClipboard, downloadCapture } = useCapture()

  const autoSave = useAutoSave()
  const folderOpenHandler = useFolderOpenHandler()

  /**
   * 打开操作系统转交的文件（文件关联双击 / 第二实例）。
   * 复用 openRecentFile 的去重编排：已在本窗口打开则切 tab，
   * 已在其他窗口打开则聚焦那个窗口，否则读盘新建 tab。
   */
  const openFilesFromOS = async (filePaths: string[]) => {
    for (const filePath of filePaths) {
      await tabService.openRecentFile(filePath)
    }
  }

  const setupEventListeners = () => {
    const unsubscribers: (() => void)[] = []

    // 设置面板已重构为独立 BrowserWindow（settings.html）。
    // 主窗各处（侧边栏齿轮、命令面板"打开设置"等）触发 OPEN_SETTINGS 时，
    // 通过 IPC 让主进程的 SettingsWindowManager 创建/聚焦设置窗。
    // 文件关联：应用已运行时双击 .md，主进程转发过来（第二实例）。
    if (window.electronAPI) {
      unsubscribers.push(
        window.electronAPI.onOpenedFilesFromOS((filePaths) => {
          void openFilesFromOS(filePaths)
        })
      )
    }

    unsubscribers.push(
      eventBus.on(AppEvents.OPEN_SETTINGS, () => {
        if (window.electronAPI?.openSettings) {
          window.electronAPI.openSettings().catch(() => {
            // 静默失败：用户可以重试
          })
        }
      })
    )

    // 截图功能（dispatcher.tools.captureScreen 通过 eventBus 触发）
    unsubscribers.push(
      eventBus.on(AppEvents.CAPTURE_SCREEN, async () => {
        const result = await captureEditor()
        if (result) {
          const action = await selectDialog.select({
            title: t('screenshot.title'),
            options: [
              { label: t('screenshot.copyToClipboard'), value: '1' },
              { label: t('screenshot.download'), value: '2' },
            ],
          })
          if (action === '1') {
            const copied = await copyCaptureToClipboard(result)
            if (copied) toast.success(t('screenshot.copied'))
            else toast.error(t('screenshot.copyFailed'))
          } else if (action === '2') {
            const filename = `screenshot-${Date.now()}.png`
            downloadCapture(result, filename)
          }
        } else {
          toast.error(t('screenshot.failed'))
        }
      })
    )

    // 视图模式切换：dispatcher.view.toggleSourceMode / view.wysiwygMode 通过 eventBus 触发
    unsubscribers.push(
      eventBus.on(AppEvents.VIEW_MODE_CHANGE, async ({ mode }) => {
        const activeTab = tabsStore.activeTabId ? tabsStore.getTab(tabsStore.activeTabId) : null
        if (activeTab) {
          // 大文档没有 Crepe 实例（见 EditorPool），wysiwyg/split 只会显示空白。
          // 在这里拦截所有入口（状态栏、菜单、命令面板），避免 UI 进入不可用状态。
          if (
            activeTab.fileType === 'editor'
            && mode !== 'source'
            && isLargeDocumentContent(activeTab.content)
          ) {
            toast.warning(t('statusBar.largeFileLocked'))
            return
          }
          await tabsStore.updateTab(activeTab.id, { viewMode: mode })
          eventBus.emit(AppEvents.VIEW_MODE_CHANGED, mode)
        }
      })
    )

    // 光标变化事件 - 保存光标位置到 tab state
    unsubscribers.push(
      eventBus.on(AppEvents.CURSOR_CHANGED, ({ from, to, tabId }) => {
        if (tabId) {
          tabsStore.updateTab(tabId, {
            cursor: { from, to }
          })
        }
      })
    )

    // 跨窗口标签：其他窗口拖入（TAB.MERGE）/ 分离新建窗口（TAB.DETACHED）携带的 tabData。
    // 没有消费方时源窗口已删除 tab，数据直接丢失。
    unsubscribers.push(
      eventBus.on(AppEvents.TAB_MERGE_REQUESTED, ({ tabData }) => {
        void restoreDetachedTab(tabData)
      })
    )
    unsubscribers.push(
      eventBus.on(AppEvents.TAB_DETACHED, ({ tabData }) => {
        void restoreDetachedTab(tabData)
      })
    )

    // 文件已在本窗口打开时，主进程 focusWindow 会回发此事件，要求切换到对应 tab。
    // 缺消费者时窗口被聚焦但不切 tab，跨窗口打开文件的意图只实现了一半。
    unsubscribers.push(
      eventBus.on(AppEvents.FOCUS_TAB_FOR_FILE, ({ filePath }) => {
        const tab = tabsStore.findTabByFilePath(filePath)
        if (tab) tabsStore.switchTab(tab.id)
      })
    )

    // 跨窗口拖 tab 回执：本窗口拖出的 tab 已在目标窗口就绪，删除本地副本。
    // 缺消费者时源 tab 永远等不到 ack，只能超时保留（同一 tab 双窗口重复）。
    unsubscribers.push(
      eventBus.on(AppEvents.TAB_MERGE_COMPLETE, ({ originalTabId }) => {
        void confirmTabTransferred(originalTabId)
      })
    )

    return unsubscribers
  }

  const setupThemeWatchers = () => {
    const stopThemeWatch = watch(
      () => prefsStore.theme,
      async () => {
        // Theme updates are now handled by EditorContainer via updateTheme call
        // No-op here - MilkdownAdapter handles theme internally
      }
    )

    return stopThemeWatch
  }

  /**
   * 原生窗口标题跟随当前标签：多窗口 / 任务栏切换时能看出哪扇窗开着哪个文件。
   * 有未保存修改时前缀 ●（与标签页上的圆点一致）。
   */
  const setupWindowTitleWatch = () => {
    return watch(
      () => {
        const tab = tabsStore.activeTab
        if (!tab) return t('app.windowTitle')
        const dirty = tab.isDirty ? '● ' : ''
        return t('app.windowTitleWithFile', { dirty, title: tab.title })
      },
      (title) => {
        document.title = title
      },
      { immediate: true },
    )
  }

  const setupSystemThemeListener = () => {
    let systemThemeListener: ((e: MediaQueryListEvent) => void) | null = null

    const startListening = () => {
      if (systemThemeListener) {
        return
      }

      systemThemeListener = async (_e: MediaQueryListEvent) => {
        if (prefsStore.theme === 'system') {
          prefsStore.applyTheme()
          // Theme updates are now handled by EditorContainer via updateTheme call
        }
      }

      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', systemThemeListener)
    }

    const stopListening = () => {
      if (systemThemeListener) {
        window.matchMedia('(prefers-color-scheme: dark)').removeEventListener('change', systemThemeListener)
        systemThemeListener = null
      }
    }

    return { startListening, stopListening }
  }

  const confirmCloseWindow = async () => {
    const dirtyTabs = tabsStore.dirtyTabs
    let allowClose = true

    if (dirtyTabs.length > 0) {
      const dirtyNames = dirtyTabs
        .slice(0, 3)
        .map(tab => t('app.dirtyQuoted', { title: tab.title }))
        .join(t('app.dirtySeparator'))
      const suffix = dirtyTabs.length > 3 ? t('app.dirtyMore', { count: dirtyTabs.length }) : ''

      const action = await confirmWithExtra({
        title: t('tabs.unsavedTitle'),
        message: t('app.dirtyMessage', { names: dirtyNames, suffix }),
        confirmText: t('tabs.saveAllAndClose'),
        extraText: t('tabs.dontSave'),
        cancelText: t('common.cancel'),
        danger: true,
      })
      if (action === 'cancel') {
        allowClose = false
      } else if (action === 'confirm') {
        for (const tab of dirtyTabs) {
          const saved = await tabService.saveFile(tab.id)
          if (!saved) {
            toast.error(t('app.saveFailedWindow', { title: tab.title }))
            allowClose = false
            break
          }
        }
      }
    }

    if (allowClose) saveCurrentSession()
    await window.electronAPI?.closeResponse(allowClose)
  }

  const saveCurrentSession = () => {
    const sessionTabs = tabsStore.getAllTabs().map(tab => ({
      title: tab.title,
      content: tab.content,
      filePath: tab.filePath,
      viewMode: tab.viewMode,
      splitRatio: tab.splitRatio,
      isDirty: tab.isDirty,
      cursor: { from: 0, to: 0 }
    }))

    prefsStore.saveSession({
      tabs: sessionTabs,
      activeTabId: tabsStore.activeTabId ?? undefined,
      currentFolder: fileStore.currentFolder ?? undefined
    })
  }

  const restoreLastSession = async (lastSession: NonNullable<ReturnType<typeof prefsStore.getLastSession>>) => {
    for (const tabData of lastSession.tabs) {
      const tab = await createTab({
        title: tabData.title,
        content: tabData.content,
        filePath: tabData.filePath ?? undefined,
        viewMode: tabData.viewMode as 'wysiwyg' | 'source' | 'split',
        splitRatio: tabData.splitRatio ?? 50,
      })
      if (tabData.isDirty) {
        tabsStore.updateTab(tab.id, { isDirty: true })
      }
    }
    if (lastSession.activeTabId) {
      tabsStore.switchTab(lastSession.activeTabId)
    }
    if (lastSession.currentFolder) {
      fileStore.openFolderByPath(lastSession.currentFolder)
    }
  }

  const initializeApp = async () => {
    // 幂等保护：多个组件调 useApp().initializeApp() 不会重复注册 eventBus 监听 /
    // 命令系统 / 主题监听等副作用。返回首次创建的 cleanup 闭包。
    if (bootCleanup) return bootCleanup

    electronService.initialize()

    initCommandSystem()

    const { startListening, stopListening } = setupSystemThemeListener()
    const stopThemeWatch = setupThemeWatchers()
    const stopTitleWatch = setupWindowTitleWatch()
    const eventUnsubscribers = setupEventListeners()
    // 字体大小 / 行高 → CSS 变量同步：watchEffect 跟随 store 单例，仅装载一次。
    setupEditorTypography()

    window.addEventListener('beforeunload', saveCurrentSession)
    const stopCloseRequest = window.electronAPI?.onCloseRequest(confirmCloseWindow)

    await prefsStore.loadPreferences()
    // 主进程菜单是在窗口创建前就 install 的（语言锁定占位），但真正构建菜单
    // 是在窗口 ready 时按 currentLanguage 跑。loadPreferences 后才知道用户
    // 偏好的语言，触发主进程按当前语言重建所有窗口菜单（zh-CN/en 两套标签生效）。
    // 布局 checkbox（侧边栏/标签栏/状态栏）由 layoutStore 驱动，初始默认 true，
    // 与 buildMenuTemplate 默认 checked: true 一致——无需额外回灌。
    if (window.electronAPI) {
      void window.electronAPI.rebuildMenu(prefsStore.language as 'zh-CN' | 'en')
    }
    initWritingEnhancement()
    startListening()

    if (prefsStore.devToolsOnStartup && window.electronAPI) {
      electronService.openDevTools()
    }

    const launchMode = prefsStore.launchMode

    switch (launchMode) {
      case 'last-session': {
        const lastSession = prefsStore.getLastSession()
        if (lastSession) {
          restoreLastSession(lastSession)
        }
        break
      }

      case 'folder': {
        if (prefsStore.launchFolderPath && window.electronAPI) {
          const result = await window.electronAPI.openFolder()
          if (result.success && result.data) {
            fileStore.openFolderByPath(result.data.path)
          }
        }
        await createTab()
        break
      }

      case 'empty':
      case 'welcome':
      default:
        break
    }

    // 首实例由双击 .md 启动：主进程把 argv 中的文件排队，这里取走打开。
    // 放在启动模式恢复之后，保证被双击的文件是当前激活 tab。
    if (window.electronAPI) {
      const pending = await window.electronAPI.takePendingOpenedFiles()
      if (pending.success && pending.data?.length) {
        await openFilesFromOS(pending.data)
      }
    }

    bootCleanup = () => {
      stopListening()
      stopThemeWatch()
      stopTitleWatch()
      eventUnsubscribers.forEach(unsub => unsub())
      stopCloseRequest?.()
      window.removeEventListener('beforeunload', saveCurrentSession)
      cleanupWritingEnhancement()
      autoSave.cleanup()
      folderOpenHandler.cleanup()
      saveCurrentSession()
      bootCleanup = null
    }

    return bootCleanup
  }

  provide('editorGateway', editorGateway)

  return {
    initializeApp
  }
}
