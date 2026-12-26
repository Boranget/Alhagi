import { ref, reactive, computed, onUnmounted, onMounted, watch } from 'vue'
import { useTabsStore } from '@/stores/tabs'
import { useFileExplorerStore } from '@/stores/fileExplorer'
import { useSearchStore } from '../stores/search'
import { SearchConfig } from '@/utils/search'
import { xssSanitizer } from '@/services/xssSanitizer'
import { debounce } from '@/utils/helpers'
import { useSearch } from './useSearch'
import { AppEvents } from '@shared/types/appEvents'
import { useEventBusGateway } from '@adapters/gateways/EventBusGateway'
import type { IEventBus } from '@core/domain/ports/gateways/IEventBus'
import { useToast } from './useToast'
import { useTabService } from '@/services/tabService'
import { t } from '@/services/i18n'
import { CrepeSearchService } from '@/services/search/CrepeSearchService'
import { getEditorServiceGateway } from '@adapters/gateways/EditorServiceGateway'
import type { SearchService } from '@/services/search/types'

/** 导航锁超时：防止快速连续点击 */
const NAVIGATE_LOCK_MS = 500
/** 替换后等待 ProseMirror markdown 同步再刷新高亮的延迟 */
const REPLACE_REFRESH_DELAY_MS = 300
/** 全局搜索跳转后重置 linkedFromGlobalSearch 的延迟 */
const LINK_RESET_DELAY_MS = 1000
/** 搜索输入防抖延迟 */
const SEARCH_DEBOUNCE_MS = 300

export type SearchScope = 'file' | 'folder' | 'all'
export type SearchMode = 'floating' | 'sidebar'

export interface SearchMatch {
  line: number
  column: number
  text: string
  highlightedText: string
  startIndex: number
  endIndex: number
  /** 侧栏文件结果：来自编辑器引擎的上下文片段 */
  engine?: boolean
  kindLabel?: string
  preview?: string
}

export interface SearchResult {
  file: string
  fileName: string
  filePath?: string
  matches: SearchMatch[]
}

export function useWorkspaceSearch(bus?: IEventBus) {
  const eventBus = bus ?? useEventBusGateway()
  const tabsStore = useTabsStore()
  const fileStore = useFileExplorerStore()
  const searchStore = useSearchStore()
  const searchService = useSearch()

  // 侧栏搜索不在 EditorContainer 的 provide 作用域内，searchService 恒为 null。
  // 这里按当前活动编辑器动态解析搜索服务，保证侧栏在源码/分屏/所见即所得
  // 下都能真正高亮和替换，而不是只有结果列表。
  let lastCmSearchService: SearchService | null = null
  let lastCrepeSearchService: SearchService | null = null

  function getActiveSearchService(): SearchService | null {
    if (searchService.value) return searchService.value
    const tab = tabsStore.activeTab
    if (!tab || tab.fileType !== 'editor') return null
    try {
      const gateway = getEditorServiceGateway()
      if (gateway.getActiveEditor() === 'codemirror') {
        lastCmSearchService = gateway.getCMSearchService()
        return lastCmSearchService
      }
      lastCrepeSearchService = new CrepeSearchService(() => gateway.getView())
      return lastCrepeSearchService
    } catch {
      return null
    }
  }

  function clearEditorSearch(): void {
    searchService.value?.clear()
    lastCmSearchService?.clear()
    lastCrepeSearchService?.clear()
    lastCmSearchService = null
    lastCrepeSearchService = null
  }
  const toast = useToast()
  const tabService = useTabService()

  const isVisible = ref(false)
  const searchQuery = ref('')
  const replaceQuery = ref('')
  const isSearching = ref(false)
  const results = ref<SearchResult[]>([])
  const searchScope = ref<SearchScope>('file')
  const searchMode = ref<SearchMode>('sidebar')
  const linkedFromGlobalSearch = ref(false)

  // 计数状态按范围分流：file 范围 = 引擎共享状态（searchStore，由
  // Crepe/CM 引擎与本门面写入）；工作区范围（all/folder）= 侧栏私有计数。
  const localTotalMatches = ref(0)
  const localCurrentMatchIndex = ref(0)
  const totalMatches = computed(() =>
    searchScope.value === 'file' ? searchStore.totalMatches : localTotalMatches.value)
  const currentMatchIndex = computed(() => {
    if (searchScope.value !== 'file') return localCurrentMatchIndex.value
    return searchStore.currentIndex < 0 ? 0 : searchStore.currentIndex
  })

  function setEngineMatches(total: number, current: number): void {
    searchStore.totalMatches = total
    searchStore.currentIndex = current
  }

  // Issue 1 fix: 导航锁，防止 navigateNext/navigatePrev 后
  // CONTENT_CHANGED 事件重置 totalMatches
  let isNavigating = false
  let navigateLockTimer: ReturnType<typeof setTimeout> | null = null
  let replaceRefreshTimer: ReturnType<typeof setTimeout> | null = null
  let linkResetTimer: ReturnType<typeof setTimeout> | null = null

  // 注入的搜索服务随“分屏聚焦侧/视图模式”切换会换成新实例；
  // 清掉旧侧装饰，并把当前查询重跑到新侧，避免两边同时挂高亮和旧计数。
  watch(searchService, (next, prev) => {
    if (prev && prev !== next) prev.clear()
    if (isVisible.value && searchQuery.value.trim() && searchScope.value === 'file' && next) {
      performSearch()
    }
  })

  /** 侧栏没有注入服务，靠编辑器 focusin 感知分屏切换并重跑当前查询。 */
  const onSidebarEditorFocusIn = (event: FocusEvent) => {
    if (searchMode.value !== 'sidebar' || !isVisible.value) return
    if (searchScope.value !== 'file' || !searchQuery.value.trim()) return
    // 侧栏被切走时组件仍挂载（v-show）；只有真正可见时才响应编辑器焦点。
    const sidebarRoot = document.querySelector('.global-search') as HTMLElement | null
    if (!sidebarRoot || sidebarRoot.offsetParent === null) return
    const target = event.target as HTMLElement | null
    if (!target?.closest?.('.tab-editor-crepe, .tab-editor-cm')) return
    setTimeout(() => {
      if (isVisible.value && searchQuery.value.trim() && searchScope.value === 'file') {
        performSearch()
      }
    }, 0)
  }

  const options = reactive({
    caseSensitive: false,
    wholeWord: false,
    regex: false,
    include: '*.md',
    exclude: 'node_modules'
  })

  const expandedFiles = ref(new Set<string>())

  const matchCount = computed(() => totalMatches.value)
  const currentResult = computed(() => {
    if (results.value.length === 0) return null
    return results.value[currentMatchIndex.value] || null
  })

  function getSearchConfig(): SearchConfig {
    return {
      search: searchQuery.value,
      caseSensitive: options.caseSensitive,
      wholeWord: options.wholeWord,
      regexp: options.regex
    }
  }

  function updateEditorHighlight(select = true) {
    const service = getActiveSearchService()
    // 无可用编辑器（图片/纯文本 viewer 等）：直接返回，绝不清共享计数。
    if (!service) return

    if (!searchQuery.value.trim()) {
      clearEditorSearch()
      setEngineMatches(0, 0)
      return
    }

    // 分屏下切换了搜索目标侧：清掉另一侧上一次查询的装饰，避免两边
    // 同时挂着新旧两套高亮（侧栏搜索没有关闭动作来统一清理）。
    if (lastCmSearchService && lastCmSearchService !== service) lastCmSearchService.clear()
    if (lastCrepeSearchService && lastCrepeSearchService !== service) lastCrepeSearchService.clear()

    const result = service.search({
      search: searchQuery.value,
      caseSensitive: options.caseSensitive,
      wholeWord: options.wholeWord,
      regexp: options.regex
    }, { select })

    setEngineMatches(result.total, result.current)
  }

  function escapeRegExp(string: string): string {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }

  /**
   * 文档变化后的计数刷新：自写共享态的服务（Crepe 插件 apply Path 2 已
   * 随事务重算并回填 searchStore）跳过重查——否则一次编辑触发插件与门面
   * 双份全量匹配；CM 路径不写共享态，保留重查回填。
   */
  function refreshAfterDocChange() {
    if (!searchQuery.value.trim() || searchScope.value !== 'file') return
    if (getActiveSearchService()?.selfWritesStoreOnDocChange) return
    updateEditorHighlight(false)
  }

  const searchError = ref<'invalidRegex' | 'matchEmpty' | null>(null)

  function buildSearchPattern(): RegExp | null {
    searchError.value = null
    if (!searchQuery.value.trim()) return null
    let pattern = options.regex ? searchQuery.value : escapeRegExp(searchQuery.value)
    if (options.wholeWord) pattern = `\\b${pattern}\\b`
    try {
      const regex = new RegExp(pattern, options.caseSensitive ? 'g' : 'gi')
      // 与编辑器内查找保持一致：能匹配空串的正则会让高亮/替换死循环。
      if (regex.test('')) {
        regex.lastIndex = 0
        searchError.value = 'matchEmpty'
        return null
      }
      regex.lastIndex = 0
      return regex
    } catch {
      searchError.value = 'invalidRegex'
      return null
    }
  }

  function highlightMatch(text: string, match: string, startIndex: number): string {
    const before = text.substring(0, startIndex)
    const after = text.substring(startIndex + match.length)
    const escapedMatch = xssSanitizer.escapeHtml(match)
    return `${xssSanitizer.escapeHtml(before)}<mark>${escapedMatch}</mark>${xssSanitizer.escapeHtml(after)}`
  }

  function searchInContent(content: string, pattern: RegExp): SearchMatch[] {
    const matches: SearchMatch[] = []
    const lines = content.split('\n')
    lines.forEach((line, lineIndex) => {
      let match: RegExpExecArray | null
      while ((match = pattern.exec(line)) !== null) {
        const highlightedText = highlightMatch(line, match[0], match.index)
        matches.push({
          line: lineIndex + 1,
          column: match.index + 1,
          text: line,
          highlightedText,
          startIndex: match.index,
          endIndex: match.index + match[0].length
        })
      }
    })
    return matches
  }

  function performSearch() {
    const pattern = buildSearchPattern()
    if (!pattern) {
      results.value = []
      if (searchScope.value === 'file') {
        // 计数归零必须以引擎为准：有引擎才清（clear+写共享态），无引擎不动
        if (getActiveSearchService()) {
          clearEditorSearch()
          setEngineMatches(0, 0)
        }
      } else {
        localTotalMatches.value = 0
        localCurrentMatchIndex.value = 0
      }
      return
    }

    isSearching.value = true
    results.value = []

    if (searchScope.value === 'file') {
      // Single search path: searchService is the source of truth
      // （file 范围计数由引擎独写共享态，此处不预清零，避免清掉引擎真值）
      updateEditorHighlight()
      // 浮动查找只显示计数，不渲染结果列表。
      // 侧栏优先使用引擎命中生成片段式结果，保证列表与高亮/计数一一对应；
      // 仅图片/纯文本 viewer 等无引擎场景回退到源码行结果。
      if (searchMode.value === 'sidebar' && !buildEngineResults()) {
        searchInActiveFile(pattern)
      }
      isSearching.value = false
    } else if (searchScope.value === 'all') {
      localTotalMatches.value = 0
      localCurrentMatchIndex.value = 0
      searchInAllTabs(pattern)
      isSearching.value = false
    } else {
      localTotalMatches.value = 0
      localCurrentMatchIndex.value = 0
      searchInFolder(pattern)
    }
  }

  function buildEngineResults(): boolean {
    if (searchScope.value !== 'file' || searchMode.value !== 'sidebar') return false
    if (!getActiveSearchService()) return false

    const activeTab = tabsStore.activeTab
    if (!activeTab) {
      results.value = []
      return true
    }

    const engineMatches = searchStore.currentMatches
    if (engineMatches.length === 0) {
      results.value = []
      return true
    }

    const matches: SearchMatch[] = engineMatches.map((match) => {
      const preview = match.preview ?? ''
      const start = Math.min(Math.max(match.previewStart ?? 0, 0), preview.length)
      const end = Math.min(Math.max(match.previewEnd ?? start, start), preview.length)
      const highlightedText = `${xssSanitizer.escapeHtml(preview.slice(0, start))}<mark>${xssSanitizer.escapeHtml(preview.slice(start, end))}</mark>${xssSanitizer.escapeHtml(preview.slice(end))}`
      const kindLabel = match.kind === 'code'
        ? t('search.kindCode')
        : match.kind === 'source'
          ? t('search.kindSource')
          : t('search.kindText')

      return {
        line: 0,
        column: 0,
        text: preview,
        highlightedText,
        startIndex: start,
        endIndex: end,
        engine: true,
        kindLabel,
        preview,
      }
    })

    results.value = [{
      file: activeTab.id,
      fileName: activeTab.title,
      filePath: activeTab.filePath || undefined,
      matches,
    }]
    expandedFiles.value.add(activeTab.id)
    return true
  }

  function searchInActiveFile(pattern: RegExp) {
    const activeTab = tabsStore.activeTab
    if (!activeTab) {
      results.value = []
      isSearching.value = false
      return
    }
    const matches = searchInContent(activeTab.content, pattern)
    if (matches.length > 0) {
      results.value = [{ file: activeTab.id, fileName: activeTab.title, filePath: activeTab.filePath || undefined, matches }]
      expandedFiles.value.add(activeTab.id)
    } else {
      results.value = []
    }
    // 有编辑器搜索服务时，计数以引擎为准（WYSIWYG 可跨 inline mark 命中，
    // 源码正则会少算）；只有无引擎的 viewer/纯文本场景才用源码匹配兜底计数。
    if (!getActiveSearchService()) {
      setEngineMatches(matches.length, matches.length > 0 ? 0 : -1)
    }
    isSearching.value = false
  }

  function searchInAllTabs(pattern: RegExp) {
    const allTabs = tabsStore.getAllTabs()
    const searchResults: SearchResult[] = []
    let total = 0
    allTabs.forEach(tab => {
      const matches = searchInContent(tab.content, pattern)
      if (matches.length > 0) {
        searchResults.push({ file: tab.id, fileName: tab.title, filePath: tab.filePath || undefined, matches })
        total += matches.length
      }
    })
    results.value = searchResults
    localTotalMatches.value = total
    if (searchResults.length > 0) expandedFiles.value.add(searchResults[0].file)
  }

  function searchInFolder(pattern: RegExp) {
    const folderPath = fileStore.currentFolder
    if (!folderPath) {
      results.value = []
      isSearching.value = false
      return
    }
    if (window.electronAPI) {
      isSearching.value = true
      const searchOptions = {
        caseSensitive: options.caseSensitive,
        wholeWord: options.wholeWord,
        useRegex: options.regex,
        // 支持 "*.md, *.txt" 这种逗号分隔写法；留空使用主进程默认范围
        includePatterns: options.include
          ? options.include.split(',').map(s => s.trim()).filter(Boolean)
          : undefined,
        excludePatterns: options.exclude
          ? options.exclude.split(',').map(s => s.trim()).filter(Boolean)
          : ['node_modules', '.git', 'dist']
      }
      window.electronAPI.searchInDirectory(folderPath, searchQuery.value, searchOptions).then(response => {
        if (response && response.success && response.data) {
          const groupedByFile = new Map<string, SearchResult>()
          response.data.forEach((result: { filePath: string; lineNumber: number; lineContent: string; matchStart: number; matchEnd: number }) => {
            const fileName = result.filePath.split(/[/\\]/).pop() || result.filePath
            if (!groupedByFile.has(result.filePath)) {
              groupedByFile.set(result.filePath, { file: result.filePath, fileName, filePath: result.filePath, matches: [] })
            }
            const existing = groupedByFile.get(result.filePath)!
            const matchText = result.lineContent.substring(result.matchStart, result.matchEnd)
            const highlightedText = highlightMatch(result.lineContent, matchText, result.matchStart)
            existing.matches.push({ line: result.lineNumber, column: result.matchStart + 1, text: result.lineContent, highlightedText, startIndex: result.matchStart, endIndex: result.matchEnd })
          })
          const searchResults = Array.from(groupedByFile.values())
          results.value = searchResults
          localTotalMatches.value = searchResults.reduce((sum, r) => sum + r.matches.length, 0)
          if (searchResults.length > 0) expandedFiles.value.add(searchResults[0].file)
        }
      }).catch(error => {
        console.error('Search in directory failed:', error)
      }).finally(() => {
        isSearching.value = false
      })
    } else {
      const allTabs = tabsStore.getAllTabs()
      const searchResults: SearchResult[] = []
      let total = 0
      allTabs.filter(tab => tab.filePath && tab.filePath.startsWith(folderPath)).forEach(tab => {
        const matches = searchInContent(tab.content, pattern)
        if (matches.length > 0) {
          searchResults.push({ file: tab.id, fileName: tab.title, filePath: tab.filePath || undefined, matches })
          total += matches.length
        }
      })
      results.value = searchResults
      localTotalMatches.value = total
      if (searchResults.length > 0) expandedFiles.value.add(searchResults[0].file)
      isSearching.value = false
    }
  }

  function acquireNavigateLock() {
    isNavigating = true
    if (navigateLockTimer) clearTimeout(navigateLockTimer)
    navigateLockTimer = setTimeout(() => { isNavigating = false }, NAVIGATE_LOCK_MS)
  }

  function navigateNext() {
    acquireNavigateLock()
    if (searchScope.value === 'file') {
      const service = getActiveSearchService()
      if (service) {
        const result = service.findNext()
        setEngineMatches(result.total, result.current)
      }
    } else {
      if (totalMatches.value === 0) return
      localCurrentMatchIndex.value = (localCurrentMatchIndex.value + 1) % totalMatches.value
      scrollToMatch(localCurrentMatchIndex.value)
    }
  }

  function navigatePrev() {
    acquireNavigateLock()
    if (searchScope.value === 'file') {
      const service = getActiveSearchService()
      if (service) {
        const result = service.findPrev()
        setEngineMatches(result.total, result.current)
      }
    } else {
      if (totalMatches.value === 0) return
      localCurrentMatchIndex.value = localCurrentMatchIndex.value === 0 ? totalMatches.value - 1 : localCurrentMatchIndex.value - 1
      scrollToMatch(localCurrentMatchIndex.value)
    }
  }

  // 全局结果里的 index 是「跨文件的扁平 match 序号」，不是文件序号：
  // 先遍历分组把它换成 (文件, 该文件内的第几处)。
  function scrollToMatch(index: number) {
    let remaining = index
    for (const result of results.value) {
      if (remaining < result.matches.length) {
        void revealMatch(result, result.matches[remaining])
        return
      }
      remaining -= result.matches.length
    }
  }

  function getRevealSearchService(): SearchService | null {
    try {
      const gateway = getEditorServiceGateway()
      return gateway.getViewMode() === 'source'
        ? gateway.getCMSearchService()
        : new CrepeSearchService(() => gateway.getView())
    } catch {
      // 单测/无编辑器环境（gateway 未初始化）：跳转定位退化为仅打开文件。
      return null
    }
  }

  async function waitForEditorView(tabId: string, timeoutMs = 2000): Promise<boolean> {
    const gateway = getEditorServiceGateway()
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      if (tabsStore.activeTabId === tabId && gateway.getView()) return true
      await new Promise(resolve => setTimeout(resolve, 50))
    }
    return false
  }

  /**
   * 打开/切换到命中的文件，并把编辑器定位到该文件内的第 N 处匹配。
   *
   * 之前只做 `tabs.find(t => t.id === result.file)`：folder 范围的结果里
   * `file` 是**文件路径**而不是 tab id，点一下毫无反应；即便切到了 tab，
   * 也没有任何滚动/选中，用户看不到命中的那一行。
   */
  async function revealMatch(result: SearchResult, match: SearchMatch): Promise<void> {
    const allTabs = tabsStore.getAllTabs()
    const targetPath = result.filePath ?? result.file
    let tab = allTabs.find(t => t.id === result.file)
      ?? allTabs.find(t => t.filePath === targetPath)

    if (!tab && result.filePath) {
      // openRecentFile：已在本窗口打开→切换；已在其他窗口打开→聚焦那个窗口；
      // 否则读文件并新建 tab。返回 null 表示"已在别处处理"，直接结束。
      const opened = await tabService.openRecentFile(result.filePath)
      if (!opened) return
      tab = opened
    }
    if (!tab) return

    if (tabsStore.activeTabId !== tab.id) {
      tabsStore.switchTab(tab.id)
    }

    const indexInFile = Math.max(0, result.matches.indexOf(match))
    const service = getRevealSearchService()
    if (!service) return
    if (!await waitForEditorView(tab.id)) return

    // 清掉上一次查询残留的 activeIndex，保证从第一处开始数。
    service.clear()
    const found = service.search(getSearchConfig())
    if (found.total === 0) return
    for (let i = 0; i < indexInFile && i < found.total - 1; i++) {
      service.findNext()
    }

    // 从侧栏点结果后焦点还在结果列表上，用户接着敲字会落进搜索框而不是正文。
    if (getEditorServiceGateway().getViewMode() !== 'source') {
      getEditorServiceGateway().focus()
    }
  }

  function replaceSingle() {
    if (searchScope.value === 'file') {
      const service = getActiveSearchService()
      if (service) {
        const result = service.replaceNext(replaceQuery.value)
        setEngineMatches(result.total, result.current)
        // replaceNext already recomputes matches and sets activeIndex correctly.
        // scheduleReplaceRefresh removed — it would overwrite activeIndex with 0.
      }
    } else {
      if (totalMatches.value === 0) return
      const activeTab = tabsStore.activeTab
      if (!activeTab) return
      const pattern = buildSearchPattern()
      if (!pattern) return
      const newContent = activeTab.content.replace(pattern, replaceQuery.value)
      tabsStore.updateTab(activeTab.id, { content: newContent, isDirty: true })
      performSearch()
    }
  }

  function replaceAll() {
    if (searchScope.value === 'file') {
      const service = getActiveSearchService()
      if (service) {
        const result = service.replaceAll(replaceQuery.value)
        if (result.replaced > 0) {
          // Issue 2 fix: 等待 ProseMirror 内容同步后再重新搜索
          scheduleReplaceRefresh()
        }
      }
    } else if (searchScope.value === 'all') {
      replaceInAllTabs()
    } else if (searchScope.value === 'folder') {
      replaceInFolder()
    }
  }

  // Issue 2 fix: 替换后等待 ProseMirror markdown 同步，再刷新搜索高亮
  function scheduleReplaceRefresh() {
    if (replaceRefreshTimer) clearTimeout(replaceRefreshTimer)
    // markdownUpdated 有 200ms debounce，等 300ms 确保 content 已同步
    replaceRefreshTimer = setTimeout(() => {
      refreshAfterDocChange()
    }, REPLACE_REFRESH_DELAY_MS)
  }

  function replaceInActiveFile() {
    const activeTab = tabsStore.activeTab
    if (!activeTab) return
    const pattern = buildSearchPattern()
    if (!pattern) return
    const newContent = activeTab.content.replace(pattern, replaceQuery.value)
    tabsStore.updateTab(activeTab.id, { content: newContent, isDirty: true })
    performSearch()
  }

  function replaceInAllTabs() {
    const pattern = buildSearchPattern()
    if (!pattern) return
    let replaceCount = 0
    const allTabs = tabsStore.getAllTabs()
    allTabs.forEach((tab) => {
      const matches = tab.content.match(pattern)
      if (matches) {
        const newContent = tab.content.replace(pattern, replaceQuery.value)
        tabsStore.updateTab(tab.id, { content: newContent, isDirty: true })
        replaceCount += matches.length
      }
    })
    if (replaceCount > 0) toast.success(t('search.replaced', { count: replaceCount }))
    performSearch()
  }

  function replaceInFolder() {
    // 文件夹范围替换需要后端支持，这里暂时只处理已打开的标签页
    const pattern = buildSearchPattern()
    if (!pattern) return
    const folderPath = fileStore.currentFolder
    if (!folderPath) return
    
    let replaceCount = 0
    const allTabs = tabsStore.getAllTabs()
    allTabs.filter(tab => tab.filePath && tab.filePath.startsWith(folderPath)).forEach((tab) => {
      const matches = tab.content.match(pattern)
      if (matches) {
        const newContent = tab.content.replace(pattern, replaceQuery.value)
        tabsStore.updateTab(tab.id, { content: newContent, isDirty: true })
        replaceCount += matches.length
      }
    })
    if (replaceCount > 0) toast.success(t('search.replaced', { count: replaceCount }))
    performSearch()
  }

  function toggleExpand(file: string) {
    if (expandedFiles.value.has(file)) expandedFiles.value.delete(file)
    else expandedFiles.value.add(file)
  }

  function handleMatchClick(result: SearchResult, match: SearchMatch) {
    void revealMatch(result, match)
    if (searchMode.value === 'floating') {
      linkedFromGlobalSearch.value = true
      searchScope.value = 'file'
      if (linkResetTimer) clearTimeout(linkResetTimer)
      linkResetTimer = setTimeout(() => {
        linkedFromGlobalSearch.value = false
      }, LINK_RESET_DELAY_MS)
    }
  }

  function linkToCurrentFile() {
    if (!searchQuery.value.trim() || searchScope.value === 'file') return
    searchScope.value = 'file'
    linkedFromGlobalSearch.value = true
    performSearch()
    if (linkResetTimer) clearTimeout(linkResetTimer)
    linkResetTimer = setTimeout(() => {
      linkedFromGlobalSearch.value = false
    }, LINK_RESET_DELAY_MS)
  }

  function setSearchScope(scope: SearchScope) {
    searchScope.value = scope
    if (searchQuery.value) {
      performSearch()
      if (scope !== 'file' && getActiveSearchService()) {
        clearEditorSearch()
        setEngineMatches(0, 0)
      }
    }
  }

  function show(mode: SearchMode = 'sidebar') {
    isVisible.value = true
    searchMode.value = mode
    if (mode === 'floating') {
      searchScope.value = 'file'
    }
    // Clear previous search state to reset active highlight
    if (searchQuery.value.trim()) {
      clearEditorSearch()
      if (getActiveSearchService()) setEngineMatches(0, 0)
    }
  }

  function hide() {
    isVisible.value = false
    searchQuery.value = ''
    replaceQuery.value = ''
    localTotalMatches.value = 0
    localCurrentMatchIndex.value = 0
    results.value = []
    expandedFiles.value.clear()
    clearEditorSearch()
    if (getActiveSearchService()) setEngineMatches(0, 0)
  }

  const debouncedSearch = debounce(() => {
    performSearch()
  }, SEARCH_DEBOUNCE_MS)

  function handleSearchInput() {
    debouncedSearch()
  }

  // 监听搜索选项变化，自动触发重新搜索
  watch(
    () => [options.caseSensitive, options.wholeWord, options.regex],
    () => {
      if (searchQuery.value.trim()) {
        performSearch()
      }
    }
  )

  // 包含/排除模式是逐字输入的，防抖后再重查，避免每敲一个字符跑一次 ripgrep
  watch(
    () => [options.include, options.exclude],
    () => {
      if (searchQuery.value.trim()) {
        debouncedSearch()
      }
    }
  )

  // 切换 tab 后，file 范围的引擎计数/高亮属于新编辑器：不带选区重查一次，
  // 避免共享计数里残留旧 tab 的 n/N（插件态 per-tab，store 全局）。
  watch(
    () => tabsStore.activeTabId,
    () => {
      if (searchScope.value === 'file' && searchQuery.value.trim()) {
        updateEditorHighlight(false)
      }
    }
  )

  let unsubscribeContentChanged: (() => void) | null = null

  onMounted(() => {
    document.addEventListener('focusin', onSidebarEditorFocusIn)
    // 监听内容变化事件，当文档内容变化时更新搜索高亮
    // Issue 1 fix: 导航期间跳过，避免 navigateNext 的选区变化触发
    // CONTENT_CHANGED → updateEditorHighlight 重置 totalMatches
    unsubscribeContentChanged = eventBus.on(AppEvents.CONTENT_CHANGED, () => {
      if (isNavigating) {
        return
      }
      refreshAfterDocChange()
    })
  })

  onUnmounted(() => {
    document.removeEventListener('focusin', onSidebarEditorFocusIn)
    unsubscribeContentChanged?.()
    clearEditorSearch()
    if (navigateLockTimer) clearTimeout(navigateLockTimer)
    if (replaceRefreshTimer) clearTimeout(replaceRefreshTimer)
    if (linkResetTimer) clearTimeout(linkResetTimer)
    debouncedSearch.cancel()
  })

  return {
    isVisible,
    searchQuery,
    replaceQuery,
    isSearching,
    results,
    totalMatches,
    currentMatchIndex,
    matchCount,
    currentResult,
    searchScope,
    searchMode,
    linkedFromGlobalSearch,
    options,
    expandedFiles,
    performSearch,
    updateEditorHighlight,
    navigateNext,
    navigatePrev,
    replaceSingle,
    replaceAll,
    replaceInActiveFile,
    replaceInAllTabs,
    searchError,
    replaceInFolder,
    toggleExpand,
    handleMatchClick,
    setSearchScope,
    linkToCurrentFile,
    show,
    hide,
    handleSearchInput,
    debouncedSearch
  }
}
