// ============================================================
// Alhagi AppContext - 主进程服务容器（借鉴 Muya Accessor 模式）
// ============================================================
//
// 入口处按固定顺序构造全部服务，相互通过构造函数注入。
// 任何模块都从 AppContext 取依赖，不再直接 import 单例或读 global。

import { app, ipcMain, BrowserWindow } from 'electron'
import { PreferenceStore } from './services/PreferenceStore'
import { ThemeService } from './services/ThemeService'
import { WindowManager } from './services/WindowManager'
import { SettingsWindowManager } from './services/SettingsWindowManager'
import { PreferenceBroadcaster } from './services/PreferenceBroadcaster'
import { FileSystemService } from './services/FileSystemService'
import { DialogService } from './services/DialogService'
import { SearchService } from './services/SearchService'
import { WindowIpcHandlers } from './services/WindowIpcHandlers'
import { PreferenceIpcHandlers } from './services/PreferenceIpcHandlers'
import { SettingsIpcHandlers } from './services/SettingsIpcHandlers'
import { MenuBuilder } from './services/MenuBuilder'
import { FileWatcher } from './services/FileWatcher'
import { ClipboardService } from './services/ClipboardService'
import { BlogService } from './services/BlogService'
import { OpenFileService } from './services/OpenFileService'
import { MAIN_PROCESS_COMMANDS } from './services/menu/mainProcessCommands'
import { setCrashDialogLanguageProvider } from './services/crashHandler'
import { IPC_CHANNELS } from '../electron-protocol/channels'
import type { Language } from '../electron-protocol/i18n/dictionaries'

export class AppContext {
  readonly prefs: PreferenceStore
  readonly theme: ThemeService
  readonly windowManager: WindowManager
  readonly settingsWindow: SettingsWindowManager
  readonly preferenceBroadcaster: PreferenceBroadcaster
  readonly fileSystem: FileSystemService
  readonly dialog: DialogService
  readonly search: SearchService
  readonly windowIpc: WindowIpcHandlers
  readonly preferenceIpc: PreferenceIpcHandlers
  readonly settingsIpc: SettingsIpcHandlers
  readonly menu: MenuBuilder
  readonly fileWatcher: FileWatcher
  readonly clipboard: ClipboardService
  readonly blog: BlogService
  readonly openFiles: OpenFileService

  constructor(viteDevServerUrl: string | undefined, rendererDist: string) {
    // 构造顺序按依赖关系排列：
    // PreferenceStore → ThemeService → WindowManager / SettingsWindowManager
    //   → PreferenceBroadcaster → FileWatcher → 其余 IPC 服务 → MenuBuilder
    this.prefs = new PreferenceStore()
    setCrashDialogLanguageProvider(() => this.readPreferredLanguage())
    this.theme = new ThemeService(this.prefs)
    this.windowManager = new WindowManager(this.prefs, this.theme, viteDevServerUrl, rendererDist)
    this.settingsWindow = new SettingsWindowManager(this.prefs, this.theme, viteDevServerUrl, rendererDist)
    this.preferenceBroadcaster = new PreferenceBroadcaster(this.windowManager, this.settingsWindow)
    this.fileWatcher = new FileWatcher(this.windowManager)
    this.windowManager.attachFileWatcher(this.fileWatcher)
    this.fileSystem = new FileSystemService(this.windowManager, this.fileWatcher, () => this.readPreferredLanguage())
    this.dialog = new DialogService(this.windowManager)
    this.search = new SearchService()
    this.windowIpc = new WindowIpcHandlers(this.windowManager, this.theme)
    this.menu = new MenuBuilder(this.windowManager)
    this.windowManager.attachMenuBuilder(this.menu)
    // 偏好持久化只做存取——三个 layout 开关已不再持久化，菜单 checkbox
    // 由独立的 LAYOUT.CHANGED 通道按窗口 in-place 更新（见下方 registerMenuHandlers）。
    this.preferenceIpc = new PreferenceIpcHandlers(this.prefs, this.preferenceBroadcaster)
    this.settingsIpc = new SettingsIpcHandlers(this.settingsWindow)
    this.clipboard = new ClipboardService()
    this.blog = new BlogService()
    this.openFiles = new OpenFileService(this.windowManager)
  }

  /**
   * 在 app.whenReady() 之后调用：注册全部 IPC handler，构建菜单，创建主窗口。
   */
  start(): void {
    this.fileSystem.registerHandlers()
    this.dialog.registerHandlers()
    this.search.registerHandlers()
    this.windowIpc.registerHandlers()
    this.preferenceIpc.registerHandlers()
    this.settingsIpc.registerHandlers()
    this.clipboard.registerHandlers()
    this.blog.registerHandlers()
    this.openFiles.registerHandlers()
    // 首实例：双击 .md 启动时 argv 里带文件路径，先入队等待渲染端拉取。
    if (app.isPackaged) this.openFiles.enqueueFromArgs(process.argv)
    this.registerMenuHandlers()
    // 启动菜单语言：从偏好读取（兼容首次启动 / 旧用户）
    const initialLang = this.readPreferredLanguage()
    this.menu.install(initialLang)
    this.windowManager.createMainWindow()
  }

  /**
   * 第二实例（应用已在运行时用户双击 .md）：把文件转交给现有窗口。
   * 由 main.ts 的 second-instance 事件调用。
   */
  handleSecondInstance(argv: readonly string[]): void {
    this.openFiles.openFromSecondInstance(argv)
  }

  private registerMenuHandlers(): void {
    ipcMain.handle(IPC_CHANNELS.MENU.REBUILD, (_event, language: Language) => {
      this.menu.rebuild(language)
      return { success: true, data: true }
    })

    // 渲染端命令面板/快捷键触发 main-only 命令（如 devTools/stickyNote）时，
    // 通过这一通道让主进程执行，与菜单 click 走同一份实现。
    ipcMain.handle(IPC_CHANNELS.COMMAND.EXECUTE_MAIN, (event, commandId: string) => {
      const handler = MAIN_PROCESS_COMMANDS[commandId]
      if (!handler) return { success: false, data: false }
      const win = BrowserWindow.fromWebContents(event.sender)
      handler({ windowManager: this.windowManager, windowId: win?.id, getLanguage: () => this.readPreferredLanguage() })
      return { success: true, data: true }
    })

    // 窗口运行期布局变化：用 event.sender 反查 BrowserWindow，
    // in-place 更新该窗口菜单中对应 checkbox 的 checked 状态。不持久化、不重建。
    ipcMain.handle(IPC_CHANNELS.LAYOUT.CHANGED, (event, payload: {
      showSidebar?: boolean
      showTabBar?: boolean
      showStatusBar?: boolean
      isStickyNoteMode?: boolean
      isImmersiveMode?: boolean
      typewriterMode?: boolean
      focusMode?: boolean
    }) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      if (!win) return { success: false, data: false }

      const map = {
        showSidebar: 'view.toggleSidebar',
        showTabBar: 'view.toggleTabBar',
        showStatusBar: 'view.toggleStatusBar',
        isStickyNoteMode: 'view.stickyNoteMode',
        isImmersiveMode: 'view.immersiveMode',
        typewriterMode: 'view.typewriterMode',
        focusMode: 'view.focusMode',
      } as const

      for (const k of Object.keys(map) as Array<keyof typeof map>) {
        const v = payload[k]
        if (typeof v === 'boolean') {
          this.menu.setLayoutItem(win.id, map[k], v)
        }
      }
      return { success: true, data: true }
    })
  }

  private readPreferredLanguage(): Language {
    // 从用户偏好中读语言（首次启动时为 null，回退 zh-CN）
    try {
      const prefs = this.prefs.getUserPreferences()
      const lang = prefs?.language
      if (lang === 'en' || lang === 'zh-CN') return lang
    } catch {
      // 偏好读取失败时回退默认
    }
    return 'zh-CN'
  }
}
