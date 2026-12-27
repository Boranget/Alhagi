// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BlogPreviewServer, resolvePreviewTarget } from '../previewServer'

describe('BlogPreviewServer', () => {
  let root: string
  let output: string
  let server: BlogPreviewServer | null = null

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'alhagi-preview-'))
    output = path.join(root, 'blog-output')
    await fs.mkdir(path.join(output, 'assets', 'css'), { recursive: true })
    await fs.mkdir(path.join(output, '2026', '12', '20', 'hello'), { recursive: true })
    await fs.writeFile(path.join(output, 'index.html'), '<h1>Home</h1>', 'utf-8')
    await fs.writeFile(path.join(output, 'assets', 'css', 'style.css'), 'body{}', 'utf-8')
    await fs.writeFile(
      path.join(output, '2026', '12', '20', 'hello', 'index.html'),
      '<h1>Post</h1>',
      'utf-8',
    )
    await fs.writeFile(path.join(root, 'secret.txt'), 'secret', 'utf-8')
  })

  afterEach(async () => {
    await server?.close()
    server = null
    await fs.rm(root, { recursive: true, force: true })
  })

  it('拒绝路径逃逸与非文件目标', async () => {
    expect(await resolvePreviewTarget(output, '../secret.txt')).toBeNull()
    expect(await resolvePreviewTarget(output, '/%2e%2e/secret.txt')).toBeNull()
    expect(await resolvePreviewTarget(output, 'missing.html')).toBeNull()
    expect(await resolvePreviewTarget(output, 'index.html')).toEqual({
      filePath: path.join(await fs.realpath(output), 'index.html'),
    })
  })

  it('目录补全 index.html 并对缺尾斜杠返回重定向', async () => {
    expect(await resolvePreviewTarget(output, '/')).toEqual({
      filePath: path.join(await fs.realpath(output), 'index.html'),
    })
    expect(await resolvePreviewTarget(output, '2026/12/20/hello')).toEqual({
      redirect: '2026/12/20/hello/',
    })
    expect(await resolvePreviewTarget(output, '2026/12/20/hello/')).toEqual({
      filePath: path.join(await fs.realpath(output), '2026', '12', '20', 'hello', 'index.html'),
    })
  })

  it('提供站点、重定向和 MIME，且 token 隔离', async () => {
    server = new BlogPreviewServer()
    const base = await server.register(root, output)

    const home = await fetch(base)
    expect(home.status).toBe(200)
    expect(await home.text()).toContain('Home')
    expect(home.headers.get('content-type')).toContain('text/html')
    expect(home.headers.get('cache-control')).toContain('no-store')

    const css = await fetch(`${base}assets/css/style.css`)
    expect(css.status).toBe(200)
    expect(css.headers.get('content-type')).toContain('text/css')

    const noSlash = await fetch(`${base}2026/12/20/hello`, { redirect: 'manual' })
    expect(noSlash.status).toBe(308)
    expect(noSlash.headers.get('location')).toContain('/2026/12/20/hello/')

    const post = await fetch(`${base}2026/12/20/hello/`)
    expect(post.status).toBe(200)
    expect(await post.text()).toContain('Post')

    const traversal = await fetch(`${base}%2e%2e/secret.txt`)
    expect(traversal.status).toBe(404)

    const other = await fetch(`http://127.0.0.1:${new URL(base).port}/p/not-a-real-token/`)
    expect(other.status).toBe(404)
  })
})
