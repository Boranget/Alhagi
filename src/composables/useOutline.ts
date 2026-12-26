import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useTabsStore } from '@/stores/tabs'
import { AppEvents } from '@shared/types/appEvents'
import { useEventBusGateway } from '@adapters/gateways/EventBusGateway'
import type { IEventBus } from '@core/domain/ports/gateways/IEventBus'
import { parseHeadings } from '@/utils/headings'
import { listToTree } from '@/utils/listToTree'
import { getEditorServiceGateway } from '@adapters/gateways/EditorServiceGateway'
import { EDITOR } from '@/constants'
import type { HeadingItem, HeadingTreeNode } from '@/utils/headings'

const SCROLL_THROTTLE_MS = 100
const VIEWPORT_OFFSET_PX = 20
const CACHE_REBUILD_DELAY_MS = 50
const MANUAL_CLICK_COOLDOWN_MS = 500
/** 事件回调后等待编辑器 DOM 就绪的延迟 */
const EDITOR_SETTLE_DELAY_MS = 100
/** 初始挂载后等待编辑器就绪的延迟 */
const MOUNT_DELAY_MS = 200
/** 滚动容器重试间隔 */
const RETRY_INTERVAL_MS = 200

export function useOutline(bus?: IEventBus) {
  const eventBus = bus ?? useEventBusGateway()
  const tabsStore = useTabsStore()
  const gateway = getEditorServiceGateway()

  const flatHeadings = ref<HeadingItem[]>([])
  const activePos = ref<number | null>(null)
  const isManualClick = ref(false)
  const isOutlineInitialized = ref(false)

  let scrollContainer: HTMLElement | null = null
  let scrollHandler: ((event: Event) => void) | null = null
  const domPosCache = new Map<HTMLElement, number>()
  const timerIds: ReturnType<typeof setTimeout>[] = []
  const intervalIds: ReturnType<typeof setInterval>[] = []

  function trackTimer(id: ReturnType<typeof setTimeout>) {
    timerIds.push(id)
    return id
  }

  function clearAllTimers() {
    timerIds.forEach(id => clearTimeout(id))
    timerIds.length = 0
    intervalIds.forEach(id => clearInterval(id))
    intervalIds.length = 0
  }

  const activeTab = computed(() => tabsStore.activeTab)

  const treeData = computed<HeadingTreeNode[]>(() => {
    if (!flatHeadings.value.length) return []
    return listToTree(flatHeadings.value)
  })

  function shouldTrackPosition(): boolean {
    const tab = activeTab.value
    if (!tab) return false

    const mode = tab.viewMode

    if (mode === EDITOR.VIEW_MODES.SOURCE) return false

    return true
  }

  function refreshOutline() {
    const tab = activeTab.value
    if (!tab) {
      flatHeadings.value = []
      return
    }

    if (gateway.isReady()) {
      flatHeadings.value = gateway.getHeadings()
    } else {
      flatHeadings.value = parseHeadings(tab.content)
    }

    trackTimer(setTimeout(() => {
      buildDomPosCache()
    }, CACHE_REBUILD_DELAY_MS))
  }

  function initScrollListener() {
    cleanupScrollListener()

    const tab = activeTab.value
    if (!tab) return

    const mode = tab.viewMode
    if (mode !== EDITOR.VIEW_MODES.WYSIWYG && mode !== EDITOR.VIEW_MODES.SPLIT) {
      return
    }

    const editorElement = findScrollContainer()
    if (!editorElement) {
      retryFindScrollContainer()
      return
    }

    scrollContainer = editorElement
    setupScrollHandler()
  }

  function findScrollContainer(): HTMLElement | null {
    // 滚动容器由池按视图模式给出；wysiwyg/split 都是 Crepe 侧容器。
    // source 模式不做滚动同步，由调用方（shouldTrackPosition / initScrollListener）把关。
    return gateway.getScrollContainer()
  }

  function retryFindScrollContainer() {
    let retries = 0
    const maxRetries = 10
    const retryInterval = setInterval(() => {
      retries++

      const editorElement = findScrollContainer()

      if (editorElement) {
        clearInterval(retryInterval)
        scrollContainer = editorElement
        setupScrollHandler()
      } else if (retries >= maxRetries) {
        clearInterval(retryInterval)
      }
    }, RETRY_INTERVAL_MS)
    intervalIds.push(retryInterval)
  }

  function cleanupScrollListener() {
    if (scrollContainer && scrollHandler) {
      scrollContainer.removeEventListener('scroll', scrollHandler)
      scrollContainer = null
      scrollHandler = null
    }
  }

  function setupScrollHandler() {
    if (!scrollContainer) return

    let lastUpdateTime = 0
    scrollHandler = () => {
      const now = Date.now()
      if (now - lastUpdateTime < SCROLL_THROTTLE_MS) return
      lastUpdateTime = now

      if (isManualClick.value) return

      updateActiveHeadingByViewport()
    }

    scrollContainer.addEventListener('scroll', scrollHandler, { passive: true })
    buildDomPosCache()
  }

  function buildDomPosCache() {
    domPosCache.clear()

    if (!scrollContainer || !gateway.isReady()) return

    const allHeadings = scrollContainer.querySelectorAll('h1, h2, h3, h4, h5, h6')

    Array.from(allHeadings).forEach((element, index) => {
      const el = element as HTMLElement
      if (index < flatHeadings.value.length) {
        const heading = flatHeadings.value[index]
        if (heading.pos !== undefined) {
          domPosCache.set(el, heading.pos)
        }
      }
    })
  }

  function updateActiveHeadingByViewport() {
    if (!flatHeadings.value.length || !scrollContainer) {
      activePos.value = null
      return
    }

    const containerRect = scrollContainer.getBoundingClientRect()
    const viewportTop = containerRect.top + VIEWPORT_OFFSET_PX

    const allHeadings = scrollContainer.querySelectorAll('h1, h2, h3, h4, h5, h6')

    let nearestIndex = -1
    let minDistance = Infinity

    Array.from(allHeadings).forEach((element, index) => {
      const el = element as HTMLElement
      const rect = el.getBoundingClientRect()
      const distance = rect.top - viewportTop

      if (distance >= -50 && distance < minDistance) {
        minDistance = distance
        nearestIndex = index
      }
    })

    if (nearestIndex >= 0 && nearestIndex < flatHeadings.value.length) {
      const heading = flatHeadings.value[nearestIndex]
      activePos.value = heading.pos ?? null
    }
  }

  /** 树节点在平铺列表中的索引（树的先序展开顺序 == 原列表顺序）。 */
  function flattenTree(nodes: HeadingTreeNode[], out: HeadingTreeNode[] = []): HeadingTreeNode[] {
    for (const n of nodes) {
      out.push(n)
      if (n.children.length > 0) flattenTree(n.children, out)
    }
    return out
  }

  /**
   * 大纲可能在编辑器就绪前用纯文本解析生成（没有 PM pos），
   * 这时点击标题会退化成跳到文档开头。点击时若缺 pos，用就绪后的
   * 编辑器重新取一次标题位置（索引与树节点一一对应）。
   */
  function resolveHeadingPos(node: HeadingTreeNode): number | null {
    if (node.pos !== undefined) return node.pos
    if (!gateway.isReady()) return null
    const index = flattenTree(treeData.value).indexOf(node)
    if (index < 0) return null
    return gateway.getHeadings()[index]?.pos ?? null
  }

  /** 去掉 Markdown/标点差异，用于在源码文本里比对标题（PM 的 text 不含标记）。 */
  function normalizeHeadingText(text: string): string {
    return text.replace(/[^\p{L}\p{N}]/gu, '')
  }

  /**
   * 源码模式的定位行号。
   * EditorPool 的 line 字段由 textBetween 得到，和 Markdown 实际行号并不等价，
   * 所以这里直接在当前 Markdown 文本里按「层级 + 归一化文本 + 出现次序」找行。
   */
  function resolveHeadingLine(node: HeadingTreeNode, flatIndex: number): number {
    const content = activeTab.value?.content
    if (!content) return node.line

    const flat = flattenTree(treeData.value)
    const target = normalizeHeadingText(node.label)
    let occurrence = 0
    for (let i = 0; i < flatIndex && i < flat.length; i++) {
      const other = flat[i]
      if (other.level === node.level && normalizeHeadingText(other.label) === target) occurrence++
    }

    const lines = content.split('\n')
    let seen = 0
    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim()
      const match = /^(#{1,6})\s+(.*)$/.exec(trimmed)
      if (!match) continue
      if (match[1].length !== node.level) continue
      if (normalizeHeadingText(match[2]) !== target) continue
      if (seen === occurrence) return i + 1
      seen++
    }
    return node.line
  }

  function handleHeadingClick(node: HeadingTreeNode) {
    const tab = activeTab.value
    if (!tab) return

    const pos = resolveHeadingPos(node)
    if (pos === null) return

    isManualClick.value = true
    activePos.value = pos

    const mode = tab.viewMode

    if (mode === EDITOR.VIEW_MODES.WYSIWYG || mode === EDITOR.VIEW_MODES.SPLIT) {
      gateway.scrollToHeading(pos)
    } else if (mode === EDITOR.VIEW_MODES.SOURCE) {
      // 源码模式没有 PM 位置，用标题在 Markdown 里的行号定位
      const index = flattenTree(treeData.value).indexOf(node)
      gateway.scrollToLine(resolveHeadingLine(node, index))
    }

    trackTimer(setTimeout(() => {
      isManualClick.value = false
    }, MANUAL_CLICK_COOLDOWN_MS))
  }

  function ensureOutlineReady() {
    const tab = activeTab.value
    if (!tab) return

    refreshOutline()

    if (shouldTrackPosition()) {
      const currentContainer = findScrollContainer()

      if (currentContainer !== scrollContainer) {
        isOutlineInitialized.value = false
      }

      if (!isOutlineInitialized.value) {
        initScrollListener()
        isOutlineInitialized.value = true
      } else {
        buildDomPosCache()
      }

      // 打开大纲时编辑器可能已停在文档中部：先按当前视口高亮一次，
      // 否则要等用户滚动才有选中项。
      if (activePos.value === null) {
        trackTimer(setTimeout(() => {
          updateActiveHeadingByViewport()
        }, 0))
      }
    } else {
      cleanupScrollListener()
      isOutlineInitialized.value = false
    }
  }

  let unsubscribeContentChanged: (() => void) | null = null
  let unsubscribeTabSwitched: (() => void) | null = null
  let unsubscribeViewModeChanged: (() => void) | null = null
  let unsubscribeActiveEditorChanged: (() => void) | null = null
  let unsubscribeSidebarViewChanged: (() => void) | null = null

  function setupEventListeners() {
    unsubscribeContentChanged = eventBus.on(AppEvents.CONTENT_CHANGED, () => {
      refreshOutline()
    })

    unsubscribeTabSwitched = eventBus.on(AppEvents.TAB_SWITCHED, () => {
      ensureOutlineReady()
      activePos.value = null
    })

    unsubscribeViewModeChanged = eventBus.on(AppEvents.VIEW_MODE_CHANGED, () => {
      trackTimer(setTimeout(() => {
        ensureOutlineReady()
      }, EDITOR_SETTLE_DELAY_MS))
    })

    unsubscribeActiveEditorChanged = eventBus.on(AppEvents.ACTIVE_EDITOR_CHANGED, () => {
      trackTimer(setTimeout(() => {
        ensureOutlineReady()
      }, EDITOR_SETTLE_DELAY_MS))
    })

    // 大纲面板初始挂载时编辑器往往还没就绪（回退到无 pos 的纯文本解析）；
    // 切到大纲页签时再刷新一次，拿到编辑器里的真实位置。
    unsubscribeSidebarViewChanged = eventBus.on(AppEvents.SIDEBAR_VIEW_CHANGED, (view: string) => {
      if (view !== 'outline') return
      trackTimer(setTimeout(() => {
        ensureOutlineReady()
      }, 50))
    })
  }

  function cleanupEventListeners() {
    unsubscribeContentChanged?.()
    unsubscribeTabSwitched?.()
    unsubscribeViewModeChanged?.()
    unsubscribeActiveEditorChanged?.()
    unsubscribeSidebarViewChanged?.()
    cleanupScrollListener()
  }

  watch(activeTab, () => {
    ensureOutlineReady()
    activePos.value = null
  }, { immediate: true })

  watch(
    () => activeTab.value?.content,
    () => {
      ensureOutlineReady()
    }
  )

  onMounted(() => {
    setupEventListeners()
    trackTimer(setTimeout(() => {
      ensureOutlineReady()
    }, MOUNT_DELAY_MS))
  })

  onUnmounted(() => {
    clearAllTimers()
    cleanupEventListeners()
  })

  return {
    headings: treeData,
    activePos,
    handleHeadingClick,
    refreshOutline,
    ensureOutlineReady
  }
}