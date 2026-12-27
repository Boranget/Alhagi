<template>
  <div class="status-bar">
    <div class="status-left">
      <button
        class="status-btn sidebar-toggle"
        :title="t('statusBar.toggleSidebar')"
        @click="toggleSidebar"
      >
        <Icon
          :name="showSidebar ? 'collapse-left' : 'expand-right'"
          size="sm"
        />
      </button>
      <button
        v-if="isEditorFile"
        class="status-btn mode-toggle"
        :title="activeTab?.viewMode === 'wysiwyg' ? t('editor.wysiwygMode') : activeTab?.viewMode === 'source' ? t('editor.sourceMode') : t('editor.splitMode')"
        @click="toggleViewMode"
      >
        <Icon
          :name="activeTab?.viewMode === 'wysiwyg' ? 'wysiwyg' : activeTab?.viewMode === 'source' ? 'code' : 'split'"
          size="sm"
        />
      </button>
      <span
        v-if="activeTab?.filePath"
        class="status-item file-path"
        :title="activeTab.filePath"
      >
        <Icon
          name="file"
          size="sm"
        />
        <span class="file-path-text">{{ fileName }}</span>
      </span>
      <span
        v-if="activeTab?.isDirty"
        class="status-item dirty-indicator"
        :title="t('common.unsavedChanges')"
      >
        ●
      </span>
    </div>
    <div class="status-right">
      <span
        v-if="isEditorFile"
        class="status-item word-count-display"
        :title="wordCountDisplayType === 'raw' ? t('editor.rawMarkdownChars') : t('statusBar.renderTextCount')"
        @click="handleToggleWordCountDisplay"
      >
        <Icon
          :name="wordCountDisplayType === 'raw' ? 'file' : 'wysiwyg'"
          size="sm"
        />
        <span>{{ currentWordCount }}</span>
      </span>

      <button
        v-if="isEditorFile"
        class="status-btn"
        :class="{ active: typewriterMode }"
        :title="t('editor.typewriterMode')"
        @click="handleToggleTypewriterMode"
      >
        <Icon
          name="typewriter"
          size="sm"
        />
      </button>
      <button
        v-if="isEditorFile"
        class="status-btn"
        :class="{ active: focusMode }"
        :title="t('editor.focusMode')"
        @click="handleToggleFocusMode"
      >
        <Icon
          name="target"
          size="sm"
        />
      </button>
      <button
        class="status-btn"
        :class="{ active: isDarkMode }"
        :title="t('statusBar.switchTheme')"
        @click="handleToggleLightDark"
      >
        <Icon
          :name="isDarkMode ? 'sun' : 'moon'"
          size="sm"
        />
      </button>
      
      <span
        class="status-item zoom-display"
        :title="t('statusBar.zoomLevel')"
      >
        <button
          class="zoom-btn"
          :title="t('statusBar.zoomOut')"
          @click.stop="prefsStore.zoomOut()"
        >−</button>
        <span
          class="zoom-value"
          :title="t('statusBar.zoomReset')"
          @click.stop="prefsStore.resetZoom()"
        >{{ zoom }}%</span>
        <button
          class="zoom-btn"
          :title="t('statusBar.zoomIn')"
          @click.stop="prefsStore.zoomIn()"
        >+</button>
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useTabsStore } from '@/stores/tabs'
import { useLayoutStore } from '@/stores/layout'
import { usePreferencesStore } from '@/stores/preferences'
import { useViewModeStore } from '@/stores/viewMode'
import { getMediator } from '@adapters/mediator'
import { LayoutCommands, PreferenceCommands, ViewModeCommands } from '@adapters/mediator/commands'
import { useEventBus } from '@adapters/composables/useEventBus'
import { AppEvents } from '@shared/types/appEvents'
import { t } from '@/services/i18n'
import { Icon } from '@/components/Icons'
import { toast } from '@/composables/useToast'
import { isLargeDocumentContent, countNonWhitespaceCharacters } from '@/utils/largeDocument'

const tabsStore = useTabsStore()
const layoutStore = useLayoutStore()
const prefsStore = usePreferencesStore()
const viewModeStore = useViewModeStore()
const mediator = getMediator()
const eventBus = useEventBus()

const { activeTab } = storeToRefs(tabsStore)
const { showSidebar } = storeToRefs(layoutStore)
const { wordCountDisplayType, zoom, theme } = storeToRefs(prefsStore)
const { typewriterMode, focusMode } = storeToRefs(viewModeStore)

const isEditorFile = computed(() => activeTab.value?.fileType === 'editor')

function handleToggleFocusMode() {
  mediator.send({ type: ViewModeCommands.TOGGLE_FOCUS_MODE })
}

function handleToggleTypewriterMode() {
  mediator.send({ type: ViewModeCommands.TOGGLE_TYPEWRITER_MODE })
}

// 仅显示文件名，不显示完整路径
const fileName = computed(() => {
  if (!activeTab.value?.filePath) return ''
  return activeTab.value.filePath.split(/[/\\]/).pop() || activeTab.value.filePath
})

// 原始 Markdown 字符数（不含空白）
const rawMarkdownChars = computed(() => {
  if (!activeTab.value?.content) return 0
  // 大文档避免 replace 再分配一份 MB 级字符串
  if (isLargeDocumentContent(activeTab.value.content)) {
    return countNonWhitespaceCharacters(activeTab.value.content)
  }
  return activeTab.value.content.replace(/\s/g, '').length
})

// 渲染后纯文本字符数（移除 Markdown 语法）
const plainTextChars = computed(() => {
  if (!activeTab.value?.content) return 0
  // 大文档的 Markdown 语法剥离要跑多轮全文正则，收益远小于开销；
  // 直接用非空白字符数，保证状态栏刷新不拖慢输入。
  if (isLargeDocumentContent(activeTab.value.content)) {
    return countNonWhitespaceCharacters(activeTab.value.content)
  }
  let text = activeTab.value.content
  // 移除 Markdown 语法
  text = text.replace(/[#*_~`]+/g, '') // 移除 # * _ ~ `
  text = text.replace(/\[.*?\]\(.*?\)/g, '') // 移除链接
  text = text.replace(/!\[.*?\]\(.*?\)/g, '') // 移除图片
  text = text.replace(/```[\s\S]*?```/g, '') // 移除代码块
  text = text.replace(/^>\s*/gm, '') // 移除引用标记
  text = text.replace(/^[-*+]\s+/gm, '') // 移除列表标记
  text = text.replace(/\s/g, '') // 移除空白
  return text.length
})

// 当前显示的字数统计
const currentWordCount = computed(() => {
  return wordCountDisplayType.value === 'raw' ? rawMarkdownChars.value : plainTextChars.value
})

const isDarkMode = computed(() => {
  if (theme.value === 'dark') return true
  if (theme.value === 'system') {
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
  }
  return false
})



function toggleSidebar() {
  mediator.send({ type: LayoutCommands.TOGGLE_SIDEBAR })
}

function handleToggleWordCountDisplay() {
  mediator.send({ type: PreferenceCommands.TOGGLE_WORD_COUNT_DISPLAY })
}

function handleToggleLightDark() {
  mediator.send({ type: PreferenceCommands.TOGGLE_LIGHT_DARK })
}

// 模块级变量：记录从 split→非 split 时应该去哪一侧
// 规则：crepe → split（标记"回去时去 source"）
//       source → split（标记"回去时去 crepe"）
//       从 split → 根据标记决定去 crepe 还是 source
let _splitExitTarget: 'wysiwyg' | 'source' = 'source'

/**
 * 切换编辑器视图模式：crepe → split → source → split → crepe → ...
 *
 * 从 crepe 切到 split（"看看分屏效果"），
 * 再从 split 切到 source（"还是想看源码"），
 * 再从 source 切到 split（"还是分屏看着好"），
 * 再从 split 切回 crepe（"够了，回 WYSIWYG"）。
 *
 * 这样分屏在两个单向模式之间做过渡桥，视觉上比直接硬跳更平滑。
 */
function toggleViewMode() {
  if (!activeTab.value) return

  // 大文档只有 CodeMirror 实例，切到 wysiwyg/split 不会有内容可渲染。
  if (isLargeDocumentContent(activeTab.value.content)) {
    toast.warning(t('statusBar.largeFileLocked'))
    return
  }

  const currentMode = activeTab.value.viewMode
  let nextMode: 'wysiwyg' | 'source' | 'split'

  if (currentMode === 'wysiwyg') {
    _splitExitTarget = 'source'
    nextMode = 'split'
  } else if (currentMode === 'source') {
    _splitExitTarget = 'wysiwyg'
    nextMode = 'split'
  } else {
    // current === split → 按标记回 crepe 或 source
    nextMode = _splitExitTarget
  }

  eventBus.emit(AppEvents.VIEW_MODE_CHANGE, { mode: nextMode })
}
</script>

<style scoped lang="scss">
.status-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  height: 24px;
  padding: 0 12px;
  background: var(--statusbar-bg);
  border-top: 1px solid var(--border-color);
  font-size: 12px;
  color: var(--text-secondary);
}

.status-left,
.status-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.status-item {
  display: flex;
  align-items: center;
  gap: 4px;

  &.file-path {
    max-width: 200px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;

    .file-path-text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  &.dirty-indicator {
    color: var(--primary-color);
    font-size: 14px;
    font-weight: bold;
  }

  &.word-count-display {
    cursor: pointer;
    user-select: none;
    transition: all 0.15s;

    &:hover {
      background: var(--statusbar-hover-bg);
      color: var(--text-primary);
      border-radius: 4px;
      padding: 2px 6px;
      margin: -2px -6px;
    }
  }

  &.zoom-display {
    gap: 2px;

    .zoom-btn {
      border: none;
      background: transparent;
      color: inherit;
      cursor: pointer;
      width: 16px;
      height: 16px;
      line-height: 1;
      padding: 0;
      border-radius: 3px;
      font-size: 13px;

      &:hover {
        background: var(--sidebar-hover-bg, rgba(255, 255, 255, 0.12));
      }
    }

    .zoom-value {
      min-width: 34px;
      text-align: center;
      cursor: pointer;

      &:hover {
        text-decoration: underline;
      }
    }

    padding: 2px 6px;
    border-radius: 4px;
    transition: all 0.15s;

    &:hover {
      background: var(--statusbar-hover-bg);
      color: var(--text-primary);
    }
  }
}

.status-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 2px 6px;
  border: none;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  border-radius: 4px;
  transition: all 0.15s;

  &:hover {
    background: var(--statusbar-hover-bg);
    color: var(--text-primary);
  }

  &.active {
    background: var(--primary-color);
    color: var(--on-primary);
  }

  &.sidebar-toggle {
    padding: 2px 4px;
    margin-left: -4px;
  }

  &.mode-toggle {
    // 模式切换按钮特殊样式
    &:hover {
      background: var(--primary-color);
      color: var(--on-primary);
    }
  }
}
</style>
