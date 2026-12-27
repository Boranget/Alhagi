<template>
  <div
    v-if="visible"
    class="command-palette"
    @keydown.escape="close()"
  >
    <div
      class="command-palette-overlay"
      @click="close()"
    />
    <div class="command-palette-container">
      <div class="command-palette-header">
        <input
          ref="searchInput"
          v-model="searchQuery"
          type="text"
          :placeholder="t('commandPalette.placeholder')"
          class="command-palette-input"
          @keydown.enter.prevent="executeSelected"
          @keydown.down.prevent="selectNext"
          @keydown.up.prevent="selectPrevious"
        >
      </div>
      <div
        ref="resultsContainer"
        class="command-palette-results"
      >
        <div
          v-for="group in filteredGroups"
          :key="group.category"
          class="command-group"
        >
          <div class="command-group-header">
            {{ getCategoryLabel(group.category) }}
          </div>
          <div
            v-for="command in group.commands"
            :key="command.id"
            class="command-item"
            :class="{ selected: isSelected(command.id) }"
            @click="executeCommandHandler(command.id)"
            @mouseenter="selectedId = command.id"
          >
            <span class="command-label">{{ t(command.label) }}</span>
            <span
              v-if="getShortcut(command.id)"
              class="command-shortcut"
            >
              {{ getShortcut(command.id) }}
            </span>
          </div>
        </div>
        <div
          v-if="filteredCommands.length === 0"
          class="no-results"
        >
          <p>{{ t('commandPalette.noResults') }}</p>
        </div>
      </div>
      <div class="command-palette-footer">
        <span class="hint">{{ t('commandPalette.navHint') }}</span>
        <span class="hint">{{ t('commandPalette.enterHint') }}</span>
        <span class="hint">{{ t('commandPalette.escHint') }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick } from 'vue'
import { executeCommand, getCommand } from '@/commands'
import { COMMANDS, CATEGORY_LABELS } from '@/commands/registry'
import { formatKeybinding } from '@/commands/types'
import { t } from '@/services/i18n'
import { getEditorServiceGateway } from '@adapters/gateways/EditorServiceGateway'
import type { CommandCategory } from '@/commands/types'

const props = defineProps<{
  visible: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
}>()

const searchInput = ref<HTMLInputElement>()
const searchQuery = ref('')
const selectedId = ref<string>('')
const resultsContainer = ref<HTMLElement>()

// 获取平台
function getPlatform(): 'macOS' | 'windows' | 'linux' {
  if (navigator.platform.toLowerCase().includes('mac')) return 'macOS'
  if (navigator.platform.toLowerCase().includes('win')) return 'windows'
  return 'linux'
}

// 过滤命令
const filteredCommands = computed(() => {
  const query = searchQuery.value.toLowerCase().trim()
  if (!query) {
    return COMMANDS.filter(cmd => !cmd.hidden)
  }

  return COMMANDS.filter(cmd => {
    if (cmd.hidden) return false

    // label 与 description 现已是 i18n key，必须先翻译再搜索，
    // 否则用户用中文/英文输入框查不到任何命令
    const labelMatch = t(cmd.label).toLowerCase().includes(query)
    const idMatch = cmd.id.toLowerCase().includes(query)
    const descMatch = cmd.description ? t(cmd.description).toLowerCase().includes(query) : false
    const shortcutMatch = getShortcut(cmd.id)?.toLowerCase().includes(query)

    return labelMatch || idMatch || descMatch || shortcutMatch
  })
})

// 按类别分组（返回数组以便模板稳定遍历，避免 Map 在 v-for 中的歧义）
const filteredGroups = computed(() => {
  const groups = new Map<CommandCategory, typeof COMMANDS>()

  for (const cmd of filteredCommands.value) {
    if (!groups.has(cmd.category)) {
      groups.set(cmd.category, [])
    }
    groups.get(cmd.category)!.push(cmd)
  }

  return Array.from(groups.entries()).map(([category, commands]) => ({
    category,
    commands,
  }))
})

// 获取类别标签
function getCategoryLabel(category: CommandCategory): string {
  return t(CATEGORY_LABELS[category])
}

// 获取快捷键
function getShortcut(commandId: string): string | undefined {
  const command = getCommand(commandId)
  if (!command?.keybinding) return undefined
  return formatKeybinding(command.keybinding, getPlatform())
}

// 检查是否选中
function isSelected(commandId: string): boolean {
  return selectedId.value === commandId
}

// 选中下一个
function selectNext() {
  const commands = filteredCommands.value
  if (commands.length === 0) return

  const currentIndex = commands.findIndex(c => c.id === selectedId.value)
  const nextIndex = currentIndex < commands.length - 1 ? currentIndex + 1 : 0
  selectedId.value = commands[nextIndex].id
  scrollToSelected()
}

// 选中上一个
function selectPrevious() {
  const commands = filteredCommands.value
  if (commands.length === 0) return

  const currentIndex = commands.findIndex(c => c.id === selectedId.value)
  const prevIndex = currentIndex > 0 ? currentIndex - 1 : commands.length - 1
  selectedId.value = commands[prevIndex].id
  scrollToSelected()
}

// 滚动到选中项
function scrollToSelected() {
  nextTick(() => {
    const container = resultsContainer.value
    const selected = container?.querySelector('.command-item.selected')
    if (selected) {
      selected.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  })
}

// 执行选中的命令
function executeSelected() {
  // 关闭统一由 executeCommandHandler 在成功后完成，避免重复 emit close
  if (selectedId.value) {
    executeCommandHandler(selectedId.value)
  }
}

// 执行命令
async function executeCommandHandler(commandId: string) {
  // 先关闭面板再执行：导出等命令会打开 Input/Select/Confirm 对话框，
  // 面板 overlay 的 z-index(9999) 高于对话框(1000)，若等执行结果再关，
  // 对话框会被盖住且无法点击（用户只能看到卡住的面板）。
  close(false)
  await executeCommand(commandId)
}

// 关闭。restoreFocus=false 用于「执行命令」路径：随后可能弹出对话框，
// 由对话框自行管理焦点，避免这里把焦点抢回编辑器。
function close(restoreFocus = true) {
  searchQuery.value = ''
  selectedId.value = ''
  emit('close')
  if (restoreFocus) {
    // Esc 取消后焦点会落回 body，用户接着打字会被丢弃，把焦点还给编辑器。
    requestAnimationFrame(() => getEditorServiceGateway().focus())
  }
}

// 过滤结果变化后，选中项必须仍落在可见列表内。
// 否则用户输入关键词过滤后按回车，执行的会是过滤前那条已经看不见的命令
// （曾导致「输入『侧边栏』却新建了文件」）。sync 保证同一帧内回车用的是新选中项。
watch(filteredCommands, (list) => {
  if (list.length === 0) {
    selectedId.value = ''
    return
  }
  if (!list.some(cmd => cmd.id === selectedId.value)) {
    selectedId.value = list[0].id
  }
}, { flush: 'sync' })

// 监听显示状态
watch(() => props.visible, (visible) => {
  if (visible) {
    nextTick(() => {
      searchInput.value?.focus()
      if (filteredCommands.value.length > 0) {
        selectedId.value = filteredCommands.value[0].id
      }
    })
  }
})

</script>

<style scoped>
.command-palette {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding-top: 100px;
}

.command-palette-overlay {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(4px);
}

.command-palette-container {
  position: relative;
  width: 90%;
  max-width: 600px;
  background: var(--bg-primary, #1e1e1e);
  border-radius: 8px;
  box-shadow: 0 16px 70px rgba(0, 0, 0, 0.5);
  overflow: hidden;
  max-height: 70vh;
  display: flex;
  flex-direction: column;
}

.command-palette-header {
  padding: 16px;
  border-bottom: 1px solid var(--border-color, #3a3a3a);
}

.command-palette-input {
  width: 100%;
  padding: 12px 16px;
  font-size: 16px;
  border: none;
  background: var(--bg-secondary, #252526);
  color: var(--text-primary, #cccccc);
  border-radius: 4px;
  outline: none;
}

.command-palette-input:focus {
  box-shadow: 0 0 0 2px var(--accent-color, #007acc);
}

.command-palette-input::placeholder {
  color: var(--text-secondary, #808080);
}

.command-palette-results {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
}

.command-group {
  margin-bottom: 16px;
}

.command-group:last-child {
  margin-bottom: 0;
}

.command-group-header {
  padding: 8px 12px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary, #808080);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.command-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 12px;
  border-radius: 4px;
  cursor: pointer;
  transition: background-color 0.15s;
}

.command-item:hover,
.command-item.selected {
  background: var(--bg-hover, #2a2d2e);
}

.command-item.selected {
  background: var(--accent-color, #007acc);
  color: var(--on-primary, #fff);
}

.command-label {
  font-size: 14px;
}

.command-shortcut {
  font-size: 12px;
  color: var(--text-secondary, #808080);
  font-family: monospace;
  padding: 2px 6px;
  background: var(--bg-tertiary, #333333);
  border-radius: 3px;
}

.command-item.selected .command-shortcut {
  background: rgba(0, 0, 0, 0.22);
  color: var(--on-primary, #fff);
}

[data-theme="dark"] .command-item.selected .command-shortcut,
.dark .command-item.selected .command-shortcut {
  background: rgba(255, 255, 255, 0.32);
}

.no-results {
  text-align: center;
  padding: 32px;
  color: var(--text-secondary, #808080);
}

.command-palette-footer {
  padding: 12px 16px;
  border-top: 1px solid var(--border-color, #3a3a3a);
  display: flex;
  gap: 16px;
  justify-content: center;
}

.hint {
  font-size: 12px;
  color: var(--text-secondary, #808080);
  font-family: monospace;
}
</style>
