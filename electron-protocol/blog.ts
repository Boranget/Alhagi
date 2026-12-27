// ============================================================
// Blog - 主进程与渲染端共享的博客类型
// ============================================================

export interface BlogSiteInfo {
  root: string
  title: string
  subtitle: string
  author: string
  description: string
  sourceDir: string
  outputDir: string
  postCount: number
}

export interface BlogBuildResult {
  outputDir: string
  postCount: number
  warnings: string[]
  generatedAt: string
}

export interface BlogInitOptions {
  root: string
  title?: string
}
