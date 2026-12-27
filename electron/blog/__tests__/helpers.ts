// ============================================================
// Blog 测试辅助：临时目录 + fixture 博客
// ============================================================

import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export async function createTempDir(prefix = 'alhagi-blog-'): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), prefix))
}

export async function removeTempDir(root: string): Promise<void> {
  await fs.rm(root, { recursive: true, force: true })
}

export async function writeText(
  root: string,
  relative: string,
  content: string
): Promise<string> {
  const target = path.join(root, ...relative.split('/'))
  await fs.mkdir(path.dirname(target), { recursive: true })
  await fs.writeFile(target, content, 'utf-8')
  return target
}

export async function writeBinary(
  root: string,
  relative: string,
  content: Buffer
): Promise<string> {
  const target = path.join(root, ...relative.split('/'))
  await fs.mkdir(path.dirname(target), { recursive: true })
  await fs.writeFile(target, content)
  return target
}

export async function readText(root: string, relative: string): Promise<string> {
  return fs.readFile(path.join(root, ...relative.split('/')), 'utf-8')
}

export async function pathExists(root: string, relative: string): Promise<boolean> {
  try {
    await fs.access(path.join(root, ...relative.split('/')))
    return true
  } catch {
    return false
  }
}

// 1x1 PNG 的固定字节，避免引入真实图片文件
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
)

export interface BlogFixture {
  root: string
  outputDir: string
  cleanup: () => Promise<void>
}

const CONFIG_YML = `title: 测试博客
subtitle: 记录与分享
description: 一个用于测试的博客
author: 测试作者
language: zh-CN
url: https://example.com/blog
per_page: 2
permalink: :year/:month/:day/:title/
`

/**
 * 5 篇已发布文章（含中文标题/路径、无效 YAML、Hexo 标签、草稿、隐藏目录），
 * 图片、附件与封面通过相对路径引用。
 */
export async function createBlogFixture(): Promise<BlogFixture> {
  const root = await createTempDir()
  await writeText(root, '_config.yml', CONFIG_YML)

  await writeText(
    root,
    'source/_posts/hello-world.md',
    `---
title: 第二篇文章
date: 2023-12-07 10:35:19
updated: 2023-12-08 09:00:00
tags:
  - 测试
  - TypeScript
categories:
  - 笔记
description: 这是第二篇文章的摘要。
cover: images/pic.png
---
# 标题

正文内容，包含一个相对图片。

![示意图](images/pic.png)
![缺失图片](images/none.png)

[下载附件](files/notes.txt)
`
  )

  await writeText(
    root,
    'source/_posts/中文标题.md',
    `---
title: 中文标题测试
date: 2024-01-02
tags: 中文标签
categories: 随笔
---
# 中文

图片 ![](中文图.png)
`
  )

  await writeText(
    root,
    'source/_posts/third.md',
    `---
title: 第三篇
date: 2022-05-06
tags: [alpha, beta]
categories: [笔记, 深度]
---
第三篇正文。

{% asset_img unsupported.png %}
`
  )

  await writeText(
    root,
    'source/_posts/notes/内部.md',
    `---
date: 2021-01-01
---
这是没有 title 的嵌套文章，标题应回退为文件名。
`
  )

  const broken = await writeText(
    root,
    'source/_posts/broken.md',
    `---
title: "未闭合的引号
date: 2020-01-01
---
正文仍然保留。
`
  )
  const fixedTime = new Date('2020-01-01T00:00:00Z')
  await fs.utimes(broken, fixedTime, fixedTime)

  await writeText(
    root,
    'source/_posts/draft.md',
    `---
title: 草稿
date: 2025-01-01
draft: true
---
不应生成。
`
  )

  await writeText(
    root,
    'source/_posts/_drafts/ignored.md',
    `---
title: _drafts 目录
date: 2025-01-01
---
不应扫描。
`
  )

  await writeText(
    root,
    'source/_posts/.hidden/secret.md',
    `---
title: 隐藏目录
date: 2025-01-01
---
不应扫描。
`
  )

  await writeBinary(root, 'source/_posts/images/pic.png', TINY_PNG)
  await writeBinary(root, 'source/_posts/中文图.png', TINY_PNG)
  await writeText(root, 'source/_posts/files/notes.txt', 'attachment content')

  return {
    root,
    outputDir: path.join(root, 'blog-output'),
    cleanup: () => removeTempDir(root),
  }
}
