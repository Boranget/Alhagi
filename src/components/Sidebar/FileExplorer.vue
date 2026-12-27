<template>
  <div class="file-explorer-root">
    <div class="file-explorer">
      <ExplorerHeader
        @new-file="handleNewFile"
        @new-folder="handleNewFolder"
        @refresh="handleRefresh"
        @open-folder="openFolder"
      />
      <div
        v-if="currentFolder"
        class="file-tree"
      >
        <FileTreeNode
          v-for="node in fileTree"
          :key="node.path"
          :node="node"
          :depth="0"
          @select="handleSelect"
          @contextmenu="handleContextMenu"
          @toggle="handleToggle"
        />
      </div>
      <div
        v-else
        class="empty-state"
      >
        <p>{{ t('sidebar.clickToStart') }}</p>
      </div>

      <div
        v-if="contextMenu.show"
        class="context-menu"
        :style="{ left: contextMenu.x + 'px', top: contextMenu.y + 'px' }"
      >
        <div
          v-for="item in contextMenuItems"
          :key="item.id"
          class="context-menu-item"
          @click="handleContextMenuAction(item.id)"
        >
          <Icon
            :name="item.icon"
            size="sm"
          />
          <span>{{ item.label }}</span>
        </div>
      </div>

      <div
        v-if="newItemDialog.show"
        class="dialog-overlay"
        @click.self="closeNewItemDialog"
      >
        <div class="dialog">
          <div class="dialog-header">
            {{ newItemDialog.isFolder ? t('common.newFolder') : t('common.newFile') }}
          </div>
          <div class="dialog-body">
            <input
              ref="newItemInput"
              v-model="newItemDialog.name"
              type="text"
              :placeholder="t('explorer.namePlaceholder')"
              @keydown.enter.prevent="confirmNewItem"
              @keydown.escape.prevent="closeNewItemDialog"
            >
          </div>
          <div class="dialog-footer">
            <button
              class="btn btn-secondary"
              @click="closeNewItemDialog"
            >
              {{ t('common.cancel') }}
            </button>
            <button
              class="btn btn-primary"
              @click="confirmNewItem"
            >
              {{ t('common.confirm') }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, nextTick, onMounted, onUnmounted, computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useFileExplorerStore } from '@/stores/fileExplorer'
import { useTabsStore } from '@/stores/tabs'
import { getMediator } from '@adapters/mediator'
import { FileExplorerCommands, TabCommands } from '@adapters/mediator/commands'
import FileTreeNode from './FileTreeNode.vue'
import { extractTitleFromPath, getDirname } from '@/utils/helpers'
import { FILE_TYPES } from '@electron-protocol/index'
import { detectDescriptor } from '@/fileTypes'
import type { FileTreeNodeType } from '@/types'
import { t } from '@/services/i18n'
import { Icon } from '@/components/Icons'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { useInputDialog } from '@/composables/useInputDialog'
import ExplorerHeader from './ExplorerHeader.vue'
import { useTabActions } from '@/composables/useTabActions'
import { useToast } from '@/composables/useToast'

const fileStore = useFileExplorerStore()
const tabsStore = useTabsStore()
const { currentFolder, fileTree } = storeToRefs(fileStore)
const { tabs } = storeToRefs(tabsStore)
const mediator = getMediator()
const { confirm } = useConfirmDialog()
const inputDialog = useInputDialog()
const { createTab } = useTabActions()
const toast = useToast()
const newItemInput = ref<HTMLInputElement | null>(null)

interface ContextMenu {
  show: boolean
  x: number
  y: number
  node: FileTreeNodeType | null
}

interface ContextMenuItem {
  id: string
  label: string
  icon: string
}

interface NewItemDialog {
  show: boolean
  isFolder: boolean
  name: string
  targetNode: FileTreeNodeType | null
}

const contextMenu = ref<ContextMenu>({
  show: false,
  x: 0,
  y: 0,
  node: null
})

const newItemDialog = ref<NewItemDialog>({
  show: false,
  isFolder: false,
  name: '',
  targetNode: null
})

// 菜单文案在 computed 里求值：语言切换后右键菜单立即更新。
const contextMenuItems = computed<ContextMenuItem[]>(() => {
  const base: ContextMenuItem[] = [
    { id: 'new-file', label: t('common.newFile'), icon: 'file' },
    { id: 'new-folder', label: t('common.newFolder'), icon: 'folder' },
    { id: 'rename', label: t('common.rename'), icon: 'edit' },
    { id: 'delete', label: t('common.delete'), icon: 'trash' },
    { id: 'copy-path', label: t('explorer.copyPath'), icon: 'copy' },
    { id: 'open-in-explorer', label: t('explorer.showInExplorer'), icon: 'folder' }
  ]
  if (!contextMenu.value.node) return base
  if (contextMenu.value.node.type === 'file') {
    const result = [...base]
    const renameIndex = result.findIndex(item => item.id === 'rename')
    if (renameIndex !== -1) {
      result.splice(renameIndex + 1, 0,
        { id: 'move-to', label: t('explorer.moveTo'), icon: 'folder' },
        { id: 'copy-to', label: t('explorer.copyTo'), icon: 'copy' }
      )
    }
    return result
  }
  return base
})

async function openFolder() {
  const result = await mediator.send({ type: FileExplorerCommands.OPEN_FOLDER })
  if (result) {
    await mediator.send({ type: FileExplorerCommands.REFRESH_TREE })
  }
}

async function handleSelect(node: FileTreeNodeType) {
  if (node.type !== 'file') return

  // 首先检查文件是否已在其他窗口打开
  if (window.electronAPI) {
    const checkResult = await window.electronAPI.checkFileOpen(node.path)
    if (checkResult.success && checkResult.data && checkResult.data.windowId !== null) {
      await window.electronAPI.focusWindow(checkResult.data.windowId, node.path)
      return
    }
  }

  // 已经在本窗口打开了 → 切到那个 tab
  const existingTab = Array.from(tabs.value.values()).find(tab => tab.filePath === node.path)
  if (existingTab) {
    mediator.send({ type: TabCommands.SWITCH, payload: { tabId: existingTab.id } })
    return
  }

  // 按 descriptor.loadStrategy 分流：
  //   utf8 → readFile (UTF-8) 灌 tab.content（markdown / text）
  //   none → 不读，content 留空（image/unsupported；image viewer 自取 binary）
  const descriptor = detectDescriptor(node.path)
  let content = ''

  if (descriptor.loadStrategy === 'utf8' && window.electronAPI) {
    try {
      const response = await window.electronAPI.readFile(node.path)
      if (response?.success && response.data !== undefined) {
        content = response.data
      } else {
        return // 读失败，不创建 tab
      }
    } catch {
      return
    }
  }

  await createTab({
    filePath: node.path,
    content,
    title: extractTitleFromPath(node.path),
    fileType: descriptor.id,
  })
}

function handleContextMenu(event: MouseEvent, node: FileTreeNodeType) {
  event.preventDefault()
  contextMenu.value = {
    show: true,
    x: event.clientX,
    y: event.clientY,
    node
  }
}

function handleToggle(node: FileTreeNodeType) {
  if (node.type === 'directory') {
    mediator.send({ type: FileExplorerCommands.TOGGLE_FOLDER, payload: { node } })
  }
}

function handleGlobalClick() {
  if (contextMenu.value.show) {
    contextMenu.value.show = false
  }
}

function handleContextMenuAction(action: string) {
  const node = contextMenu.value.node
  contextMenu.value.show = false

  switch (action) {
    case 'new-file':
      openNewItemDialog(false, node)
      break
    case 'new-folder':
      openNewItemDialog(true, node)
      break
    case 'rename':
      handleRename(node)
      break
    case 'move-to':
      handleMoveTo(node)
      break
    case 'copy-to':
      handleCopyTo(node)
      break
    case 'delete':
      handleDelete(node)
      break
    case 'copy-path':
      if (node) {
        navigator.clipboard.writeText(node.path)
      }
      break
    case 'open-in-explorer':
      handleOpenInExplorer(node)
      break
  }
}

async function handleMoveTo(node: FileTreeNodeType | null) {
  if (!node || !window.electronAPI) return
  
  const result = await window.electronAPI.selectDirectory()
  if (result.success && result.data) {
    const targetDir = result.data
    const sourcePath = node.type === 'file' ? node.path : null
    
    if (!sourcePath) {
      return
    }
    
    const moveResult = await window.electronAPI.moveFile(sourcePath, targetDir)
    if (moveResult.success && moveResult.data) {
      await mediator.send({ type: FileExplorerCommands.REFRESH_TREE })
      
      const existingTab = Array.from(tabs.value.values()).find(tab => tab.filePath === sourcePath)
      if (existingTab) {
        tabsStore.updateTab(existingTab.id, { filePath: moveResult.data })
      }
      await fileStore.expandPath(moveResult.data)
    } else {
      toast.error(t('explorer.moveFailed'))
    }
  }
}

async function handleCopyTo(node: FileTreeNodeType | null) {
  if (!node || !window.electronAPI) return
  
  const result = await window.electronAPI.selectDirectory()
  if (result.success && result.data) {
    const targetDir = result.data
    const sourcePath = node.type === 'file' ? node.path : null
    
    if (!sourcePath) {
      return
    }
    
    const copyResult = await window.electronAPI.copyFile(sourcePath, targetDir)
    if (copyResult.success && copyResult.data) {
      await mediator.send({ type: FileExplorerCommands.REFRESH_TREE })
      await fileStore.expandPath(copyResult.data)
    } else {
      toast.error(t('explorer.copyFailed'))
    }
  }
}

function openNewItemDialog(isFolder: boolean, targetNode: FileTreeNodeType | null) {
  // 没打开文件夹、也不是对某个节点操作时，parentPath 会是空串，
  // 主进程会把它解析成应用当前工作目录——即静默在程序目录里建文件。
  if (!currentFolder.value && !targetNode) {
    toast.warning(t(isFolder ? 'explorer.openFolderFirstFolder' : 'explorer.openFolderFirstFile'))
    return
  }

  newItemDialog.value = {
    show: true,
    isFolder,
    name: '',
    targetNode
  }

  nextTick(() => {
    newItemInput.value?.focus()
  })
}

function closeNewItemDialog() {
  newItemDialog.value = {
    show: false,
    isFolder: false,
    name: '',
    targetNode: null
  }
}

async function confirmNewItem() {
  const { isFolder, name, targetNode } = newItemDialog.value
  
  if (!name.trim()) {
    return
  }

  let parentPath = currentFolder.value || ''
  if (targetNode) {
    if (targetNode.type === 'directory') {
      parentPath = targetNode.path
    } else {
      parentPath = getDirname(targetNode.path)
    }
  }

  if (!parentPath) {
    toast.error(t('explorer.noTargetDir'))
    closeNewItemDialog()
    return
  }

  const finalName = isFolder ? name : (name.endsWith('.md') ? name : name + '.md')

  if (isFolder) {
    const created = await mediator.send({ type: FileExplorerCommands.CREATE_DIRECTORY, payload: { dirPath: parentPath, dirName: name } }) as string | null
    if (created) {
      // 新建后目标文件夹可能是折叠的/父级未展开：展开并让新目录可见
      await fileStore.expandPath(created)
    } else {
      // 保留对话框和已输入的名字，方便用户改个名字重试
      toast.error(t('explorer.newFolderFailed'))
      return
    }
  } else {
    const created = await mediator.send({ type: FileExplorerCommands.CREATE_FILE, payload: { dirPath: parentPath, fileName: finalName } }) as string | null
    if (created) {
      await fileStore.expandPath(created)
      // 新建的文件通常就是要编辑它：直接打开
      await handleSelect({ name: finalName, path: created, type: FILE_TYPES.FILE, expanded: false } as FileTreeNodeType)
    } else {
      toast.error(t('explorer.newFileFailed'))
      return
    }
  }

  closeNewItemDialog()
}

function handleNewFile() {
  openNewItemDialog(false, null)
}

function handleNewFolder() {
  openNewItemDialog(true, null)
}

async function handleRename(node: FileTreeNodeType | null) {
  if (!node) return

  const newName = await inputDialog.prompt({
    title: t('common.rename'),
    defaultValue: node.name,
  })
  if (!newName || newName === node.name) return

  const renamedPath = await mediator.send({ type: FileExplorerCommands.RENAME_FILE, payload: { oldPath: node.path, newName } }) as string | null
  if (renamedPath) {
    await fileStore.expandPath(renamedPath)
  } else {
    toast.error(t('explorer.renameFailed'))
  }
}

async function handleDelete(node: FileTreeNodeType | null) {
  if (!node) return

  const ok = await confirm({
    title: t('common.delete'),
    message: t(node.type === 'directory' ? 'explorer.deleteFolderConfirm' : 'explorer.deleteFileConfirm', { name: node.name }),
    confirmText: t('common.delete'),
    cancelText: t('common.cancel'),
    danger: true,
  })

  if (ok) {
    await mediator.send({ type: FileExplorerCommands.DELETE_FILE, payload: { filePath: node.path } })
  }
}

async function handleOpenInExplorer(node: FileTreeNodeType | null) {
  if (!node || !window.electronAPI) return
  try {
    await window.electronAPI.showInFolder(node.path)
  } catch {
    // 忽略显示错误
  }
}

async function handleRefresh() {
  await mediator.send({ type: FileExplorerCommands.REFRESH_TREE })
}

onMounted(() => {
  document.addEventListener('click', handleGlobalClick)
  if (currentFolder.value) {
    mediator.send({ type: FileExplorerCommands.REFRESH_TREE })
  }
})

onUnmounted(() => {
  document.removeEventListener('click', handleGlobalClick)
})
</script>

<style scoped lang="scss">
.file-explorer-root {
  display: contents;
}

.file-explorer {
  display: flex;
  flex-direction: column;
  height: 100%;
  position: relative;
}

.file-tree {
  flex: 1;
  overflow: auto;
  padding: 8px;
}

.empty-state {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-secondary);
  font-size: 13px;
  text-align: center;
  padding: 20px;
}

.context-menu {
  position: fixed;
  background: var(--sidebar-bg);
  border: 1px solid var(--border-color);
  border-radius: 4px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
  z-index: 1000;
  min-width: 180px;
}

.context-menu-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  cursor: pointer;
  font-size: 12px;
  color: var(--text-primary);
  transition: background 0.15s;

  &:hover {
    background: var(--sidebar-hover-bg);
  }

  &:first-child {
    border-radius: 4px 4px 0 0;
  }

  &:last-child {
    border-radius: 0 0 4px 4px;
  }
}

.dialog-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.dialog {
  background: var(--sidebar-bg);
  border-radius: 8px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
  min-width: 300px;
}

.dialog-header {
  padding: 12px 16px;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
  border-bottom: 1px solid var(--border-color);
}

.dialog-body {
  padding: 16px;

  input {
    width: 100%;
    padding: 8px 12px;
    border: 1px solid var(--border-color);
    border-radius: 4px;
    background: var(--input-bg);
    color: var(--text-primary);
    font-size: 13px;

    &:focus {
      outline: none;
      border-color: var(--primary-color);
    }
  }
}

.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 16px;
  border-top: 1px solid var(--border-color);
}

.btn {
  padding: 6px 16px;
  border: none;
  border-radius: 4px;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-primary {
  background: var(--primary-color);
  color: var(--on-primary);

  &:hover {
    opacity: 0.9;
  }
}

.btn-secondary {
  background: var(--sidebar-hover-bg);
  color: var(--text-primary);

  &:hover {
    background: var(--border-color);
  }
}
</style>
