import { describe, expect, it } from 'vitest'
import {
  assignRoutes,
  expandPermalink,
  sanitizeSegment,
  slugifyTitle,
} from '../permalink'
import type { PostSeed } from '../types'

const DATE = new Date(2023, 11, 7, 10, 35, 19)

function seed(overrides: Partial<PostSeed>): PostSeed {
  return {
    sourcePath: '',
    relativePath: 'a.md',
    title: '标题',
    date: DATE,
    updated: null,
    tags: [],
    categories: [],
    description: '',
    cover: null,
    slugOverride: null,
    permalinkOverride: null,
    body: '',
    assetDir: '',
    route: '',
    ...overrides,
  }
}

describe('sanitizeSegment', () => {
  it('保留中文并把空白转为 -', () => {
    expect(sanitizeSegment('中文 标题')).toBe('中文-标题')
    expect(slugifyTitle('2FA与TOTP原理及实现')).toBe('2FA与TOTP原理及实现')
  })

  it('移除文件系统非法字符并处理边界', () => {
    expect(sanitizeSegment('a/b:c?d*e')).toBe('a-b-c-d-e')
    expect(sanitizeSegment('  ..  ')).toBe('untitled')
    expect(sanitizeSegment('')).toBe('untitled')
    expect(sanitizeSegment('.hidden.')).toBe('hidden')
  })

  it('规避 Windows 保留名', () => {
    expect(sanitizeSegment('CON')).toBe('_CON')
    expect(sanitizeSegment('com1')).toBe('_com1')
  })
})

describe('expandPermalink', () => {
  const source = { title: '标题', slug: '标题', date: DATE, categories: ['笔记'] }

  it('展开默认占位符', () => {
    expect(expandPermalink(':year/:month/:day/:title/', source)).toBe('2023/12/07/标题/')
  })

  it('支持时间、分类与 slug', () => {
    expect(
      expandPermalink(':year/:month/:day/:hour/:minute/:second/:category/:slug/', source)
    ).toBe('2023/12/07/10/35/19/笔记/标题/')
  })

  it('没有分类时使用 uncategorized', () => {
    expect(expandPermalink(':category/:title/', { ...source, categories: [] })).toBe(
      'uncategorized/标题/'
    )
  })

  it('未知占位符记入 warnings', () => {
    const warnings: string[] = []
    expect(expandPermalink(':year/:unknown/:title/', source, warnings)).toBe('2023/标题/')
    expect(warnings.join()).toContain(':unknown')
  })

  it('模板消毒后不会产生空段或 ..', () => {
    expect(expandPermalink('posts/../:title/', source)).toBe('posts/untitled/标题/')
  })
})

describe('assignRoutes', () => {
  it('URL 冲突时追加后缀并报告', () => {
    const warnings: string[] = []
    const first = seed({ relativePath: 'a.md', title: '同名' })
    const second = seed({ relativePath: 'b.md', title: '同名' })
    const posts = [first, second]

    assignRoutes(posts, ':year/:month/:day/:title/', warnings)

    expect(first.route).toBe('2023/12/07/同名/')
    expect(second.route).toBe('2023/12/07/同名-2/')
    expect(warnings.join()).toContain('URL 冲突')
    expect(warnings.join()).toContain('a.md')
    expect(warnings.join()).toContain('b.md')
  })

  it('frontmatter slug 与 permalink 覆盖默认值', () => {
    const warnings: string[] = []
    const post = seed({ slugOverride: 'custom-slug', permalinkOverride: 'notes/:slug/' })
    assignRoutes([post], ':year/:month/:day/:title/', warnings)
    expect(post.route).toBe('notes/custom-slug/')
    expect(warnings).toEqual([])
  })

  it('忽略外部 URL 形式的 permalink', () => {
    const warnings: string[] = []
    const post = seed({ permalinkOverride: 'https://example.com/post' })
    assignRoutes([post], ':year/:month/:day/:title/', warnings)
    expect(post.route).toBe('2023/12/07/标题/')
    expect(warnings.join()).toContain('外部永久链接')
  })
})
