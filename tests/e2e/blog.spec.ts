import { test, expect } from './fixtures'
import type { ElectronApplication, Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const POST_ONE = `---
title: 第一篇博客
date: 2026-12-20 10:30:00
updated: 2026-12-22 09:00:00
tags:
  - Vue
  - Markdown
categories:
  - 技术
description: 从 Markdown 到静态站点的完整链路。
cover: demo.svg
---

# 引言

这是 Alhagi 博客生成器的第一篇示例文章，包含 **粗体**、*斜体*、行内代码 \`const a = 1\` 以及链接。

![示意图](demo.svg)

## 代码块

\`\`\`ts
export interface Post {
  title: string
  date: Date
}
\`\`\`

## 表格

| 功能 | 状态 |
| --- | --- |
| 文章列表 | 完成 |
| 标签归档 | 完成 |

> 引用块用于验证暗色主题下的可读性。

## 列表

1. 第一项
2. 第二项
3. 第三项
`

const POST_TWO = `---
title: Hexo 兼容与安全边界
date: 2026-12-18 08:00:00
tags:
  - Hexo
  - 安全
categories:
  - 技术
---

# 兼容策略

识别 \`_config.yml\` 与 \`source/_posts\`，生成时限制所有输出在 \`blog-output\` 内。

## 资源

仅复制文章目录内的相对资源，远程图片保持原样。
`

const DEMO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#49b1f5"/>
      <stop offset="1" stop-color="#8250df"/>
    </linearGradient>
  </defs>
  <rect width="640" height="360" rx="24" fill="url(#g)"/>
  <circle cx="520" cy="80" r="120" fill="rgba(255,255,255,.16)"/>
  <circle cx="90" cy="300" r="90" fill="rgba(255,255,255,.12)"/>
  <text x="48" y="170" fill="#fff" font-family="Segoe UI, sans-serif" font-size="46" font-weight="700">Alhagi Blog</text>
  <text x="48" y="220" fill="rgba(255,255,255,.85)" font-family="Segoe UI, sans-serif" font-size="22">Markdown → Static Site</text>
</svg>
`

function makeSite(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'alhagi-blog-e2e-'))
  fs.writeFileSync(path.join(root, 'blog.json'), JSON.stringify({
    title: '顾念博客',
    subtitle: '记录与分享',
    author: 'haocz',
    description: 'Alhagi 内置博客生成器端到端测试站点',
    sourceDir: 'source/_posts',
    outputDir: 'blog-output',
    perPage: 10,
    permalink: ':year/:month/:day/:title/',
    theme: {
      accent: '#49b1f5',
      since: 2024,
      announcement: '欢迎来到顾念博客，这里记录开发与生活。',
      subtitle: ['写下今天，留住明天。', 'Markdown 原生的静态博客。'],
    },
  }, null, 2), 'utf-8')

  const posts = path.join(root, 'source', '_posts')
  fs.mkdirSync(posts, { recursive: true })
  fs.writeFileSync(path.join(posts, 'first-post.md'), POST_ONE, 'utf-8')
  fs.writeFileSync(path.join(posts, 'hexo-compat.md'), POST_TWO, 'utf-8')
  fs.writeFileSync(path.join(posts, 'demo.svg'), DEMO_SVG, 'utf-8')
  return root
}

async function openFolder(app: ElectronApplication, page: Page, folder: string): Promise<void> {
  await app.evaluate(({ dialog }: any, target: string) => {
    dialog.showOpenDialog = () =>
      Promise.resolve({ canceled: false, filePaths: [target] })
  }, folder)

  await page.keyboard.press('Control+Shift+P')
  const input = page.locator('.command-palette-input')
  await expect(input).toBeVisible({ timeout: 5000 })
  await input.fill('打开文件夹')
  const item = page.locator('.command-item', { hasText: '打开文件夹' }).first()
  await expect(item).toBeVisible({ timeout: 5000 })
  await item.click()
}

test.describe('博客生成与预览', () => {
  test('检测博客、生成站点并在主窗口内嵌预览检查明暗主题', async ({ app, window: page }) => {
    const root = makeSite()
    try {
      await openFolder(app, page, root)

      const blogTab = page.locator('.sidebar-tab[title="博客"]')
      await expect(blogTab).toBeVisible({ timeout: 10000 })
      await blogTab.click()

      const panel = page.locator('.blog-panel')
      await expect(panel.getByText('顾念博客')).toBeVisible({ timeout: 10000 })
      await expect(panel.getByText('2 篇文章')).toBeVisible()

      await panel.getByRole('button', { name: '生成博客' }).click()
      await expect(panel.getByText('生成完成')).toBeVisible({ timeout: 30000 })

      const output = path.join(root, 'blog-output')
      expect(fs.existsSync(path.join(output, 'index.html'))).toBe(true)
      expect(fs.existsSync(path.join(output, '.alhagi-blog-manifest.json'))).toBe(true)
      expect(fs.existsSync(path.join(output, 'assets', 'css', 'style.css'))).toBe(true)

      // 预览必须嵌入主窗口，不再创建独立 BrowserWindow。
      await panel.getByRole('button', { name: '预览', exact: true }).click()
      const preview = page.locator('.blog-preview')
      await expect(preview).toBeVisible({ timeout: 15000 })
      expect(app.windows()).toHaveLength(1)

      const frame = page.frameLocator('.blog-preview .preview-iframe')
      await expect(frame.locator('.hero-title')).toHaveText('顾念博客', { timeout: 15000 })
      await expect(frame.locator('.post-card').first()).toBeVisible()
      await expect(frame.locator('.sidebar')).toBeVisible()
      await expect(frame.locator('.site-footer')).toBeVisible()

      const blogFrame = page.frames().find(f => f.url().includes('/p/'))
      expect(blogFrame).toBeTruthy()
      await blogFrame!.evaluate(() => {
        localStorage.setItem('alhagi-blog-theme', 'light')
        location.reload()
      })
      await expect(frame.locator('.hero-title')).toHaveText('顾念博客', { timeout: 15000 })
      await expect(blogFrame!.locator('html')).toHaveAttribute('data-theme', 'light')

      await page.screenshot({ path: 'test-results/blog-preview-in-app-light.png' })

      // 进入文章页，验证正文、代码高亮、表格、图片、TOC 与上一篇/下一篇。
      await frame.locator('.post-card-title a, .post-title a').first().click()
      await expect(frame.locator('.post-content h1, .post-content h2').first()).toBeVisible()
      await expect(frame.locator('.post-content pre code')).toBeVisible()
      await expect(frame.locator('.post-content table')).toBeVisible()
      await expect(frame.locator('.post-content img')).toBeVisible()
      await expect(frame.locator('.toc-list a').first()).toBeVisible()

      await page.screenshot({ path: 'test-results/blog-preview-in-app-post-light.png' })

      await frame.locator('.theme-toggle').click()
      await expect(blogFrame!.locator('html')).toHaveAttribute('data-theme', 'dark')
      await page.waitForTimeout(600)
      await page.screenshot({ path: 'test-results/blog-preview-in-app-post-dark.png' })

      // 浏览器打开走 shell.openExternal；测试中拦截，避免真的启动外部浏览器。
      await app.evaluate(({ shell }: any) => {
        (globalThis as any).__alhagiOpenedUrl = null
        shell.openExternal = async (url: string) => {
          (globalThis as any).__alhagiOpenedUrl = url
        }
      })
      await preview.getByRole('button', { name: '在浏览器中打开' }).click()
      await expect.poll(
        () => app.evaluate(() => (globalThis as any).__alhagiOpenedUrl as string | null),
        { timeout: 5000 },
      ).not.toBeNull()
      const opened = await app.evaluate(() => (globalThis as any).__alhagiOpenedUrl as string | null)
      expect(opened).toMatch(/^file:\/\//)
      expect(decodeURIComponent(opened!)).toContain('index.html')

      // 返回编辑器后恢复主界面，预览区消失。
      await preview.getByRole('button', { name: '返回编辑器' }).click()
      await expect(preview).toBeHidden()
      await expect(page.getByText('欢迎使用顾念笔记')).toBeVisible()
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })

  test('普通文件夹可一键初始化为博客并生成示例站', async ({ app, window: page }) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'alhagi-blog-init-'))
    try {
      await openFolder(app, page, root)

      await page.locator('.sidebar-tab[title="博客"]').click()
      const panel = page.locator('.blog-panel')
      await expect(panel.getByText('当前文件夹还不是博客')).toBeVisible({ timeout: 10000 })

      await panel.getByRole('button', { name: '设为博客' }).click()
      await expect(panel.getByText(path.basename(root))).toBeVisible({ timeout: 10000 })
      await expect(panel.getByText('1 篇文章')).toBeVisible()

      expect(fs.existsSync(path.join(root, 'blog.json'))).toBe(true)
      expect(fs.existsSync(path.join(root, 'source', '_posts', 'hello-world.md'))).toBe(true)

      await panel.getByRole('button', { name: '生成博客' }).click()
      await expect(panel.getByText('生成完成')).toBeVisible({ timeout: 30000 })
      expect(fs.existsSync(path.join(root, 'blog-output', 'index.html'))).toBe(true)
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })
})
