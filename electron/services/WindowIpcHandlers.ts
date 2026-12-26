// ============================================================
// Alhagi WindowIpcHandlers - 窗口相关 IPC 注册
// ============================================================
//
// 这里"很薄"，只把渲染端的窗口请求路由到 WindowManager / ThemeService。

import { BrowserWindow, ipcMain, screen } from 'electron'
import {
  IPC_CHANNELS,
  IPCErrorCode,
  createSuccessResponse,
  createErrorResponse,
  type DetachedTabData,
  type WindowMode,
} from '../../electron-protocol'
import { registerHandler } from '../ipc-handler'
import { pickWindowDropTarget } from '../../electron-protocol/windowHitTest'
import type { WindowManager } from './WindowManager'
import type { ThemeService } from './ThemeService'

export class WindowIpcHandlers {
  constructor(
    private windowManager: WindowManager,
    private themeService: ThemeService,
  ) {}

  registerHandlers(): void {
    this.registerBasicWindowOps()
    this.registerWindowDiscovery()
    this.registerNewWindow()
    this.registerMergeTab()
    this.registerTabMergeComplete()
    this.registerFocusWindow()
    this.registerFileTracking()
    this.registerCursorAndScreen()
    this.registerDevTools()
    this.registerZoomAndTheme()
    this.registerCapturePage()
    this.registerWindowAtCursor()
  }

  private registerBasicWindowOps(): void {
    registerHandler(IPC_CHANNELS.WINDOW.MINIMIZE, IPCErrorCode.UNKNOWN_ERROR, () => {
      this.windowManager.getMainWindow()?.minimize()
      return undefined
    })

    registerHandler(IPC_CHANNELS.WINDOW.MAXIMIZE, IPCErrorCode.UNKNOWN_ERROR, () => {
      const win = this.windowManager.getMainWindow()
      if (win?.isMaximized()) win.unmaximize()
      else win?.maximize()
      return undefined
    })

    registerHandler(IPC_CHANNELS.WINDOW.CLOSE, IPCErrorCode.UNKNOWN_ERROR, (event) => {
      BrowserWindow.fromWebContents(event.sender)?.close()
      return undefined
    })

    registerHandler(IPC_CHANNELS.WINDOW.CLOSE_RESPONSE, IPCErrorCode.UNKNOWN_ERROR, (event, allowClose: boolean) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      if (!win) return createErrorResponse(IPCErrorCode.UNKNOWN_ERROR, 'Window not found')
      return createSuccessResponse(this.windowManager.allowWindowClose(win.id, allowClose))
    })

    registerHandler(IPC_CHANNELS.WINDOW.SET_MODE, IPCErrorCode.UNKNOWN_ERROR, (event, mode: WindowMode) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      if (!win) return createErrorResponse(IPCErrorCode.UNKNOWN_ERROR, 'Window not found')
      return createSuccessResponse(this.windowManager.setWindowMode(win.id, mode))
    })

    registerHandler(IPC_CHANNELS.WINDOW.SET_ALWAYS_ON_TOP, IPCErrorCode.UNKNOWN_ERROR, (_, flag: boolean) => {
      this.windowManager.getMainWindow()?.setAlwaysOnTop(flag)
      return undefined
    })
  }

  private registerWindowDiscovery(): void {
    registerHandler(IPC_CHANNELS.WINDOW.GET_WINDOW_ID, IPCErrorCode.UNKNOWN_ERROR, (event) => {
      const window = BrowserWindow.fromWebContents(event.sender)
      return window?.id || null
    })

    registerHandler(IPC_CHANNELS.WINDOW.LIST_WINDOWS, IPCErrorCode.UNKNOWN_ERROR, () => {
      return this.windowManager.listWindows()
    })
  }

  private registerNewWindow(): void {
    registerHandler(
      IPC_CHANNELS.WINDOW.OPEN_NEW_WINDOW,
      IPCErrorCode.UNKNOWN_ERROR,
      (_, options?: { bounds?: { x: number; y: number; width: number; height: number }; filePath?: string; tabData?: DetachedTabData }) => {
        const win = this.windowManager.createNewWindow(options)
        return createSuccessResponse(win.id)
      },
    )
  }

  private registerMergeTab(): void {
    registerHandler(
      IPC_CHANNELS.WINDOW.MERGE_TAB,
      IPCErrorCode.UNKNOWN_ERROR,
      (_, { tabData, targetWindowId }: { tabData: DetachedTabData; targetWindowId: number }) => {
        const ok = this.windowManager.mergeTabToWindow(targetWindowId, tabData)
        if (!ok) return createErrorResponse(IPCErrorCode.UNKNOWN_ERROR, 'Target window not found or destroyed')
        return createSuccessResponse(true)
      },
    )
  }

  /**
   * 跨窗口拖 tab 回执：目标窗口 renderer 报告"tab 已就绪"，
   * 主进程只做转发（send 通道，无 invoke 回复），源窗口收到后才删除本地副本。
   */
  private registerTabMergeComplete(): void {
    ipcMain.on(
      IPC_CHANNELS.TAB.MERGE_COMPLETE,
      (_event, payload: { sourceWindowId?: number; originalTabId?: string }) => {
        if (!payload?.sourceWindowId || !payload?.originalTabId) return
        this.windowManager.sendToWindow(
          payload.sourceWindowId,
          IPC_CHANNELS.TAB.MERGE_COMPLETE,
          { originalTabId: payload.originalTabId },
        )
      },
    )
  }

  private registerFocusWindow(): void {
    registerHandler(
      IPC_CHANNELS.WINDOW.FOCUS_WINDOW,
      IPCErrorCode.UNKNOWN_ERROR,
      (_, windowId: number, filePath?: string) => {
        const ok = this.windowManager.focusWindow(windowId, filePath)
        if (!ok) return createErrorResponse(IPCErrorCode.UNKNOWN_ERROR, 'Window not found')
        return createSuccessResponse(true)
      },
    )
  }

  private registerFileTracking(): void {
    registerHandler(
      IPC_CHANNELS.WINDOW.CHECK_FILE_OPEN,
      IPCErrorCode.UNKNOWN_ERROR,
      (event, filePath: string) => {
        const currentWindow = BrowserWindow.fromWebContents(event.sender)
        const targetWindowId = this.windowManager.findWindowWithFile(filePath, currentWindow?.id)
        return { windowId: targetWindowId }
      },
    )

    registerHandler(
      IPC_CHANNELS.WINDOW.UPDATE_OPENED_FILES,
      IPCErrorCode.UNKNOWN_ERROR,
      (event, filePaths: string[]) => {
        const window = BrowserWindow.fromWebContents(event.sender)
        if (!window) return createErrorResponse(IPCErrorCode.UNKNOWN_ERROR, 'Window not found')
        this.windowManager.updateOpenedFiles(window.id, filePaths)
        return createSuccessResponse(true)
      },
    )
  }

  private registerCursorAndScreen(): void {
    registerHandler(IPC_CHANNELS.WINDOW.GET_CURSOR_SCREEN_POINT, IPCErrorCode.UNKNOWN_ERROR, (event) => {
      const window = BrowserWindow.fromWebContents(event.sender)
      if (!window) return createErrorResponse(IPCErrorCode.UNKNOWN_ERROR, 'Window not found')
      const bounds = window.getBounds()
      return { x: bounds.x, y: bounds.y }
    })

    registerHandler(IPC_CHANNELS.WINDOW.GET_SCREEN_DISPLAY, IPCErrorCode.UNKNOWN_ERROR, () => {
      return this.windowManager.getPrimaryDisplay()
    })
  }

  private registerDevTools(): void {
    registerHandler(IPC_CHANNELS.WINDOW.OPEN_DEV_TOOLS, IPCErrorCode.UNKNOWN_ERROR, () => {
      const wc = this.windowManager.getMainWindow()?.webContents
      if (!wc) return false
      // 切换：菜单和命令面板都用这一个 handler
      if (wc.isDevToolsOpened()) wc.closeDevTools()
      else wc.openDevTools()
      return true
    })
  }

  private registerWindowAtCursor(): void {
    registerHandler(
      IPC_CHANNELS.WINDOW.GET_WINDOW_AT_CURSOR,
      IPCErrorCode.UNKNOWN_ERROR,
      (event) => {
        const sender = BrowserWindow.fromWebContents(event.sender)
        if (!sender) return createSuccessResponse(null)

        const point = screen.getCursorScreenPoint()
        const tracked = this.windowManager.getAllWindows()
        const windows = BrowserWindow.getAllWindows().map(w => {
          const b = w.getBounds()
          return {
            id: w.id,
            bounds: { x: b.x, y: b.y, width: b.width, height: b.height },
            visible: w.isVisible(),
            minimized: w.isMinimized(),
          }
        })
        return createSuccessResponse(
          pickWindowDropTarget(point, sender.id, windows, new Set(tracked.keys()))
        )
      },
    )
  }

  private registerCapturePage(): void {
    registerHandler(
      IPC_CHANNELS.WINDOW.CAPTURE_PAGE,
      IPCErrorCode.UNKNOWN_ERROR,
      async (event, rect?: { x: number; y: number; width: number; height: number }) => {
        const window = BrowserWindow.fromWebContents(event.sender)
        if (!window) return createErrorResponse(IPCErrorCode.UNKNOWN_ERROR, 'Window not found')
        const target = rect
          ? {
              x: Math.max(0, Math.round(rect.x)),
              y: Math.max(0, Math.round(rect.y)),
              width: Math.max(1, Math.round(rect.width)),
              height: Math.max(1, Math.round(rect.height)),
            }
          : undefined
        const image = await window.webContents.capturePage(target)
        const size = image.getSize()
        return createSuccessResponse({ dataUrl: image.toDataURL(), width: size.width, height: size.height })
      },
    )
  }

  private registerZoomAndTheme(): void {
    registerHandler(IPC_CHANNELS.WINDOW.SET_ZOOM, IPCErrorCode.UNKNOWN_ERROR, (event, zoomLevel: number) => {
      const window = BrowserWindow.fromWebContents(event.sender)
      if (!window) return createErrorResponse(IPCErrorCode.UNKNOWN_ERROR, 'Window not found')
      window.webContents.setZoomFactor(zoomLevel / 100)
      return undefined
    })

    registerHandler(IPC_CHANNELS.WINDOW.SET_THEME, IPCErrorCode.UNKNOWN_ERROR, (_, theme: 'light' | 'dark' | 'system') => {
      this.themeService.setTheme(theme, this.windowManager.getAllWindows())
      return undefined
    })
  }
}
