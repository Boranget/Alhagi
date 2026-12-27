<template>
  <div
    class="keyboard-settings-overlay"
    tabindex="-1"
    @click="close"
    @keyup.esc="close"
  >
    <div
      class="keyboard-settings-panel"
      @click.stop
    >
      <div class="settings-header">
        <h2>{{ t('keyboardSettings.title') }}</h2>
        <button
          class="close-btn"
          @click="close"
        >
          ✕
        </button>
      </div>

      <div class="settings-content">
        <KeybindingSearchBox v-model="searchQuery" />

        <div class="keybindings-list">
          <div
            v-for="category in filteredCategories"
            :key="category.id"
            class="category-section"
          >
            <h3>{{ category.label }}</h3>
            <KeybindingItem
              v-for="cmd in category.commands"
              :key="cmd.id"
              :description="cmd.description ? t(cmd.description) : t(cmd.label)"
              :display-key="getKeybindingDisplay(cmd.id) || t('keyboardSettings.unassigned')"
              :is-recording="recordingFor === cmd.id"
              :is-modified="isModified(cmd.id)"
              @record="startRecording(cmd.id)"
              @reset="resetBinding(cmd.id)"
            />
          </div>
        </div>

        <KeybindingFooter
          ref="footerRef"
          @reset-all="resetAll"
          @export="handleExportKeybindings"
          @import="triggerImport"
          @import-file="handleImportKeybindings"
          @save="saveAndClose"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { COMMANDS, CATEGORY_LABELS, getPlatformKeybinding } from '@/commands/registry'
import { formatKeybinding, getPlatform } from '@/commands/types'
import { t } from '@/services/i18n'
import type { Keybinding, CommandCategory } from '@/commands/types'
import { getKeybindingManager } from '@/commands/keybinding'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { useToast } from '@/composables/useToast'
import KeybindingItem from './KeybindingItem.vue'
import KeybindingSearchBox from './KeybindingSearchBox.vue'
import KeybindingFooter from './KeybindingFooter.vue'

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'save'): void
}>()

const { confirm } = useConfirmDialog()
const toast = useToast()
const searchQuery = ref('')
const recordingFor = ref<string | null>(null)
const footerRef = ref<InstanceType<typeof KeybindingFooter> | null>(null)

// 用户自定义快捷键覆盖（key = commandId, value = Keybinding）
const customKeybindings = ref<Record<string, Keybinding>>({})

// 所有带快捷键的命令，按类别分组
const categories = computed(() => {
  const categoryMap = new Map<CommandCategory, typeof COMMANDS extends Array<infer T> ? T[] : never>()

  for (const cmd of COMMANDS) {
    if (cmd.hidden) continue
    if (!cmd.keybinding && !customKeybindings.value[cmd.id]) continue

    if (!categoryMap.has(cmd.category)) {
      categoryMap.set(cmd.category, [])
    }
    categoryMap.get(cmd.category)!.push(cmd)
  }

  return Array.from(categoryMap.entries()).map(([catId, commands]) => ({
    id: catId,
    label: t(CATEGORY_LABELS[catId]),
    commands,
  }))
})

const filteredCategories = computed(() => {
  if (!searchQuery.value) {
    return categories.value
  }

  const query = searchQuery.value.toLowerCase()
  return categories.value
    .map(cat => ({
      ...cat,
      commands: cat.commands.filter(cmd =>
        // cmd.label / description 已是 i18n key，搜索按翻译后字符串匹配
        (cmd.description ? t(cmd.description) : t(cmd.label)).toLowerCase().includes(query) ||
        t(cmd.label).toLowerCase().includes(query) ||
        cmd.id.toLowerCase().includes(query) ||
        getKeybindingDisplay(cmd.id)?.toLowerCase().includes(query)
      )
    }))
    .filter(cat => cat.commands.length > 0)
})

function getKeybindingDisplay(commandId: string): string | null {
  const platform = getPlatform()
  // 优先使用自定义快捷键
  const custom = customKeybindings.value[commandId]
  if (custom) {
    return formatKeybinding(custom, platform)
  }
  // 回退到平台特定（或默认）快捷键
  const cmd = COMMANDS.find(c => c.id === commandId)
  if (!cmd) return null
  const binding = getPlatformKeybinding(cmd)
  if (binding) {
    return formatKeybinding(binding, platform)
  }
  return null
}

function isModified(commandId: string): boolean {
  return commandId in customKeybindings.value
}

function startRecording(commandId: string) {
  recordingFor.value = commandId
}

function handleKeydown(e: KeyboardEvent) {
  if (recordingFor.value) {
    e.preventDefault()
    e.stopPropagation()

    if (e.key === 'Escape') {
      recordingFor.value = null
      return
    }

    // 忽略纯修饰键，等待真正的按键
    const modifierKeys = ['Control', 'Shift', 'Alt', 'Meta', 'OS', 'CapsLock']
    if (modifierKeys.includes(e.key)) {
      return
    }

    const newBinding: Keybinding = {
      key: e.key.toLowerCase(),
      modifiers: {
        ctrl: e.ctrlKey,
        alt: e.altKey,
        shift: e.shiftKey,
        meta: e.metaKey,
      }
    }

    customKeybindings.value[recordingFor.value] = newBinding
    recordingFor.value = null
  }
}

function resetBinding(commandId: string) {
  delete customKeybindings.value[commandId]
  // 触发响应式更新
  customKeybindings.value = { ...customKeybindings.value }
}

async function resetAll() {
  const ok = await confirm({
    title: t('keyboardSettings.resetTitle'),
    message: t('keyboardSettings.resetMessage'),
    confirmText: t('keyboardSettings.reset'),
    cancelText: t('common.cancel'),
    danger: true,
  })

  if (ok) {
    customKeybindings.value = {}
  }
}

function handleExportKeybindings() {
  const data = {
    version: 1,
    keybindings: customKeybindings.value,
  }
  const json = JSON.stringify(data, null, 2)
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'alhagi-keybindings.json'
  a.click()
  URL.revokeObjectURL(url)
}

function triggerImport() {
  footerRef.value?.triggerImport()
}

function handleImportKeybindings(e: Event) {
  const target = e.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return

  const reader = new FileReader()
  reader.onload = (event) => {
    try {
      const json = event.target?.result as string
      const data = JSON.parse(json)
      // 兼容旧格式和新格式
      if (data.version === 1 && data.keybindings) {
        customKeybindings.value = data.keybindings
      } else if (typeof data === 'object' && !data.version) {
        // 旧 useKeybindings 格式转换
        const converted: Record<string, Keybinding> = {}
        for (const val of Object.values(data)) {
          const entry = val as { action?: string; key?: string; modifiers?: Keybinding['modifiers'] }
          if (entry.action && entry.key) {
            converted[entry.action] = {
              key: entry.key,
              modifiers: entry.modifiers || {},
            }
          }
        }
        customKeybindings.value = converted
      }
      toast.success(t('keyboardSettings.importSuccess'))
    } catch {
      toast.error(t('keyboardSettings.importFailed'))
    }
  }
  reader.readAsText(file)
  target.value = ''
}

function saveAndClose() {
  // 保存自定义快捷键到 localStorage
  localStorage.setItem('alhagi-custom-keybindings', JSON.stringify(customKeybindings.value))
  // 将自定义快捷键应用到 KeybindingManager
  applyCustomKeybindings()
  // 注：自定义快捷键自有 localStorage 通道，与偏好系统解耦，不需要走 prefsStore。
  emit('save')
  close()
}

function close() {
  emit('close')
}

// 将自定义快捷键应用到命令系统
function applyCustomKeybindings() {
  const manager = getKeybindingManager()
  manager.setCustomKeybindings(customKeybindings.value)
}

// 从 localStorage 加载自定义快捷键
function loadCustomKeybindings() {
  const saved = localStorage.getItem('alhagi-custom-keybindings')
  if (saved) {
    try {
      const parsed = JSON.parse(saved)
      if (typeof parsed === 'object') {
        customKeybindings.value = parsed
        applyCustomKeybindings()
      }
    } catch {
      // 静默忽略无效 JSON
    }
  }
}

onMounted(() => {
  document.addEventListener('keydown', handleKeydown)
  loadCustomKeybindings()
})

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
})
</script>

<style scoped lang="scss">
.keyboard-settings-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1100;
  animation: fadeIn 0.2s ease;
}

.keyboard-settings-panel {
  background: var(--panel-bg);
  border-radius: 8px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
  width: 800px;
  max-width: 90vw;
  height: 600px;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--border-color);
}

.settings-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 20px;
  border-bottom: 1px solid var(--border-color);

  h2 {
    margin: 0;
    font-size: 18px;
    color: var(--text-primary);
  }

  .close-btn {
    border: none;
    background: transparent;
    font-size: 20px;
    color: var(--text-secondary);
    cursor: pointer;
    padding: 4px 8px;
    border-radius: 4px;
    transition: all 0.15s;

    &:hover {
      background: var(--panel-hover-bg);
    }
  }
}

.settings-content {
  display: flex;
  flex-direction: column;
  flex: 1;
  overflow: hidden;
}

.keybindings-list {
  flex: 1;
  overflow-y: auto;
  padding: 12px 20px;
}

.category-section {
  margin-bottom: 20px;

  h3 {
    font-size: 13px;
    font-weight: 600;
    color: var(--text-secondary);
    margin: 0 0 10px 0;
    text-transform: uppercase;
  }
}

.keybinding-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 12px;
  margin-bottom: 6px;
  background: var(--panel-hover-bg);
  border-radius: 6px;
  transition: all 0.15s;

  &:hover {
    background: var(--sidebar-hover-bg);
  }
}

.binding-info {
  flex: 1;

  .binding-description {
    font-size: 13px;
    color: var(--text-primary);
  }
}

.binding-key {
  display: flex;
  align-items: center;
  gap: 8px;

  .key-display {
    padding: 4px 12px;
    background: var(--code-bg);
    border-radius: 4px;
    font-size: 12px;
    font-family: monospace;
    color: var(--text-primary);
    border: 1px solid var(--border-color);
    cursor: pointer;
    transition: all 0.15s;

    &:hover {
      border-color: var(--primary-color);
      background: var(--sidebar-hover-bg);
    }
  }

  .recording {
    padding: 4px 12px;
    background: var(--primary-color);
    border-radius: 4px;
    font-size: 12px;
    color: var(--on-primary);
    animation: pulse 1s ease infinite;
  }

  .reset-btn {
    border: none;
    background: transparent;
    color: var(--text-secondary);
    cursor: pointer;
    padding: 4px;
    font-size: 14px;
    border-radius: 4px;
    transition: all 0.15s;

    &:hover {
      background: var(--panel-hover-bg);
      color: var(--primary-color);
    }
  }
}

@keyframes pulse {
  0%, 100% {
    opacity: 1;
  }
  50% {
    opacity: 0.7;
  }
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
</style>
