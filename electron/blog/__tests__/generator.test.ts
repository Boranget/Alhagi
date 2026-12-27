import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { buildBlog, detectBlog } from '../index'
import type { BlogBuildResult, BlogSiteInfo } from '../index'
import { MANIFEST_NAME } from '../manifest'
import {
  createBlogFixture,
  createTempDir,
  pathExists,
  readText,
  removeTempDir,
  writeText,
  type BlogFixture,
} from './helpers'

interface SearchItem {
  title: string
  url: string
  date: string
  categories: string[]
  tags: string[]
  content: string
}

function resolveHref(outputDir: string, pageDir: string, href: string): string {
  const clean = href.split('#')[0]?.split('?')[0] ?? ''
  const decoded = clean
    .split('/')
    .map((segment) => {
      try {
        return decodeURIComponent(segment)
      } catch {
        return segment
      }
    })
    .join('/')
  return path.resolve(outputDir, pageDir, decoded)
}

function hasWarning(warnings: string[], ...fragments: string[]): boolean {
  return warnings.some((warning) => fragments.every((fragment) => warning.includes(fragment)))
}

describe('buildBlog fixture', () => {
  let fixture: BlogFixture
  let site: BlogSiteInfo | null
  let result: BlogBuildResult

  beforeAll(async () => {
    fixture = await createBlogFixture()
    site = await detectBlog(fixture.root)
    result = await buildBlog(fixture.root)
  })

  afterAll(async () => {
    await fixture?.cleanup()
  })

  it('识别博客信息与文章数量', () => {
    expect(site).not.toBeNull()
    expect(site?.title).toBe('测试博客')
    expect(site?.subtitle).toBe('记录与分享')
    expect(site?.author).toBe('测试作者')
    expect(site?.postCount).toBe(5)
    expect(site?.outputDir).toBe(fixture.outputDir)
  })

  it('生成页面、分页、索引与主题资源', async () => {
    expect(result.postCount).toBe(5)
    expect(result.outputDir).toBe(fixture.outputDir)
    expect(result.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)

    const expected = [
      'index.html',
      'page/2/index.html',
      'page/3/index.html',
      'archives/index.html',
      'categories/index.html',
      'tags/index.html',
      'search.json',
      'rss.xml',
      'assets/css/style.css',
      'assets/js/app.js',
      '2024/01/02/中文标题测试/index.html',
      '2023/12/07/第二篇文章/index.html',
      'categories/笔记/index.html',
      'tags/中文标签/index.html',
      'archives/index.html',
      MANIFEST_NAME,
    ]
    for (const relative of expected) {
      expect(await pathExists(fixture.outputDir, relative), relative).toBe(true)
    }
  })

  it('草稿、_drafts 与隐藏目录不生成', async () => {
    const search = JSON.parse(
      await readText(fixture.outputDir, 'search.json')
    ) as SearchItem[]
    const titles = search.map((item) => item.title)
    expect(titles).toEqual(['中文标题测试', '第二篇文章', '第三篇', '内部', 'broken'])
    expect(titles.join()).not.toContain('草稿')
    expect(titles.join()).not.toContain('隐藏目录')
    expect(await pathExists(fixture.outputDir, '2025/01/01/草稿/index.html')).toBe(false)
  })

  it('日期降序，无效 YAML 文章保留并报告', () => {
    expect(result.warnings.some((warning) => warning.includes('broken.md') && warning.includes('YAML'))).toBe(true)
    expect(hasWarning(result.warnings, 'broken.md', 'date')).toBe(true)
    expect(hasWarning(result.warnings, 'third.md', 'Hexo 标签')).toBe(true)
    expect(hasWarning(result.warnings, 'none.png', '资源不存在')).toBe(true)
  })

  it('中文路径在磁盘保留原文，链接使用相对路径', async () => {
    const home = await readText(fixture.outputDir, 'index.html')
    expect(home).toContain('测试博客 - 记录与分享')
    expect(home).toContain('page/2/index.html')
    expect(home).toContain('assets/posts/002/images/pic.png')
    expect(home).not.toMatch(/(?:href|src)="\//)

    const post = await readText(fixture.outputDir, '2024/01/02/中文标题测试/index.html')
    expect(post).not.toMatch(/(?:href|src)="\//)
    expect(post).toContain('../../../../assets/css/style.css')

    const postDir = '2024/01/02/中文标题测试'
    const imageSrc = /<img[^>]+src="([^"]+)"/.exec(post)?.[1]
    expect(imageSrc).toBeTruthy()
    const imagePath = resolveHref(fixture.outputDir, postDir, imageSrc ?? '')
    await expect(fs.access(imagePath)).resolves.toBeUndefined()
    expect(decodeURIComponent(imageSrc ?? '')).toContain('中文图.png')
  })

  it('封面、图片与附件按相对结构复制', async () => {
    expect(await pathExists(fixture.outputDir, 'assets/posts/002/images/pic.png')).toBe(true)
    expect(await pathExists(fixture.outputDir, 'assets/posts/001/中文图.png')).toBe(true)
    expect(await pathExists(fixture.outputDir, 'assets/posts/002/files/notes.txt')).toBe(true)

    const post = await readText(fixture.outputDir, '2023/12/07/第二篇文章/index.html')
    const attachment = /href="([^"]*files\/notes\.txt[^"]*)"/.exec(post)?.[1]
    expect(attachment).toBeTruthy()
    const attachmentPath = resolveHref(
      fixture.outputDir,
      '2023/12/07/第二篇文章',
      attachment ?? ''
    )
    expect(attachmentPath).toBe(
      path.join(fixture.outputDir, 'assets', 'posts', '002', 'files', 'notes.txt')
    )

    // 缺失图片保留原引用，不产生裂图的假路径
    expect(post).toContain('images/none.png')
  })

  it('归档、分类、标签与 RSS 内容正确', async () => {
    const archive = await readText(fixture.outputDir, 'archives/index.html')
    for (const year of ['2024', '2023', '2022', '2021', '2020']) {
      expect(archive).toContain(year)
    }

    const category = await readText(fixture.outputDir, 'categories/笔记/index.html')
    expect(category).toContain('第三篇')
    expect(category).toContain('第二篇文章')

    const rss = await readText(fixture.outputDir, 'rss.xml')
    expect(rss).toContain('<rss version="2.0">')
    expect(rss).toContain('https://example.com/blog/2024/01/02/')
    expect(rss).toContain('<category>笔记</category>')
  })

  it('搜索索引 URL 指向 index.html 且已编码', async () => {
    const search = JSON.parse(
      await readText(fixture.outputDir, 'search.json')
    ) as SearchItem[]
    const chinese = search.find((item) => item.title === '中文标题测试')
    expect(chinese?.url).toBe('2024/01/02/%E4%B8%AD%E6%96%87%E6%A0%87%E9%A2%98%E6%B5%8B%E8%AF%95/index.html')
    expect(chinese?.content).toContain('中文')
  })

  it('清单记录全部生成文件且文件存在', async () => {
    const manifest = JSON.parse(
      await readText(fixture.outputDir, MANIFEST_NAME)
    ) as { version: number; files: string[] }
    expect(manifest.version).toBe(1)
    expect(manifest.files).toContain('index.html')
    expect(manifest.files).toContain('search.json')
    expect(manifest.files).toContain('assets/posts/001/中文图.png')
    for (const relative of manifest.files) {
      expect(await pathExists(fixture.outputDir, relative), relative).toBe(true)
    }
  })
})

describe('增量构建与安全清理', () => {
  let fixture: BlogFixture

  beforeAll(async () => {
    fixture = await createBlogFixture()
    await buildBlog(fixture.root)
    await writeText(fixture.outputDir, 'keep.txt', 'user file')
    await fs.rm(path.join(fixture.root, 'source/_posts/third.md'))
  })

  afterAll(async () => {
    await fixture?.cleanup()
  })

  it('删除已移除文章页面，保留未知文件并提示', async () => {
    const result = await buildBlog(fixture.root)
    expect(result.postCount).toBe(4)
    expect(await pathExists(fixture.outputDir, '2022/05/06/第三篇/index.html')).toBe(false)
    expect(await pathExists(fixture.outputDir, 'keep.txt')).toBe(true)
    expect(hasWarning(result.warnings, 'keep.txt')).toBe(false)
    expect(result.warnings.some((warning) => warning.includes('非 Alhagi 管理的文件'))).toBe(true)

    const manifest = JSON.parse(
      await readText(fixture.outputDir, MANIFEST_NAME)
    ) as { files: string[] }
    expect(manifest.files.some((file) => file.includes('第三篇'))).toBe(false)
  })
})

describe('输出目录安全', () => {
  const cleanups: Array<() => Promise<void>> = []

  afterAll(async () => {
    await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()))
  })

  async function makeBlog(blogJson: Record<string, unknown>): Promise<string> {
    const root = await createTempDir('alhagi-blog-safety-')
    cleanups.push(() => removeTempDir(root))
    await writeText(root, 'blog.json', JSON.stringify(blogJson))
    await writeText(root, 'posts/a.md', '---\ntitle: A\ndate: 2024-01-01\n---\n正文')
    return root
  }

  it('拒绝输出到文章源目录内', async () => {
    const root = await makeBlog({ sourceDir: 'posts', outputDir: 'posts/out' })
    await expect(buildBlog(root)).rejects.toThrow(/输出目录/)
  })

  it('拒绝输出目录等于文章源目录', async () => {
    const root = await makeBlog({ sourceDir: 'posts', outputDir: 'posts' })
    await expect(buildBlog(root)).rejects.toThrow(/输出目录/)
  })

  it('绝对路径与越界 outputDir 回退到默认目录', async () => {
    const root = await makeBlog({ sourceDir: 'posts', outputDir: '../outside' })
    const result = await buildBlog(root)
    expect(result.outputDir).toBe(path.join(root, 'blog-output'))
    expect(await pathExists(root, 'blog-output/index.html')).toBe(true)
    expect(await pathExists(path.join(root, '..'), 'outside')).toBe(false)
    expect(result.warnings.some((warning) => warning.includes('outputDir'))).toBe(true)
  })

  it('普通目录构建失败', async () => {
    const root = await createTempDir('alhagi-blog-plain-')
    cleanups.push(() => removeTempDir(root))
    await writeText(root, 'readme.md', '# not a blog')
    await expect(buildBlog(root)).rejects.toThrow(/不是博客目录/)
  })
})
