// ============================================================
// Alhagi FileSystemService - 全部文件 IO 的 IPC handler
// ============================================================

import { app, dialog, BrowserWindow } from 'electron'
import path from 'node:path'
import { promises as fs } from 'node:fs'
import { randomUUID } from 'node:crypto'
import {
  IPCErrorCode,
  IPC_CHANNELS,
  FILE_TYPES,
  LINE_ENDINGS,
  type LineEnding,
  type FileTreeNode,
  type DirectoryEntry,
  createSuccessResponse,
  createErrorResponse,
} from '../../electron-protocol'
import { translate, type Language, type TranslationKey } from '../../electron-protocol/i18n/dictionaries'
import { registerHandler } from '../ipc-handler'
import type { WindowManager } from './WindowManager'
import type { FileWatcher } from './FileWatcher'

export class FileSystemService {
  constructor(
    private windowManager: WindowManager,
    /** P2-10：写文件后调 markSaved 抑制 chokidar 自触发 */
    private fileWatcher: FileWatcher,
    /** 原生对话框文案语言（由 AppContext 从偏好读取） */
    private getLanguage: () => Language,
  ) {}

  private t(key: TranslationKey): string {
    return translate(key, this.getLanguage())
  }

  registerHandlers(): void {
    this.registerOpen()
    this.registerSave()
    this.registerSaveAs()
    this.registerSaveBinary()
    this.registerExportText()
    this.registerExportPdf()
    this.registerRead()
    this.registerReadBinary()
    this.registerOpenFolder()
    this.registerReadDirectory()
    this.registerCreate()
    this.registerDelete()
    this.registerRename()
    this.registerMove()
    this.registerCopy()
    this.registerShowInFolder()
    this.registerGetDocumentsDirectory()
    this.registerEnsureDirectory()
    this.registerExistsBatch()
  }

  // ---------- 内部 helper ----------

  private applyLineEnding(content: string, lineEnding?: LineEnding): string {
    if (!lineEnding || !(lineEnding in LINE_ENDINGS)) return content
    const targetEnding = LINE_ENDINGS[lineEnding]
    return content.replace(/\r\n/g, '\n').replace(/\n/g, targetEnding)
  }

  /**
   * 轻量安全保存：普通文本文件先写同目录临时文件，再 rename 覆盖目标。
   *
   * 这样可以避免直接 truncate 目标文件后写入失败，导致原文件变成空文件或半截文件。
   * symlink 自动降级为普通写，避免把链接本身替换成普通文件。
   */
  private async safeWriteTextFile(filePath: string, content: string): Promise<void> {
    let isSymlink = false
    try {
      isSymlink = (await fs.lstat(filePath)).isSymbolicLink()
    } catch {
      // 文件不存在时仍可走安全写；保存未命名/另存为场景会创建新文件。
    }

    if (isSymlink) {
      await fs.writeFile(filePath, content, 'utf-8')
      return
    }

    const dirPath = path.dirname(filePath)
    await fs.mkdir(dirPath, { recursive: true })

    const tempPath = path.join(
      dirPath,
      `${path.basename(filePath)}.alhagi-tmp-${process.pid}-${randomUUID()}`,
    )

    try {
      await fs.writeFile(tempPath, content, 'utf-8')
      await fs.rename(tempPath, filePath)
    } catch (error) {
      try {
        await fs.rm(tempPath, { force: true })
      } catch {
        // 保留原始保存错误。
      }
      throw error
    }
  }

  private async buildFileTree(dirPath: string, maxDepth: number, currentDepth = 0): Promise<FileTreeNode[]> {
    if (currentDepth >= maxDepth) return []
    try {
      const entries = await fs.readdir(dirPath, { withFileTypes: true })
      const result: FileTreeNode[] = []
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue
        const fullPath = path.join(dirPath, entry.name)
        if (entry.isDirectory()) {
          const children = await this.buildFileTree(fullPath, maxDepth, currentDepth + 1)
          result.push({ name: entry.name, path: fullPath, type: FILE_TYPES.DIRECTORY, children, expanded: false })
        } else if (entry.isFile() && (entry.name.endsWith('.md') || entry.name.endsWith('.markdown'))) {
          result.push({ name: entry.name, path: fullPath, type: FILE_TYPES.FILE })
        }
      }
      return result
    } catch (error) {
      console.error('[FileSystemService] Failed to read directory:', error)
      return []
    }
  }

  // ---------- handler 注册 ----------

  private registerOpen(): void {
    registerHandler(IPC_CHANNELS.FILE.OPEN, IPCErrorCode.FILE_READ_ERROR, async () => {
      const win = this.windowManager.getMainWindow()
      if (!win) return createErrorResponse(IPCErrorCode.UNKNOWN_ERROR, 'Window not initialized')
      const result = await dialog.showOpenDialog(win, {
        properties: ['openFile'],
        filters: [
          { name: 'Markdown', extensions: ['md', 'markdown'] },
          { name: this.t('dialogs.allFiles'), extensions: ['*'] },
        ],
      })
      if (result.canceled || result.filePaths.length === 0) return createSuccessResponse(null)
      const filePath = result.filePaths[0]
      const content = await fs.readFile(filePath, 'utf-8')
      return createSuccessResponse({ filePath, content })
    })
  }

  private registerSave(): void {
    registerHandler(
      IPC_CHANNELS.FILE.SAVE,
      IPCErrorCode.FILE_SAVE_ERROR,
      async (_, { filePath, content, lineEnding }: { filePath: string; content: string; lineEnding?: LineEnding }) => {
        const finalContent = this.applyLineEnding(content, lineEnding)
        // markSaved 必须在写之前，否则极小概率 chokidar 先 fire change 再被记录
        this.fileWatcher.markSaved(filePath)
        await this.safeWriteTextFile(filePath, finalContent)
        return true
      },
    )
  }

  private registerSaveAs(): void {
    registerHandler(
      IPC_CHANNELS.FILE.SAVE_AS,
      IPCErrorCode.FILE_SAVE_ERROR,
      async (_, { content, defaultPath, lineEnding }: { content: string; defaultPath?: string; lineEnding?: LineEnding }) => {
        const win = this.windowManager.getMainWindow()
        if (!win) return createErrorResponse(IPCErrorCode.UNKNOWN_ERROR, 'Window not initialized')
        const result = await dialog.showSaveDialog(win, {
          defaultPath: defaultPath || 'untitled.md',
          filters: [
            { name: 'Markdown', extensions: ['md'] },
            { name: this.t('dialogs.allFiles'), extensions: ['*'] },
          ],
        })
        if (result.canceled || !result.filePath) return createSuccessResponse(null)
        const finalContent = this.applyLineEnding(content, lineEnding)
        this.fileWatcher.markSaved(result.filePath)
        await this.safeWriteTextFile(result.filePath, finalContent)
        return createSuccessResponse(result.filePath)
      },
    )
  }

  private registerSaveBinary(): void {
    registerHandler(
      IPC_CHANNELS.FILE.SAVE_BINARY,
      IPCErrorCode.FILE_SAVE_ERROR,
      async (_, { filePath, content }: { filePath: string; content: string }) => {
        if (!filePath || typeof filePath !== 'string') {
          return createErrorResponse(IPCErrorCode.INVALID_PATH, 'Invalid file path')
        }
        const dirPath = path.dirname(filePath)
        try {
          await fs.access(dirPath)
        } catch {
          await fs.mkdir(dirPath, { recursive: true })
        }
        const buffer = Buffer.from(content, 'base64')
        this.fileWatcher.markSaved(filePath)
        await fs.writeFile(filePath, buffer)
        return true
      },
    )
  }

  /**
   * 导出 HTML/TXT/Markdown：走应用自己的保存对话框 + 直接落盘。
   * 之前渲染端用 <a download>，Electron 会当成浏览器下载另弹系统对话框，
   * 既不统一也无法感知结果（失败时用户毫无反馈）。
   */
  private registerExportText(): void {
    registerHandler(
      IPC_CHANNELS.FILE.EXPORT_TEXT,
      IPCErrorCode.FILE_SAVE_ERROR,
      async (
        _,
        { content, defaultPath, format }: { content: string; defaultPath?: string; format?: 'html' | 'txt' | 'md' },
      ) => {
        const win = this.windowManager.getMainWindow()
        if (!win) return createErrorResponse(IPCErrorCode.UNKNOWN_ERROR, 'Window not initialized')
        const ext = format === 'html' ? 'html' : format === 'txt' ? 'txt' : 'md'
        const filterName = ext === 'html' ? 'HTML' : ext === 'txt' ? this.t('dialogs.plainText') : 'Markdown'
        const result = await dialog.showSaveDialog(win, {
          defaultPath: defaultPath || `untitled.${ext}`,
          filters: [
            { name: filterName, extensions: [ext] },
            { name: this.t('dialogs.allFiles'), extensions: ['*'] },
          ],
        })
        if (result.canceled || !result.filePath) return null
        await this.safeWriteTextFile(result.filePath, content)
        return result.filePath
      },
    )
  }

  /**
   * 导出 PDF：把导出的 HTML 放进隐藏窗口渲染后 printToPDF。
   * 页面禁用 JS / node 集成，只做打印；打印完立即销毁窗口。
   */
  private registerExportPdf(): void {
    registerHandler(
      IPC_CHANNELS.FILE.EXPORT_PDF,
      IPCErrorCode.FILE_SAVE_ERROR,
      async (_, { html, defaultPath }: { html: string; defaultPath?: string }) => {
        const win = this.windowManager.getMainWindow()
        if (!win) return createErrorResponse(IPCErrorCode.UNKNOWN_ERROR, 'Window not initialized')
        const result = await dialog.showSaveDialog(win, {
          defaultPath: defaultPath || 'untitled.pdf',
          filters: [{ name: 'PDF', extensions: ['pdf'] }],
        })
        if (result.canceled || !result.filePath) return null

        const printWindow = new BrowserWindow({
          show: false,
          webPreferences: {
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            javascript: false,
            webSecurity: true,
          },
        })
        try {
          await printWindow.loadURL(`data:text/html;base64,${Buffer.from(html, 'utf8').toString('base64')}`)
          const pdf = await printWindow.webContents.printToPDF({
            printBackground: true,
            pageSize: 'A4',
            margins: { top: 0.5, bottom: 0.5, left: 0.5, right: 0.5 },
          })
          await fs.writeFile(result.filePath, pdf)
          return result.filePath
        } finally {
          if (!printWindow.isDestroyed()) printWindow.destroy()
        }
      },
    )
  }

  private registerRead(): void {
    registerHandler(IPC_CHANNELS.FILE.READ, IPCErrorCode.FILE_READ_ERROR, async (_, filePath: string) => {
      if (!filePath || typeof filePath !== 'string') {
        return createErrorResponse(IPCErrorCode.INVALID_PATH, 'Invalid file path')
      }
      const content = await fs.readFile(filePath, 'utf-8')
      return createSuccessResponse(content)
    })
  }

  private registerReadBinary(): void {
    registerHandler(IPC_CHANNELS.FILE.READ_BINARY, IPCErrorCode.FILE_READ_ERROR, async (_, filePath: string) => {
      if (!filePath || typeof filePath !== 'string') {
        return createErrorResponse(IPCErrorCode.INVALID_PATH, 'Invalid file path')
      }
      const buffer = await fs.readFile(filePath)
      const base64 = buffer.toString('base64')
      const ext = filePath.split('.').pop()?.toLowerCase()
      let mimeType = 'application/octet-stream'
      if (ext === 'png') mimeType = 'image/png'
      else if (ext === 'jpg' || ext === 'jpeg') mimeType = 'image/jpeg'
      else if (ext === 'gif') mimeType = 'image/gif'
      else if (ext === 'svg') mimeType = 'image/svg+xml'
      else if (ext === 'webp') mimeType = 'image/webp'
      return createSuccessResponse(`data:${mimeType};base64,${base64}`)
    })
  }

  private registerOpenFolder(): void {
    registerHandler(IPC_CHANNELS.FILE.OPEN_FOLDER, IPCErrorCode.DIRECTORY_READ_ERROR, async () => {
      const win = this.windowManager.getMainWindow()
      if (!win) return createErrorResponse(IPCErrorCode.UNKNOWN_ERROR, 'Window not initialized')
      const result = await dialog.showOpenDialog(win, { properties: ['openDirectory'] })
      if (result.canceled || result.filePaths.length === 0) return createSuccessResponse(null)
      const folderPath = result.filePaths[0]
      const tree = await this.buildFileTree(folderPath, 10)
      return createSuccessResponse({ path: folderPath, tree })
    })
  }

  private registerReadDirectory(): void {
    registerHandler(IPC_CHANNELS.FILE.READ_DIRECTORY, IPCErrorCode.DIRECTORY_READ_ERROR, async (_, dirPath: string) => {
      const entries = await fs.readdir(dirPath, { withFileTypes: true })
      const result: DirectoryEntry[] = []
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue
        const fullPath = path.join(dirPath, entry.name)
        const stats = await fs.stat(fullPath)
        result.push({
          name: entry.name,
          path: fullPath,
          isDirectory: entry.isDirectory(),
          isFile: entry.isFile(),
          size: stats.size,
          lastModified: stats.mtimeMs,
        })
      }
      return result
    })
  }

  private registerCreate(): void {
    registerHandler(
      IPC_CHANNELS.FILE.CREATE,
      IPCErrorCode.FILE_CREATE_ERROR,
      async (_, { dirPath, fileName, type }: { dirPath: string; fileName: string; type: string }) => {
        const newPath = path.join(dirPath, fileName)
        // 目标已存在时必须拒绝：早先用 writeFile('') 直接覆盖同名文件，
        // 新建一个同名条目等于把用户原文件清空。
        try {
          await fs.access(newPath)
          return createErrorResponse(IPCErrorCode.FILE_CREATE_ERROR, translate('errors.targetExists', this.getLanguage(), { path: newPath }))
        } catch {
          // 不存在，继续创建
        }
        if (type === FILE_TYPES.DIRECTORY) {
          await fs.mkdir(newPath)
        } else {
          await fs.writeFile(newPath, '', 'utf-8')
        }
        return newPath
      },
    )
  }

  private registerDelete(): void {
    registerHandler(IPC_CHANNELS.FILE.DELETE, IPCErrorCode.FILE_DELETE_ERROR, async (_, filePath: string) => {
      // 自己删的路径（目录则含其子文件）的 unlink 不应再触发「外部删除」提示
      this.fileWatcher.markDeleted(filePath)
      const stats = await fs.stat(filePath)
      if (stats.isDirectory()) await fs.rm(filePath, { recursive: true })
      else await fs.unlink(filePath)
      return true
    })
  }

  private registerRename(): void {
    registerHandler(
      IPC_CHANNELS.FILE.RENAME,
      IPCErrorCode.FILE_RENAME_ERROR,
      async (_, { oldPath, newName }: { oldPath: string; newName: string }) => {
        const dir = path.dirname(oldPath)
        const newPath = path.join(dir, newName)
        this.fileWatcher.markDeleted(oldPath)
        await fs.rename(oldPath, newPath)
        return newPath
      },
    )
  }

  private registerMove(): void {
    registerHandler(
      IPC_CHANNELS.FILE.MOVE,
      IPCErrorCode.FILE_MOVE_ERROR,
      async (_, { sourcePath, targetDir }: { sourcePath: string; targetDir: string }) => {
        const fileName = path.basename(sourcePath)
        const targetPath = path.join(targetDir, fileName)
        try {
          await fs.access(targetPath)
          return createErrorResponse(IPCErrorCode.FILE_MOVE_ERROR, `File already exists: ${targetPath}`)
        } catch {
          // File doesn't exist, safe to proceed
        }
        this.fileWatcher.markDeleted(sourcePath)
        try {
          await fs.rename(sourcePath, targetPath)
        } catch {
          // 跨盘移动时 rename 失败，回退到复制+删除
          const content = await fs.readFile(sourcePath)
          await fs.writeFile(targetPath, content)
          await fs.unlink(sourcePath)
        }
        return createSuccessResponse(targetPath)
      },
    )
  }

  private registerCopy(): void {
    registerHandler(
      IPC_CHANNELS.FILE.COPY,
      IPCErrorCode.FILE_COPY_ERROR,
      async (_, { sourcePath, targetDir }: { sourcePath: string; targetDir: string }) => {
        const fileName = path.basename(sourcePath)
        const targetPath = path.join(targetDir, fileName)
        try {
          await fs.access(targetPath)
          return createErrorResponse(IPCErrorCode.FILE_COPY_ERROR, `File already exists: ${targetPath}`)
        } catch {
          // File doesn't exist, safe to proceed
        }
        const content = await fs.readFile(sourcePath)
        await fs.writeFile(targetPath, content)
        return createSuccessResponse(targetPath)
      },
    )
  }

  private registerShowInFolder(): void {
    registerHandler(IPC_CHANNELS.FILE.SHOW_IN_FOLDER, IPCErrorCode.UNKNOWN_ERROR, async (_, filePath: string) => {
      if (!filePath || typeof filePath !== 'string') {
        return createErrorResponse(IPCErrorCode.INVALID_PATH, 'Invalid file path')
      }
      const { shell } = await import('electron')
      shell.showItemInFolder(filePath)
      return true
    })
  }

  private registerGetDocumentsDirectory(): void {
    registerHandler(IPC_CHANNELS.FILE.GET_DOCUMENTS_DIRECTORY, IPCErrorCode.UNKNOWN_ERROR, async () => {
      return app.getPath('documents')
    })
  }

  private registerEnsureDirectory(): void {
    registerHandler(IPC_CHANNELS.FILE.ENSURE_DIRECTORY, IPCErrorCode.DIRECTORY_CREATE_ERROR, async (_, dirPath: string) => {
      if (!dirPath || typeof dirPath !== 'string') {
        return createErrorResponse(IPCErrorCode.INVALID_PATH, 'Invalid directory path')
      }
      await fs.mkdir(dirPath, { recursive: true })
      return true
    })
  }

  private registerExistsBatch(): void {
    registerHandler(IPC_CHANNELS.FILE.EXISTS_BATCH, IPCErrorCode.FILE_READ_ERROR, async (_, filePaths: string[]) => {
      if (!Array.isArray(filePaths)) {
        return createErrorResponse(IPCErrorCode.INVALID_PATH, 'Invalid arguments')
      }
      const results: Record<string, boolean> = {}
      await Promise.all(
        filePaths.map(async (fp) => {
          if (!fp || typeof fp !== 'string') {
            results[fp] = false
            return
          }
          try {
            await fs.access(fp)
            results[fp] = true
          } catch {
            results[fp] = false
          }
        }),
      )
      return results
    })
  }
}
