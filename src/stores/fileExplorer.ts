import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { FileTreeNodeType, DirectoryEntry } from '@/types'
import { FILE_TYPES } from '@electron-protocol/index'
import { AppEvents } from '@shared/types/appEvents'
import { useEventBusGateway } from '@adapters/gateways/EventBusGateway'
import { electronService } from '@/services/electron/ElectronService'

const eventBus = useEventBusGateway()

function emitFolderOpened(folderPath: string): void {
  eventBus.emit(AppEvents.FOLDER_OPENED, { folderPath })
}

export const useFileExplorerStore = defineStore('fileExplorer', () => {
  const currentFolder = ref<string | null>(null)
  const fileTree = ref<FileTreeNodeType[]>([])
  const isLoading = ref(false)
  const error = ref<string | null>(null)

  async function openFolder() {
    if (!electronService.isAvailable()) {
      error.value = 'Electron API not available'
      return null
    }

    try {
      const response = await electronService.openFolder()
      if (response && response.success && response.data) {
        currentFolder.value = response.data.path
        fileTree.value = response.data.tree as FileTreeNodeType[]
        
        emitFolderOpened(response.data.path)
        
        return response.data
      }
      return null
    } catch (e) {
      error.value = `Failed to open folder: ${e}`
      return null
    }
  }

  async function readDirectory(dirPath: string): Promise<FileTreeNodeType[]> {
    if (!electronService.isAvailable()) return []

    try {
      const response = await electronService.readDirectory(dirPath)
      if (!response || !response.success || !response.data) {
        return []
      }
      return response.data.map((entry: DirectoryEntry) => ({
        name: entry.name,
        path: entry.path,
        type: entry.isDirectory ? FILE_TYPES.DIRECTORY : FILE_TYPES.FILE,
        expanded: false,
        children: entry.isDirectory ? [] : undefined
      }))
    } catch (e) {
      return []
    }
  }

  async function openFile(filePath: string) {
    if (!electronService.isAvailable()) return null

    try {
      const response = await electronService.readFile(filePath)
      if (response && response.success && response.data !== undefined) {
        return response.data
      }
      return null
    } catch (e) {
      error.value = `Failed to open file: ${e}`
      return null
    }
  }

  async function saveFile(filePath: string, content: string) {
    if (!electronService.isAvailable()) return false

    try {
      const response = await electronService.saveFile(filePath, content)
      return response && response.success
    } catch (e) {
      error.value = `Failed to save file: ${e}`
      return false
    }
  }

  async function createFile(dirPath: string, fileName: string) {
    if (!electronService.isAvailable()) return null

    try {
      const response = await electronService.createFile(dirPath, fileName)
      if (response && response.success && response.data) {
        await refreshTree()
        return response.data
      }
      return null
    } catch (e) {
      error.value = `Failed to create file: ${e}`
      return null
    }
  }

  async function createDirectory(dirPath: string, dirName: string) {
    if (!electronService.isAvailable()) return null

    try {
      const response = await electronService.createDirectory(dirPath, dirName)
      if (response && response.success && response.data) {
        await refreshTree()
        return response.data
      }
      return null
    } catch (e) {
      error.value = `Failed to create directory: ${e}`
      return null
    }
  }

  async function deleteFile(filePath: string) {
    if (!electronService.isAvailable()) return false

    try {
      const response = await electronService.deleteFile(filePath)
      if (response && response.success) {
        await refreshTree()
        return true
      }
      return false
    } catch (e) {
      error.value = `Failed to delete file: ${e}`
      return false
    }
  }

  async function renameFile(oldPath: string, newName: string) {
    if (!electronService.isAvailable()) return null

    try {
      const response = await electronService.renameFile(oldPath, newName)
      if (response && response.success && response.data) {
        await refreshTree()
        return response.data
      }
      return null
    } catch (e) {
      error.value = `Failed to rename file: ${e}`
      return null
    }
  }

  /** 统一斜杠，避免对话来源不同导致的路径比较失败（Windows \ 与 / 混用）。 */
  function normalizePath(path: string): string {
    return path.replace(/\\/g, '/')
  }

  /** 刷新前记下已展开的目录，刷新后恢复，避免树被整体折叠。 */
  function collectExpandedPaths(nodes: FileTreeNodeType[], out: string[] = []): string[] {
    for (const node of nodes) {
      if (node.type === FILE_TYPES.DIRECTORY && node.expanded) {
        out.push(normalizePath(node.path))
        if (node.children?.length) collectExpandedPaths(node.children, out)
      }
    }
    return out
  }

  async function restoreExpandedPaths(nodes: FileTreeNodeType[], expanded: Set<string>): Promise<void> {
    for (const node of nodes) {
      if (node.type !== FILE_TYPES.DIRECTORY || !expanded.has(normalizePath(node.path))) continue
      node.expanded = true
      node.children = await readDirectory(node.path)
      await restoreExpandedPaths(node.children, expanded)
    }
  }

  /** 展开 targetPath 的所有上级目录（含自身为目录时），用于新建/重命名后定位。 */
  async function expandPath(targetPath: string): Promise<void> {
    if (!currentFolder.value) return

    const root = normalizePath(currentFolder.value)
    const target = normalizePath(targetPath)
    if (!target.startsWith(root)) return

    const segments = target.slice(root.length).split('/').filter(Boolean)
    let nodes = fileTree.value
    let currentPath = root

    for (const segment of segments) {
      currentPath = `${currentPath}/${segment}`
      const node = nodes.find((n) => normalizePath(n.path) === currentPath)
      if (!node) return
      if (node.type !== FILE_TYPES.DIRECTORY) return
      node.expanded = true
      if (!node.children || node.children.length === 0) {
        node.children = await readDirectory(node.path)
      }
      nodes = node.children ?? []
    }
  }

  async function refreshTree() {
    if (!currentFolder.value) {
      return
    }

    isLoading.value = true
    try {
      const expanded = new Set(collectExpandedPaths(fileTree.value))
      const tree = await readDirectory(currentFolder.value)
      await restoreExpandedPaths(tree, expanded)
      fileTree.value = tree
    } finally {
      isLoading.value = false
    }
  }

  async function openFolderByPath(folderPath: string) {
    if (!electronService.isAvailable()) {
      error.value = 'Electron API not available'
      return null
    }

    try {
      const tree = await readDirectory(folderPath)
      currentFolder.value = folderPath
      fileTree.value = tree
      
      emitFolderOpened(folderPath)
      
      return { path: folderPath, tree }
    } catch (e) {
      error.value = `Failed to open folder: ${e}`
      return null
    }
  }

  async function toggleFolder(node: FileTreeNodeType) {
    node.expanded = !node.expanded
    if (node.expanded && node.type === FILE_TYPES.DIRECTORY && (!node.children || node.children.length === 0)) {
      const children = await readDirectory(node.path)
      node.children = children
    }
  }

  return {
    currentFolder,
    fileTree,
    isLoading,
    error,
    openFolder,
    openFolderByPath,
    openFile,
    saveFile,
    createFile,
    createDirectory,
    deleteFile,
    renameFile,
    refreshTree,
    toggleFolder,
    expandPath,
    readDirectory
  }
})