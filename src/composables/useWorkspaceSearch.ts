import { ref, reactive, computed, onUnmounted, onMounted, watch } from 'vue'
import { useTabsStore } from '@/stores/tabs'
import { useFileExplorerStore } from '@/stores/fileExplorer'
import { useSearchStore } from '../stores/search'
import { SearchConfig, findMatchesInContent } from '@/utils/search'
import { xssSanitizer } from '@/services/xssSanitizer'
import { debounce } from '@/utils/helpers'
import { useSearch } from './useSearch'
import { eventBus as defaultEventBus, AppEvents } from '@/events/eventBus'
import type { IEventBus } from '@core/domain/ports/gateways/IEventBus'
import { useToast } from './useToast'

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
}

export interface SearchResult {
  file: string
  fileName: string
  filePath?: string
  matches: SearchMatch[]
}

export function useWorkspaceSearch(bus?: IEventBus) {
  const eventBus = bus ?? defaultEventBus
  const tabsStore = useTabsStore()
  const fileStore = useFileExplorerStore()
  const searchStore = useSearchStore()
  const searchService = useSearch()
  const toast = useToast()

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
    // 未注入引擎（侧栏实例恒如此）：直接返回，绝不清共享计数——
    // 否则共享后侧栏的空跑会清掉浮动框/引擎的真实计数。
    if (!searchService.value) return

    if (!searchQuery.value.trim()) {
      searchService.value.clear()
      setEngineMatches(0, 0)
      return
    }

    const result = searchService.value.search({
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
    if (searchService.value?.selfWritesStoreOnDocChange) return
    updateEditorHighlight(false)
  }

  function buildSearchPattern(): RegExp | null {
    if (!searchQuery.value.trim()) return null
    let pattern = options.regex ? searchQuery.value : escapeRegExp(searchQuery.value)
    if (options.wholeWord) pattern = `\\b${pattern}\\b`
    try {
      return new RegExp(pattern, options.caseSensitive ? 'g' : 'gi')
    } catch {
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
        if (searchService.value) {
          searchService.value.clear()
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
      // Also populate sidebar results from local regex
      searchInActiveFile(pattern)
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
    // 单文件范围此前只写 results、不写计数，侧栏头部会显示「0 处匹配」但下面列着命中项。
    // searchStore 是引擎共享计数，这里的结果本来就是本次查询的全集，直接同步过去。
    setEngineMatches(matches.length, matches.length > 0 ? 0 : -1)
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
        includePatterns: options.include ? [options.include] : ['.*\\.md$', '.*\\.markdown$', '.*\\.txt$'],
        excludePatterns: options.exclude ? options.exclude.split(',').map(s => s.trim()) : ['node_modules', '.git', 'dist']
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
      if (searchService.value) {
        const result = searchService.value.findNext()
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
      if (searchService.value) {
        const result = searchService.value.findPrev()
        setEngineMatches(result.total, result.current)
      }
    } else {
      if (totalMatches.value === 0) return
      localCurrentMatchIndex.value = localCurrentMatchIndex.value === 0 ? totalMatches.value - 1 : localCurrentMatchIndex.value - 1
      scrollToMatch(localCurrentMatchIndex.value)
    }
  }

  function scrollToMatch(index: number) {
    const match = results.value[index]
    if (!match) return
    const tab = tabsStore.getAllTabs().find(t => t.id === match.file)
    if (tab && tab.id !== tabsStore.activeTabId) {
      tabsStore.switchTab(tab.id)
    }
    const config = getSearchConfig()
    const activeTab = tabsStore.activeTab
    if (activeTab) {
      const matches = findMatchesInContent(activeTab.content, config)
      const matchInfo = matches[index]
      if (matchInfo) {
        tabsStore.updateTab(tabsStore.activeTabId!, { cursor: { from: matchInfo.from, to: matchInfo.to } })
      }
    }
  }

  function replaceSingle() {
    if (searchScope.value === 'file') {
      if (searchService.value) {
        const result = searchService.value.replaceNext(replaceQuery.value)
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
      if (searchService.value) {
        const result = searchService.value.replaceAll(replaceQuery.value)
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
    if (replaceCount > 0) toast.success(`已替换 ${replaceCount} 处匹配`)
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
    if (replaceCount > 0) toast.success(`已替换 ${replaceCount} 处匹配`)
    performSearch()
  }

  function toggleExpand(file: string) {
    if (expandedFiles.value.has(file)) expandedFiles.value.delete(file)
    else expandedFiles.value.add(file)
  }

  function handleMatchClick(result: SearchResult, _match: SearchMatch) {
    const tab = tabsStore.getAllTabs().find(t => t.id === result.file)
    if (tab) {
      tabsStore.switchTab(tab.id)
      if (searchMode.value === 'floating') {
        linkedFromGlobalSearch.value = true
        searchScope.value = 'file'
        if (linkResetTimer) clearTimeout(linkResetTimer)
        linkResetTimer = setTimeout(() => {
          linkedFromGlobalSearch.value = false
        }, LINK_RESET_DELAY_MS)
      }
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
      if (scope !== 'file' && searchService.value) {
        searchService.value.clear()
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
      searchService.value?.clear()
      if (searchService.value) setEngineMatches(0, 0)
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
    searchService.value?.clear()
    if (searchService.value) setEngineMatches(0, 0)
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
    unsubscribeContentChanged?.()
    searchService.value?.clear()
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
