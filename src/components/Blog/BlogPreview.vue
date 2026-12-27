<template>
  <div class="blog-preview">
    <div class="blog-preview-toolbar">
      <button
        class="toolbar-button back"
        type="button"
        @click="closePreview"
      >
        <Icon
          name="arrow-left"
          size="sm"
        />
        <span>{{ t('blog.backToEditor') }}</span>
      </button>

      <div class="preview-heading">
        <Icon
          name="globe"
          size="sm"
        />
        <span class="preview-title">{{ site?.title || t('blog.previewTitle') }}</span>
        <span class="preview-badge">{{ t('blog.previewBadge') }}</span>
      </div>

      <div class="preview-actions">
        <button
          class="toolbar-button"
          type="button"
          :disabled="previewLoading"
          @click="refresh"
        >
          <Icon
            name="rotate-ccw"
            size="sm"
          />
          <span>{{ t('blog.refreshPreview') }}</span>
        </button>
        <button
          class="toolbar-button"
          type="button"
          @click="openInBrowser"
        >
          <Icon
            name="external-link"
            size="sm"
          />
          <span>{{ t('blog.openInBrowser') }}</span>
        </button>
        <button
          class="toolbar-icon-button"
          type="button"
          :title="t('blog.closePreview')"
          @click="closePreview"
        >
          <Icon
            name="close"
            size="sm"
          />
        </button>
      </div>
    </div>

    <div class="preview-frame">
      <iframe
        v-if="previewUrl"
        :src="previewUrl"
        class="preview-iframe"
        title="Blog preview"
        referrerpolicy="no-referrer"
        @load="blogStore.previewLoaded()"
      />
      <div
        v-if="previewLoading"
        class="preview-loading"
      >
        <span class="preview-spinner" />
        <span>{{ t('blog.previewLoading') }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { Icon } from '@/components/Icons'
import { useBlogStore } from '@/stores/blog'
import { toast } from '@/composables/useToast'
import { t } from '@/services/i18n'

const blogStore = useBlogStore()
const { site, previewUrl, previewLoading } = storeToRefs(blogStore)

function closePreview(): void {
  blogStore.closePreview()
}

async function refresh(): Promise<void> {
  try {
    await blogStore.reloadPreview()
  } catch (err) {
    toast.error(err instanceof Error ? err.message : String(err))
  }
}

async function openInBrowser(): Promise<void> {
  try {
    await blogStore.openInBrowser()
  } catch (err) {
    toast.error(err instanceof Error ? err.message : String(err))
  }
}
</script>

<style scoped lang="scss">
.blog-preview {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--bg-primary);
}

.blog-preview-toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 42px;
  padding: 0 12px;
  border-bottom: 1px solid var(--border-color);
  background: var(--toolbar-bg);
  flex-shrink: 0;
}

.toolbar-button,
.toolbar-icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
  padding: 0 9px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--text-secondary);
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;

  &:hover:not(:disabled) {
    background: var(--hover-bg);
    border-color: var(--border-color);
    color: var(--text-primary);
  }

  &:disabled {
    opacity: 0.55;
    cursor: default;
  }
}

.toolbar-button.back {
  color: var(--text-primary);
}

.toolbar-icon-button {
  width: 28px;
  padding: 0;
}

.preview-heading {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  flex: 1;
  justify-content: center;
  color: var(--text-secondary);
}

.preview-title {
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview-badge {
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--sidebar-active-bg);
  color: var(--primary-color);
  font-size: 11px;
  font-weight: 500;
}

.preview-actions {
  display: flex;
  align-items: center;
  gap: 2px;
}

.preview-frame {
  position: relative;
  flex: 1;
  min-height: 0;
  background: var(--bg-primary);
}

.preview-iframe {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
  background: #fff;
}

.preview-loading {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  background: var(--bg-primary);
  color: var(--text-secondary);
  font-size: 13px;
  z-index: 1;
}

.preview-spinner {
  width: 16px;
  height: 16px;
  border: 2px solid var(--border-color);
  border-top-color: var(--primary-color);
  border-radius: 50%;
  animation: preview-spin 0.8s linear infinite;
}

@keyframes preview-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 720px) {
  .preview-heading {
    display: none;
  }

  .toolbar-button span {
    display: none;
  }

  .toolbar-button {
    width: 28px;
    padding: 0;
  }
}
</style>
