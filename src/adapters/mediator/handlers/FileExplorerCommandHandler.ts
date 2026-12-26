import type { ICommandHandler } from '@core/domain/ports/IMediator'
import type { FileTreeNodeType } from '@/types'
import { useFileExplorerStore } from '@/stores/fileExplorer'
import { useTabsStore } from '@/stores/tabs'
import { extractTitleFromPath } from '@/utils/helpers'
import { toast } from '@/composables/useToast'
import { t } from '@/services/i18n'

/** 命令 payload 在中介者边界是动态的；按各 case 实际消费的字段声明 */
interface FileExplorerCommandParams {
  folderPath: string
  node: FileTreeNodeType
  dirPath: string
  fileName: string
  dirName: string
  filePath: string
  oldPath: string
  newName: string
}

export class FileExplorerCommandHandler {
  private store = useFileExplorerStore()

  async execute(payload?: unknown): Promise<unknown> {
    const { type, ...params } = payload as { type: string } & FileExplorerCommandParams
    switch (type) {
      case 'file:openFolder':
        return this.store.openFolder()
      case 'file:openFolderByPath':
        return this.store.openFolderByPath(params.folderPath)
      case 'file:refreshTree':
        return this.store.refreshTree()
      case 'file:toggleFolder':
        return this.store.toggleFolder(params.node)
      case 'file:createFile':
        return this.store.createFile(params.dirPath, params.fileName)
      case 'file:createDirectory':
        return this.store.createDirectory(params.dirPath, params.dirName)
      case 'file:deleteFile': {
        // 删除前先记下受影响的打开 tab：FileWatcher 会把「刚保存 2s 内」的
        // unlink 当自写噪声过滤掉，靠 watcher 通知会漏掉（tab 仍指向已删文件，
        // 保存时因 isDirty=false 直接返回，文件永远不会重建）。
        const result = await this.store.deleteFile(params.filePath)
        if (result) this.markTabsDeleted(params.filePath)
        return result
      }
      case 'file:renameFile': {
        const newPath = await this.store.renameFile(params.oldPath, params.newName)
        if (typeof newPath === 'string') this.syncTabsAfterRename(params.oldPath, newPath)
        return newPath
      }
      default:
        throw new Error(`Unknown fileExplorer command: ${type}`)
    }
  }

  /**
   * 删除磁盘文件/文件夹后处理已打开的 tab：保留内容，标脏让用户可保存重建，
   * 与外部删除（FileWatcher）的语义保持一致。
   */
  private markTabsDeleted(deletedPath: string): void {
    const tabsStore = useTabsStore()
    const sep = deletedPath.includes('\\') ? '\\' : '/'
    const affected = tabsStore.getAllTabs().filter((tab) => {
      const path = tab.filePath
      if (!path) return false
      return path === deletedPath || path.startsWith(deletedPath + sep)
    })
    for (const tab of affected) {
      tabsStore.markDirty(tab.id)
      toast.warning(t('explorer.deletedWarning', { title: tab.title }))
    }
  }

  /**
   * 磁盘重命名后同步已打开 tab 的 filePath/title。
   * 不同步的话：tab 仍指向旧路径，保存会在旧位置重建文件，
   * 且旧路径的 watcher deleted 事件会把 tab 误标脏。
   */
  private syncTabsAfterRename(oldPath: string, newPath: string): void {
    const tabsStore = useTabsStore()
    for (const tab of tabsStore.getAllTabs()) {
      const path = tab.filePath
      if (!path) continue
      if (path === oldPath) {
        tabsStore.updateTab(tab.id, {
          filePath: newPath,
          title: extractTitleFromPath(newPath),
        })
        continue
      }
      // 文件夹重命名：子文件路径整体替换前缀
      const sep = oldPath.includes('\\') ? '\\' : '/'
      if (path.startsWith(oldPath + sep)) {
        tabsStore.updateTab(tab.id, { filePath: newPath + path.slice(oldPath.length) })
      }
    }
  }
}
