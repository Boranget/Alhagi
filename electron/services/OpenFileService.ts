// ============================================================
// Alhagi OpenFileService - 处理操作系统传入的待打开文件
// ============================================================
//
// 两条入口：
//  1. 首实例启动（双击 .md / 命令行带文件）：
//     主进程把 argv 解析后排队，渲染端初始化完成后通过
//     TAKE_PENDING_OPENED 主动取走（避免与 did-finish-load 抢时序）。
//  2. 第二实例启动（应用已运行时双击 .md）：
//     main.ts 收到 second-instance 事件，本服务聚焦主窗口并直接
//     发送 OPENED_FROM_OS；窗口还在加载时退回队列，由渲染端启动拉取。

import { ipcMain } from 'electron'
import { IPC_CHANNELS, createSuccessResponse } from '../../electron-protocol'
import { extractMarkdownPaths } from './openFileArgs'
import type { WindowManager } from './WindowManager'

export class OpenFileService {
  private pending: string[] = []

  constructor(private windowManager: WindowManager) {}

  registerHandlers(): void {
    ipcMain.handle(IPC_CHANNELS.FILE.TAKE_PENDING_OPENED, () =>
      createSuccessResponse(this.takePending()),
    )
  }

  /** 首实例启动：把命令行里的 Markdown 文件放进队列，等渲染端来取。 */
  enqueueFromArgs(argv: readonly string[]): string[] {
    const paths = extractMarkdownPaths(argv)
    this.enqueue(paths)
    return paths
  }

  /**
   * 第二实例启动：聚焦已有窗口并把文件交给它。
   * 窗口仍在加载时只入队——渲染端启动后会主动拉取，不会丢。
   */
  openFromSecondInstance(argv: readonly string[]): void {
    const paths = extractMarkdownPaths(argv)
    if (paths.length === 0) return

    const win = this.findTargetWindow()
    if (!win) {
      this.enqueue(paths)
      return
    }

    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()

    if (win.webContents.isLoading()) {
      this.enqueue(paths)
      return
    }

    win.webContents.send(IPC_CHANNELS.FILE.OPENED_FROM_OS, paths)
  }

  private enqueue(paths: readonly string[]): void {
    for (const filePath of paths) {
      if (!this.pending.includes(filePath)) this.pending.push(filePath)
    }
  }

  private takePending(): string[] {
    if (this.pending.length === 0) return []
    return this.pending.splice(0)
  }

  private findTargetWindow() {
    const mainWindow = this.windowManager.getMainWindow()
    if (mainWindow && !mainWindow.isDestroyed()) return mainWindow

    for (const win of this.windowManager.getAllWindows().values()) {
      if (!win.isDestroyed()) return win
    }
    return null
  }
}
