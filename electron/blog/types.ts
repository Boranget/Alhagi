// ============================================================
// Alhagi Blog - 生成器核心类型
// ============================================================
//
// 这里的类型只服务于主进程生成管线，不依赖 Electron；
// 对渲染端暴露的公开结果类型在 index.ts 中按约定形状导出。

export interface BlogThemeSettings {
  accent: string
  since: number | null
  announcement: string
  subtitle: string[]
}

export interface BlogConfig {
  /** 博客根目录（绝对路径） */
  root: string
  /** 文章源目录（绝对路径） */
  sourceDir: string
  /** 输出目录（绝对路径） */
  outputDir: string
  title: string
  subtitle: string
  author: string
  description: string
  language: string
  /** 站点绝对 URL，可为空 */
  url: string
  perPage: number
  /** Hexo 风格永久链接模板，已完成合法性归一化 */
  permalink: string
  postAssetFolder: boolean
  theme: BlogThemeSettings
}

export interface TocItem {
  depth: number
  id: string
  text: string
}

/** 扫描阶段产出的文章：正文尚未渲染 */
export interface PostSeed {
  sourcePath: string
  /** 相对于 sourceDir 的 POSIX 路径，用于稳定排序与警告信息 */
  relativePath: string
  title: string
  date: Date
  updated: Date | null
  tags: string[]
  categories: string[]
  description: string
  /** frontmatter 中声明的封面，原样保存，渲染时按资产处理 */
  cover: string | null
  slugOverride: string | null
  permalinkOverride: string | null
  body: string
  /** 文章资源目录名（assets/posts/NNN），按排序结果分配 */
  assetDir: string
  /** 永久链接路由，如 2023/12/07/title/ */
  route: string
}

export interface BlogPost extends PostSeed {
  /** 渲染后的 HTML（图片/附件已改写为相对路径） */
  html: string
  toc: TocItem[]
  /** 纯文本摘要 */
  excerpt: string
  wordCount: number
  readingTime: number
  /** 封面在输出目录中的站点相对路径（未编码），远程封面则为 null */
  coverAsset: string | null
  /** 远程封面 URL；与 coverAsset 互斥 */
  coverRemote: string | null
}

export interface TaxonomyEntry {
  name: string
  slug: string
  count: number
  route: string
  posts: BlogPost[]
}

export interface BlogTaxonomies {
  categories: TaxonomyEntry[]
  tags: TaxonomyEntry[]
}

export interface SiteRenderContext {
  config: BlogConfig
  posts: BlogPost[]
  categories: TaxonomyEntry[]
  tags: TaxonomyEntry[]
  /** 最近更新（已按日期倒序），供侧栏使用 */
  recent: BlogPost[]
  totalWords: number
}

/** 输出文件：相对 outputDir 的 POSIX 路径 + 内容 */
export interface GeneratedFile {
  path: string
  content: string
}

/** 需要从源目录复制到输出目录的资源 */
export interface AssetCopy {
  /** 源文件绝对路径 */
  source: string
  /** 相对 outputDir 的 POSIX 路径 */
  target: string
}

export interface MarkdownAssetRef {
  id: number
  kind: 'image' | 'link'
  /** Markdown 中原始引用（可能含百分号编码、query/hash） */
  raw: string
  /** 解码、归一化之后、相对文章目录的路径 */
  relative: string
}

export interface RenderedMarkdown {
  html: string
  toc: TocItem[]
  assets: MarkdownAssetRef[]
}

export interface BlogManifest {
  version: 1
  generatedAt: string
  files: string[]
}
