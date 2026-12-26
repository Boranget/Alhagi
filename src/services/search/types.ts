// 搜索服务端口已下沉到 Core 层；此处保留别名，避免调用方大面积改 import。
export type {
  ISearchService,
  ISearchService as SearchService,
  SearchResult,
  ReplaceResult,
} from '@core/domain/ports/services/ISearchService'
