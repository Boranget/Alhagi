// ============================================================
// Blog 搜索索引
// ============================================================

import { htmlToText, truncateText } from './html'
import { encodeUrlPath, routeToFile } from './url'
import type { BlogPost } from './types'

export interface SearchIndexItem {
  title: string
  url: string
  date: string
  categories: string[]
  tags: string[]
  content: string
}

/** 生成 search.json：URL 相对于输出根目录，带 index.html */
export function renderSearchIndex(posts: BlogPost[]): string {
  const items: SearchIndexItem[] = posts.map((post) => ({
    title: post.title,
    url: encodeUrlPath(routeToFile(post.route)),
    date: post.date.toISOString(),
    categories: post.categories,
    tags: post.tags,
    content: truncateText(htmlToText(post.html), 4000),
  }))
  return JSON.stringify(items)
}
