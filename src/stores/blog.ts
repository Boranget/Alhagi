// ============================================================
// Blog Store - 当前窗口的博客 UI 状态
// ============================================================
//
// 博客根目录由 fileExplorer.currentFolder 决定；本 store 只保存检测结果、
// 生成状态和最近一次生成结果，不做全局“当前博客”单例。

import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { BlogBuildResult, BlogSiteInfo } from '@electron-protocol/index'
import { getBlogGateway } from '@adapters/gateways/BlogGateway'

export const useBlogStore = defineStore('blog', () => {
  const site = ref<BlogSiteInfo | null>(null)
  const lastBuild = ref<BlogBuildResult | null>(null)
  const loading = ref(false)
  const building = ref(false)
  const error = ref<string | null>(null)
  const previewOpen = ref(false)
  const previewLoading = ref(false)
  const previewUrl = ref('')

  let detectVersion = 0
  let currentRoot: string | null = null
  let previewNonce = 0

  const isBlog = computed(() => site.value !== null)
  const postCount = computed(() => site.value?.postCount ?? 0)

  async function detect(folderPath: string | null): Promise<void> {
    currentRoot = folderPath
    const version = ++detectVersion
    error.value = null
    lastBuild.value = null
    closePreview()

    if (!folderPath) {
      site.value = null
      loading.value = false
      return
    }

    loading.value = true
    try {
      const result = await getBlogGateway().detect(folderPath)
      if (version !== detectVersion) return
      site.value = result
    } catch (err) {
      if (version !== detectVersion) return
      site.value = null
      error.value = err instanceof Error ? err.message : String(err)
    } finally {
      if (version === detectVersion) loading.value = false
    }
  }

  async function init(folderPath: string, title?: string): Promise<BlogSiteInfo> {
    error.value = null
    const result = await getBlogGateway().init({ root: folderPath, title })
    site.value = result
    currentRoot = folderPath
    return result
  }

  async function build(): Promise<BlogBuildResult> {
    if (!currentRoot || !site.value) throw new Error('No blog folder')
    building.value = true
    error.value = null
    try {
      const result = await getBlogGateway().build(currentRoot)
      lastBuild.value = result
      if (previewOpen.value) {
        try {
          await reloadPreview()
        } catch {
          // 构建本身已成功；预览刷新失败不应把成功结果改成错误。
        }
      }
      return result
    } catch (err) {
      error.value = err instanceof Error ? err.message : String(err)
      throw err
    } finally {
      building.value = false
    }
  }

  async function openOutput(): Promise<void> {
    if (!currentRoot) return
    await getBlogGateway().openOutput(currentRoot)
  }

  function previewSrc(url: string): string {
    previewNonce += 1
    return `${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}-${previewNonce}`
  }

  async function openPreview(): Promise<void> {
    if (!currentRoot || !site.value) return
    previewLoading.value = true
    try {
      const url = await getBlogGateway().previewUrl(currentRoot)
      previewUrl.value = previewSrc(url)
      previewOpen.value = true
      error.value = null
    } catch (err) {
      error.value = err instanceof Error ? err.message : String(err)
      previewOpen.value = false
      throw err
    } finally {
      previewLoading.value = false
    }
  }

  async function reloadPreview(): Promise<void> {
    if (!currentRoot || !site.value) return
    previewLoading.value = true
    try {
      const url = await getBlogGateway().previewUrl(currentRoot)
      previewUrl.value = previewSrc(url)
      previewOpen.value = true
    } finally {
      previewLoading.value = false
    }
  }

  function previewLoaded(): void {
    previewLoading.value = false
  }

  function closePreview(): void {
    previewOpen.value = false
    previewLoading.value = false
    previewUrl.value = ''
  }

  async function openInBrowser(): Promise<void> {
    if (!currentRoot) return
    await getBlogGateway().openInBrowser(currentRoot)
  }

  return {
    site,
    lastBuild,
    loading,
    building,
    error,
    previewOpen,
    previewLoading,
    previewUrl,
    isBlog,
    postCount,
    detect,
    init,
    build,
    openOutput,
    openPreview,
    reloadPreview,
    previewLoaded,
    closePreview,
    openInBrowser,
  }
})
