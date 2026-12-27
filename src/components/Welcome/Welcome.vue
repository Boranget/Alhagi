<template>
  <div class="welcome-container">
    <div class="welcome-content">
      <h1 class="welcome-title">
        {{ t('welcome.title') }}
      </h1>
      <p class="welcome-subtitle">
        {{ t('welcome.subtitle') }}
      </p>
      
      <div class="welcome-actions">
        <button
          class="action-button primary"
          @click="createNewFile"
        >
          <Icon
            name="plus"
            size="lg"
          />
          <span class="action-text">{{ t('common.newFile') }}</span>
        </button>
        
        <button
          class="action-button"
          @click="openExistingFile"
        >
          <Icon
            name="file"
            size="lg"
          />
          <span class="action-text">{{ t('common.openFile') }}</span>
        </button>
        
        <button
          class="action-button"
          @click="openFolder"
        >
          <Icon
            name="folder-open"
            size="lg"
          />
          <span class="action-text">{{ t('common.openFolder') }}</span>
        </button>
      </div>
      
      <div class="welcome-section">
        <h2 class="section-title">
          {{ t('sidebar.recentFiles') }}
        </h2>
        <div
          v-if="recentFilesList.length > 0"
          class="recent-files-list"
        >
          <div 
            v-for="file in recentFilesList" 
            :key="file.filePath"
            class="recent-file-item"
            :class="{ 'file-missing': missingFiles.has(file.filePath) }"
            :title="missingFiles.has(file.filePath) ? t('welcome.missingTitle') : ''"
            @click="openRecentFile(file)"
          >
            <Icon
              :name="missingFiles.has(file.filePath) ? 'alert-circle' : 'file'"
              size="sm"
            />
            <span class="file-name">{{ file.title }}</span>
            <span
              v-if="missingFiles.has(file.filePath)"
              class="missing-badge"
            >{{ t('welcome.missingBadge') }}</span>
          </div>
        </div>
        <div
          v-else
          class="no-files"
        >
          {{ t('welcome.noRecent') }}
        </div>
        <button
          v-if="missingFiles.size > 0"
          class="clear-missing-btn"
          @click="removeMissing"
        >
          {{ t('welcome.clearMissing') }} ({{ missingFiles.size }})
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { usePreferencesStore } from '@/stores/preferences'
import { getMediator } from '@adapters/mediator'
import { FileExplorerCommands } from '@adapters/mediator/commands'
import { useTabService } from '@/services/tabService'
import { useTabActions } from '@/composables/useTabActions'
import { computed, onMounted, watch } from 'vue'
import { Icon } from '@/components/Icons'
import { useFileExistenceChecker } from '@/composables/useFileExistenceChecker'
import { t } from '@/services/i18n'

const prefsStore = usePreferencesStore()
const { recentFiles } = storeToRefs(prefsStore)
const mediator = getMediator()
const tabService = useTabService()
const { createTab } = useTabActions()

const recentFilesList = computed(() => recentFiles.value)
const { missingFiles, checkFiles } = useFileExistenceChecker()

/**
 * 失效记录（文件被删除/移动）只提示不清理，会一直占着列表。
 * 这里给用户一个显式清理入口，而不是自动删历史。
 */
function removeMissing() {
  for (const filePath of [...missingFiles.value]) {
    prefsStore.removeRecentFile(filePath)
  }
  missingFiles.value = new Set()
}

onMounted(() => {
  checkFiles(recentFilesList.value.map(f => f.filePath))
})

watch(recentFilesList, (files) => {
  checkFiles(files.map(f => f.filePath))
})

async function createNewFile() {
  await createTab()
}

async function openExistingFile() {
  await tabService.openFile()
}

async function openFolder() {
  if (window.electronAPI) {
    const result = await window.electronAPI.openFolder()
    if (result.success && result.data) {
      await mediator.send({ type: FileExplorerCommands.OPEN_FOLDER_BY_PATH, payload: { folderPath: result.data.path } })
    }
  }
}

function openRecentFile(file: { filePath: string; title: string }) {
  if (file.filePath) {
    tabService.openRecentFile(file.filePath)
  }
}
</script>

<style scoped lang="scss">
.welcome-container {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-primary);
}

.welcome-content {
  max-width: 600px;
  text-align: center;
  padding: 40px;
  height: 100%;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.welcome-title {
  font-size: 36px;
  color: var(--text-primary);
  margin-bottom: 12px;
  font-weight: 600;
  flex-shrink: 0;
}

.welcome-subtitle {
  font-size: 16px;
  color: var(--text-secondary);
  margin-bottom: 48px;
  flex-shrink: 0;
}

.welcome-actions {
  display: flex;
  gap: 16px;
  justify-content: center;
  margin-bottom: 48px;
  flex-shrink: 0;
}

.action-button {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 24px 32px;
  border: 1px solid var(--border-color);
  border-radius: 12px;
  background: var(--bg-secondary);
  color: var(--text-primary);
  cursor: pointer;
  transition: all 0.2s ease;
  min-width: 140px;

  &:hover {
    background: var(--sidebar-hover-bg);
    border-color: var(--primary-color);
    transform: translateY(-2px);
  }

  &.primary {
    background: var(--primary-color);
    border-color: var(--primary-color);
    color: var(--on-primary);

    &:hover {
      opacity: 0.9;
    }
  }
}

.action-text {
  font-size: 14px;
  font-weight: 500;
}

.welcome-section {
  text-align: left;
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.section-title {
  font-size: 18px;
  color: var(--text-primary);
  margin-bottom: 20px;
  font-weight: 600;
  flex-shrink: 0;
}

.recent-files-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow-y: auto;
  flex: 1;
  min-height: 0;
  max-height: 300px;
}

.recent-file-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  background: var(--bg-secondary);
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.2s ease;

  &:hover {
    background: var(--sidebar-hover-bg);
  }

  &.file-missing {
    opacity: 0.55;

    .file-name {
      color: var(--text-secondary);
      text-decoration: line-through;
    }
  }
}

.file-name {
  font-size: 14px;
  color: var(--text-primary);
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.clear-missing-btn {
  margin-top: 8px;
  align-self: flex-start;
  background: transparent;
  border: none;
  color: var(--text-secondary);
  font-size: 12px;
  cursor: pointer;
  padding: 2px 0;

  &:hover {
    color: var(--primary-color);
    text-decoration: underline;
  }
}

.missing-badge {
  font-size: 11px;
  color: var(--text-secondary);
  background: var(--bg-primary);
  padding: 2px 6px;
  border-radius: 4px;
  flex-shrink: 0;
}

.no-files {
  padding: 24px;
  color: var(--text-secondary);
  text-align: center;
  font-size: 14px;
}
</style>
