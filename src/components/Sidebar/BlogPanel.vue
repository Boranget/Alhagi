<template>
  <div class="blog-panel">
    <div class="blog-panel-header">
      <div>
        <div class="blog-panel-title">
          {{ t('blog.title') }}
        </div>
        <div class="blog-panel-subtitle">
          {{ t('blog.subtitle') }}
        </div>
      </div>
      <button
        v-if="currentFolder"
        class="blog-refresh"
        :title="t('blog.refresh')"
        :disabled="loading || building"
        @click="refresh"
      >
        <Icon
          name="rotate-ccw"
          size="sm"
        />
      </button>
    </div>

    <div
      v-if="!currentFolder"
      class="blog-empty"
    >
      <div class="blog-empty-icon">
        <Icon
          name="globe"
          size="lg"
        />
      </div>
      <p>{{ t('blog.noFolder') }}</p>
      <button
        class="blog-btn primary"
        @click="openFolder"
      >
        {{ t('blog.openFolder') }}
      </button>
    </div>

    <div
      v-else-if="loading"
      class="blog-loading"
    >
      <span class="blog-spinner" />
      {{ t('blog.detecting') }}
    </div>

    <template v-else-if="site">
      <div class="blog-hero">
        <div class="blog-hero-title">
          {{ site.title }}
        </div>
        <div
          v-if="site.subtitle"
          class="blog-hero-subtitle"
        >
          {{ site.subtitle }}
        </div>
        <div class="blog-stats">
          <span>{{ t('blog.postCount', { count: postCount }) }}</span>
          <span class="blog-stat-dot">·</span>
          <span
            class="blog-path"
            :title="site.sourceDir"
          >{{ shortPath(site.sourceDir) }}</span>
        </div>
      </div>

      <div class="blog-actions">
        <button
          class="blog-btn primary"
          :disabled="building"
          @click="generate"
        >
          <span
            v-if="building"
            class="blog-spinner small"
          />
          <Icon
            v-else
            name="tool"
            size="sm"
          />
          {{ building ? t('blog.generating') : t('blog.generate') }}
        </button>
        <button
          class="blog-btn"
          :disabled="building"
          @click="preview"
        >
          <Icon
            name="globe"
            size="sm"
          />
          {{ t('blog.preview') }}
        </button>
      </div>

      <div class="blog-actions secondary">
        <button
          class="blog-btn ghost"
          @click="openInBrowser"
        >
          <Icon
            name="external-link"
            size="sm"
          />
          {{ t('blog.openInBrowser') }}
        </button>
        <button
          class="blog-btn ghost"
          @click="openOutput"
        >
          <Icon
            name="folder"
            size="sm"
          />
          {{ t('blog.openOutput') }}
        </button>
      </div>

      <div
        v-if="lastBuild"
        class="blog-build-card"
      >
        <div class="blog-build-title">
          {{ t('blog.buildDone') }}
        </div>
        <div class="blog-build-meta">
          {{ t('blog.postCount', { count: lastBuild.postCount }) }} ·
          {{ formatTime(lastBuild.generatedAt) }}
        </div>
        <div
          class="blog-build-path"
          :title="lastBuild.outputDir"
        >
          {{ lastBuild.outputDir }}
        </div>
        <div
          v-if="lastBuild.warnings.length"
          class="blog-warnings"
        >
          <div class="blog-warnings-title">
            {{ t('blog.warnings') }}
          </div>
          <ul>
            <li
              v-for="(warning, index) in lastBuild.warnings.slice(0, 5)"
              :key="index"
            >
              {{ warning }}
            </li>
          </ul>
        </div>
      </div>

      <div
        v-if="error"
        class="blog-error"
      >
        {{ error }}
      </div>
    </template>

    <div
      v-else
      class="blog-empty"
    >
      <div class="blog-empty-icon">
        <Icon
          name="globe"
          size="lg"
        />
      </div>
      <p>{{ t('blog.notBlog') }}</p>
      <p class="blog-muted">
        {{ t('blog.notBlogHint') }}
      </p>
      <button
        class="blog-btn primary"
        :disabled="loading"
        @click="initBlog"
      >
        <Icon
          name="plus"
          size="sm"
        />
        {{ t('blog.init') }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { watch } from 'vue'
import { storeToRefs } from 'pinia'
import { Icon } from '@/components/Icons'
import { useFileExplorerStore } from '@/stores/fileExplorer'
import { useBlogStore } from '@/stores/blog'
import { toast } from '@/composables/useToast'
import { t } from '@/services/i18n'

const fileStore = useFileExplorerStore()
const blogStore = useBlogStore()
const { currentFolder } = storeToRefs(fileStore)
const { site, lastBuild, loading, building, error, postCount } = storeToRefs(blogStore)

// BlogPanel 始终挂载在侧栏中；文件夹变化时自动检测，检测到博客后
// EnhancedSidebar 才会显示博客 tab。
watch(currentFolder, (folder) => {
  void blogStore.detect(folder)
}, { immediate: true })

function shortPath(path: string): string {
  const parts = path.split(/[/\\]/).filter(Boolean)
  return parts.slice(-2).join('/')
}

function formatTime(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

async function openFolder(): Promise<void> {
  await fileStore.openFolder()
}

async function refresh(): Promise<void> {
  await blogStore.detect(currentFolder.value)
}

async function initBlog(): Promise<void> {
  if (!currentFolder.value) return
  try {
    await blogStore.init(currentFolder.value)
    toast.success(t('blog.initSuccess'))
  } catch (err) {
    toast.error(err instanceof Error ? err.message : String(err))
  }
}

async function generate(): Promise<void> {
  try {
    const result = await blogStore.build()
    toast.success(t('blog.buildSuccess', { count: result.postCount }))
  } catch (err) {
    toast.error(err instanceof Error ? err.message : String(err))
  }
}

async function preview(): Promise<void> {
  try {
    await blogStore.openPreview()
  } catch (err) {
    toast.error(err instanceof Error ? err.message : String(err))
  }
}

async function openOutput(): Promise<void> {
  try {
    await blogStore.openOutput()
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
.blog-panel {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 14px 24px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  color: var(--text-primary);
}

.blog-panel-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  padding: 0 2px;
}

.blog-panel-title {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.blog-panel-subtitle {
  margin-top: 2px;
  font-size: 12px;
  color: var(--text-secondary);
}

.blog-refresh {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  transition: all 0.15s ease;

  &:hover:not(:disabled) {
    background: var(--hover-bg);
    border-color: var(--border-color);
    color: var(--text-primary);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.blog-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 28px 12px;
  border: 1px dashed var(--border-color);
  border-radius: 12px;
  background: var(--bg-secondary);
  text-align: center;
  font-size: 13px;
  color: var(--text-secondary);
}

.blog-empty-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  border-radius: 14px;
  color: var(--primary-color);
  background: color-mix(in srgb, var(--primary-color) 14%, transparent);
}

.blog-muted {
  font-size: 12px;
  opacity: 0.8;
  line-height: 1.6;
}

.blog-loading {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 18px 8px;
  font-size: 13px;
  color: var(--text-secondary);
}

.blog-spinner {
  width: 14px;
  height: 14px;
  border: 2px solid color-mix(in srgb, var(--primary-color) 25%, transparent);
  border-top-color: var(--primary-color);
  border-radius: 50%;
  animation: blog-spin 0.8s linear infinite;
  flex-shrink: 0;

  &.small {
    width: 12px;
    height: 12px;
  }
}

@keyframes blog-spin {
  to { transform: rotate(360deg); }
}

.blog-hero {
  padding: 16px;
  border: 1px solid var(--border-color);
  border-radius: 12px;
  background: linear-gradient(145deg, color-mix(in srgb, var(--primary-color) 12%, var(--bg-secondary)), var(--bg-secondary));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
}

.blog-hero-title {
  font-size: 20px;
  font-weight: 700;
  line-height: 1.3;
  word-break: break-word;
}

.blog-hero-subtitle {
  margin-top: 4px;
  font-size: 12px;
  color: var(--text-secondary);
  word-break: break-word;
}

.blog-stats {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 12px;
  font-size: 12px;
  color: var(--text-secondary);
  min-width: 0;
}

.blog-stat-dot {
  opacity: 0.5;
}

.blog-path {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-mono);
  font-size: 11px;
}

.blog-actions {
  display: flex;
  gap: 8px;

  &.secondary {
    margin-top: -6px;
    flex-wrap: wrap;
  }
}

.blog-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 34px;
  padding: 7px 12px;
  border: 1px solid var(--border-color);
  border-radius: 8px;
  background: var(--panel-bg);
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.16s ease;
  flex: 1;

  &:hover:not(:disabled) {
    background: var(--hover-bg);
    border-color: var(--primary-color);
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  &.primary {
    background: var(--primary-color);
    border-color: var(--primary-color);
    color: var(--on-primary);

    &:hover:not(:disabled) {
      filter: brightness(1.05);
    }
  }

  &.ghost {
    background: transparent;
    color: var(--text-secondary);
    font-size: 12px;
    min-height: 30px;
  }
}

.blog-build-card {
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--success-color) 32%, var(--border-color));
  border-radius: 10px;
  background: color-mix(in srgb, var(--success-color) 8%, var(--panel-bg));
  font-size: 12px;
}

.blog-build-title {
  font-weight: 600;
  color: var(--success-color);
}

.blog-build-meta {
  margin-top: 3px;
  color: var(--text-secondary);
}

.blog-build-path {
  margin-top: 6px;
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-secondary);
  word-break: break-all;
}

.blog-warnings {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--border-color);
  color: var(--warning-color);

  ul {
    margin: 4px 0 0;
    padding-left: 16px;
  }

  li {
    line-height: 1.5;
  }
}

.blog-warnings-title {
  font-weight: 600;
}

.blog-error {
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--danger-color) 35%, var(--border-color));
  border-radius: 8px;
  background: color-mix(in srgb, var(--danger-color) 9%, var(--panel-bg));
  color: var(--danger-color);
  font-size: 12px;
  word-break: break-word;
}
</style>
