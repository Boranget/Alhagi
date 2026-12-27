import { afterEach, describe, expect, it } from 'vitest'
import path from 'node:path'
import { detectBlog } from '../detect'
import { createTempDir, removeTempDir, writeText } from './helpers'

const cleanups: Array<() => Promise<void>> = []

async function tempRoot(): Promise<string> {
  const root = await createTempDir('alhagi-detect-')
  cleanups.push(() => removeTempDir(root))
  return root
}

afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()))
})

describe('detectBlog', () => {
  it('普通目录返回 null', async () => {
    const root = await tempRoot()
    await writeText(root, 'readme.md', '# hello')
    expect(await detectBlog(root)).toBeNull()
  })

  it('只有 _config.yml 但没有 source/_posts 时返回 null', async () => {
    const root = await tempRoot()
    await writeText(root, '_config.yml', 'title: Hexo\n')
    expect(await detectBlog(root)).toBeNull()
  })

  it('_config.yml + source/_posts 识别为博客', async () => {
    const root = await tempRoot()
    await writeText(root, '_config.yml', 'title: Hexo 博客\nauthor: 作者\n')
    await writeText(root, 'source/_posts/a.md', '---\ntitle: A\n---\n正文')

    const info = await detectBlog(root)
    expect(info).not.toBeNull()
    expect(info?.title).toBe('Hexo 博客')
    expect(info?.author).toBe('作者')
    expect(info?.postCount).toBe(1)
    expect(info?.sourceDir).toBe(path.join(root, 'source', '_posts'))
    expect(info?.outputDir).toBe(path.join(root, 'blog-output'))
  })

  it('blog.json 显式优先，且可覆盖 _config.yml', async () => {
    const root = await tempRoot()
    await writeText(
      root,
      '_config.yml',
      'title: Hexo 标题\nsubtitle: Hexo 副标题\nper_page: 3\n'
    )
    await writeText(
      root,
      'blog.json',
      JSON.stringify({ title: 'Alhagi 标题', subtitle: '覆盖副标题', outputDir: 'dist-site' })
    )
    await writeText(root, 'content/posts/a.md', '---\ntitle: A\n---\n正文')

    const info = await detectBlog(root)
    expect(info?.title).toBe('Alhagi 标题')
    expect(info?.subtitle).toBe('覆盖副标题')
    expect(info?.sourceDir).toBe(path.join(root, 'source', '_posts'))
    expect(info?.outputDir).toBe(path.join(root, 'dist-site'))
    expect(info?.postCount).toBe(0)
  })

  it('blog.json 可指定自定义源目录', async () => {
    const root = await tempRoot()
    await writeText(root, 'blog.json', JSON.stringify({ sourceDir: 'posts' }))
    await writeText(root, 'posts/hello.md', '---\ntitle: Hello\n---\n正文')

    const info = await detectBlog(root)
    expect(info?.postCount).toBe(1)
    expect(info?.sourceDir).toBe(path.join(root, 'posts'))
  })

  it('目录不存在时返回 null', async () => {
    expect(await detectBlog(path.join(await tempRoot(), 'missing'))).toBeNull()
  })
})
