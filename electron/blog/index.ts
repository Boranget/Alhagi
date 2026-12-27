// ============================================================
// Alhagi Blog - 公共 API
// ============================================================
//
// 主进程 BlogService 只依赖这里的 detectBlog / buildBlog；
// 生成器内部不引入 Electron，可单独测试。

export { detectBlog } from './detect'
export type { BlogSiteInfo } from './detect'
export { buildBlog } from './generator'
export type { BlogBuildResult } from './generator'
export type {
  BlogConfig,
  BlogPost,
  BlogThemeSettings,
  BlogTaxonomies,
  TaxonomyEntry,
  TocItem,
} from './types'
