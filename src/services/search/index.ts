export type { SearchService, SearchResult, ReplaceResult } from './types'
export { CrepeSearchService, searchPlugin, getSearchPlugin, getSearchPluginKey } from './CrepeSearchService'
export { CodeMirrorSearchService, codeMirrorSearchHighlight } from './CodeMirrorSearchService'
export { codeBlockSearchHighlight, clearAllCodeBlockSearch, publishCodeBlockSearchState, resolveBlockLocation } from './codeBlockSearchHighlight'
