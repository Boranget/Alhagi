// ============================================================
// Blog 分类 / 标签索引
// ============================================================

import { slugifyTitle } from './permalink'
import type { BlogPost, BlogTaxonomies, TaxonomyEntry } from './types'

function uniqueSlug(name: string, used: Set<string>): string {
  const base = slugifyTitle(name)
  let slug = base
  let suffix = 2
  while (used.has(slug)) {
    slug = `${base}-${suffix}`
    suffix += 1
  }
  used.add(slug)
  return slug
}

function buildEntries(
  posts: BlogPost[],
  pick: (post: BlogPost) => string[],
  prefix: string
): TaxonomyEntry[] {
  const groups = new Map<string, BlogPost[]>()
  for (const post of posts) {
    for (const name of pick(post)) {
      const bucket = groups.get(name)
      if (bucket) {
        bucket.push(post)
      } else {
        groups.set(name, [post])
      }
    }
  }

  const used = new Set<string>()
  const entries: TaxonomyEntry[] = [...groups.entries()].map(([name, bucket]) => {
    const slug = uniqueSlug(name, used)
    return {
      name,
      slug,
      count: bucket.length,
      route: `${prefix}/${slug}/`,
      posts: bucket,
    }
  })

  entries.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count
    return a.name.localeCompare(b.name, 'zh-Hans-CN')
  })
  return entries
}

export function buildTaxonomies(posts: BlogPost[]): BlogTaxonomies {
  return {
    categories: buildEntries(posts, (post) => post.categories, 'categories'),
    tags: buildEntries(posts, (post) => post.tags, 'tags'),
  }
}
