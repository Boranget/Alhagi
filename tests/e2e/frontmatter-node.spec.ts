import { test, expect } from './fixtures'
import type { ElectronApplication, Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const FRONTMATTER = `---
title: Phase0 Frontmatter
date: 2026-12-26 10:00:00
tags:
  - test
categories:
  - 笔记
---
`

const BODY = `
# Phase0 heading

body text
`

function makeTempFile(
  content: string,
  prefix = 'frontmatter',
): { dir: string; file: string; name: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `alhagi-${prefix}-`))
  const name = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const file = path.join(dir, `${name}.md`)
  fs.writeFileSync(file, content, 'utf-8')
  return { dir, file, name }
}

async function openPost(app: ElectronApplication, page: Page, file: string, name: string) {
  await app.evaluate(({ dialog }: any, target: string) => {
    dialog.showOpenDialog = () =>
      Promise.resolve({ canceled: false, filePaths: [target] })
  }, file)
  await page.keyboard.press('Control+o')
  await page.waitForTimeout(1200)

  const tab = page.locator('.tab-item', { hasText: name }).first()
  await expect(tab).toBeVisible({ timeout: 10000 })
  await tab.click()
  await page.waitForTimeout(800)
}

async function save(page: Page) {
  await page.keyboard.press('Control+s')
  await page.waitForTimeout(1200)
}

test.describe('Frontmatter 一等公民节点', () => {
  test('顶部 frontmatter 渲染为节点，正文独立', async ({ app, window: page }) => {
    const { dir, file, name } = makeTempFile(FRONTMATTER + BODY)
    try {
      await openPost(app, page, file, name)

      const editor = page.locator('.ProseMirror:visible').first()
      await expect(editor).toBeVisible({ timeout: 10000 })

      const frontmatter = page.locator('pre[data-frontmatter]:visible').first()
      await expect(frontmatter).toBeVisible({ timeout: 10000 })
      await expect(frontmatter).toContainText('title: Phase0 Frontmatter')
      await expect(frontmatter).toContainText('tags:')

      // 轻量 YAML 语法识别：键、值、列表符号分别有 decoration class。
      await expect(frontmatter.locator('.frontmatter-key').first()).toHaveText('title')
      await expect(frontmatter.locator('.frontmatter-key')).toHaveCount(4)
      await expect(frontmatter.locator('.frontmatter-value').first()).toContainText('Phase0 Frontmatter')
      await expect(frontmatter.locator('.frontmatter-dash').first()).toHaveText('-')

      // 正文标题不应被 frontmatter 吞掉
      await expect(page.locator('.ProseMirror:visible h1').first()).toContainText('Phase0 heading')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test('点击后立刻回车，换行插入当前行尾而不是节点开头', async ({ app, window: page }) => {
    const { dir, file, name } = makeTempFile(FRONTMATTER + BODY)
    try {
      await openPost(app, page, file, name)

      const frontmatter = page.locator('pre[data-frontmatter]:visible').first()
      await expect(frontmatter).toBeVisible({ timeout: 10000 })

      // 不插入任何显式延迟，专门覆盖「DOM 选区已更新、PM state 尚未同步」
      // 的真实竞态；selectionPlugin 应在 keymap 前把选区同步回来。
      await frontmatter.locator('code').click({ position: { x: 40, y: 8 } })
      await page.keyboard.press('End')
      await page.keyboard.press('Enter')
      await page.keyboard.type('updated: edited', { delay: 20 })
      await page.waitForTimeout(400)

      await save(page)
      const saved = fs.readFileSync(file, 'utf-8')

      expect(saved).toContain('title: Phase0 Frontmatter\nupdated: edited\n')
      expect(saved).not.toContain('updated: editedtitle')
      expect(saved.startsWith('---\ntitle: Phase0 Frontmatter\n')).toBe(true)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test('起始处 Backspace 先选中整块，再按一次删除且保留正文', async ({ app, window: page }) => {
    const { dir, file, name } = makeTempFile(FRONTMATTER + BODY)
    try {
      await openPost(app, page, file, name)

      const frontmatter = page.locator('pre[data-frontmatter]:visible').first()
      await expect(frontmatter).toBeVisible({ timeout: 10000 })

      await frontmatter.locator('code').click({ position: { x: 40, y: 8 } })
      await page.keyboard.press('Control+Home')
      // 不插延迟：覆盖「点击后 state 选区尚未同步」的竞态。
      await page.keyboard.press('Backspace')
      await expect(frontmatter).toHaveClass(/ProseMirror-selectednode/)

      await page.keyboard.press('Backspace')
      await expect(page.locator('pre[data-frontmatter]:visible')).toHaveCount(0)
      await expect(page.locator('.ProseMirror:visible h1').first()).toContainText('Phase0 heading')

      await save(page)
      const saved = fs.readFileSync(file, 'utf-8')
      expect(saved).toBe('# Phase0 heading\n\nbody text\n')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test('空 frontmatter 一次 Backspace 即可删除', async ({ app, window: page }) => {
    const { dir, file, name } = makeTempFile('', 'frontmatter-empty')
    try {
      await openPost(app, page, file, name)

      const editor = page.locator('.ProseMirror:visible').first()
      await expect(editor).toBeVisible({ timeout: 10000 })
      await editor.click()
      await page.keyboard.type('---', { delay: 50 })
      await expect(page.locator('pre[data-frontmatter]:visible')).toHaveCount(1)

      await page.keyboard.press('Backspace')
      await expect(page.locator('pre[data-frontmatter]:visible')).toHaveCount(0)

      await save(page)
      expect(fs.readFileSync(file, 'utf-8').trim()).toBe('')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test('删除 frontmatter 后撤销可恢复', async ({ app, window: page }) => {
    const { dir, file, name } = makeTempFile(FRONTMATTER + BODY)
    try {
      await openPost(app, page, file, name)

      const frontmatter = page.locator('pre[data-frontmatter]:visible').first()
      await expect(frontmatter).toBeVisible({ timeout: 10000 })

      await frontmatter.locator('code').click({ position: { x: 40, y: 8 } })
      await page.keyboard.press('Control+Home')
      await page.keyboard.press('Backspace')
      await page.keyboard.press('Backspace')
      await expect(page.locator('pre[data-frontmatter]:visible')).toHaveCount(0)

      await page.keyboard.press('Control+z')
      await expect(page.locator('pre[data-frontmatter]:visible')).toHaveCount(1)
      await expect(page.locator('pre[data-frontmatter]:visible')).toContainText('title: Phase0 Frontmatter')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test('直接编辑 frontmatter 后保存，结构与正文都保留', async ({ app, window: page }) => {
    const { dir, file, name } = makeTempFile(FRONTMATTER + BODY)
    try {
      await openPost(app, page, file, name)

      const frontmatter = page.locator('pre[data-frontmatter]:visible').first()
      await expect(frontmatter).toBeVisible({ timeout: 10000 })

      await frontmatter.locator('code').click({ position: { x: 40, y: 8 } })
      await page.keyboard.press('End')
      await page.keyboard.press('Enter')
      await page.keyboard.type('updated: edited', { delay: 20 })
      await page.waitForTimeout(400)
      await expect(frontmatter.locator('.frontmatter-key').filter({ hasText: 'updated' })).toHaveText('updated')

      // 正文也改一下，验证两侧互不污染
      await page.locator('.ProseMirror:visible h1').first().click()
      await page.keyboard.press('End')
      await page.keyboard.type(' edited', { delay: 20 })
      await page.waitForTimeout(400)

      await save(page)
      const saved = fs.readFileSync(file, 'utf-8')

      expect(saved.startsWith('---\n')).toBe(true)
      expect(saved).toContain('title: Phase0 Frontmatter\nupdated: edited\n')
      expect(saved).toContain('# Phase0 heading edited')
      expect(saved).toContain('body text')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test('文档开头输入 --- 创建 frontmatter 节点', async ({ app, window: page }) => {
    const { dir, file, name } = makeTempFile('', 'frontmatter-input')
    try {
      await openPost(app, page, file, name)

      const editor = page.locator('.ProseMirror:visible').first()
      await expect(editor).toBeVisible({ timeout: 10000 })
      await editor.click()
      await page.keyboard.type('---', { delay: 50 })
      await page.waitForTimeout(400)

      await expect(page.locator('pre[data-frontmatter]:visible')).toHaveCount(1)
      await page.keyboard.type('title: Typed', { delay: 20 })
      await page.waitForTimeout(300)

      await save(page)
      const saved = fs.readFileSync(file, 'utf-8')
      expect(saved).toMatch(/^---\ntitle: Typed\n---\n?/)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })


  test('frontmatter 编辑可以撤销/重做', async ({ app, window: page }) => {
    const { dir, file, name } = makeTempFile(FRONTMATTER + BODY)
    try {
      await openPost(app, page, file, name)

      const frontmatter = page.locator('pre[data-frontmatter]:visible').first()
      await expect(frontmatter).toBeVisible({ timeout: 10000 })

      await frontmatter.locator('code').click({ position: { x: 40, y: 8 } })
      await page.keyboard.press('End')
      await page.keyboard.press('Enter')
      await page.keyboard.insertText('updated: edited')
      await expect(frontmatter).toContainText('updated: edited')

      await page.keyboard.press('Control+z')
      await page.waitForTimeout(300)
      await expect(frontmatter).not.toContainText('updated: edited')

      await page.keyboard.press('Control+Shift+z')
      await page.waitForTimeout(300)
      await expect(frontmatter).toContainText('updated: edited')

      await save(page)
      const saved = fs.readFileSync(file, 'utf-8')
      expect(saved).toContain('title: Phase0 Frontmatter\nupdated: edited\n')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test('分屏模式下 frontmatter 同时出现在源码和预览，保存仍保留', async ({ app, window: page }) => {
    const { dir, file, name } = makeTempFile(FRONTMATTER + BODY)
    try {
      await openPost(app, page, file, name)

      await page.locator('.status-btn.mode-toggle').click()
      await page.waitForTimeout(1000)

      await expect(page.locator('pre[data-frontmatter]:visible').first()).toBeVisible({ timeout: 10000 })
      const source = page.locator('.cm-content:visible').first()
      await expect(source).toBeVisible({ timeout: 10000 })
      await expect(source).toContainText('title: Phase0 Frontmatter')

      await save(page)
      const saved = fs.readFileSync(file, 'utf-8')
      expect(saved.startsWith(FRONTMATTER)).toBe(true)
      expect(saved).toContain('# Phase0 heading')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test('正文中间的 --- 仍是分割线', async ({ app, window: page }) => {
    const { dir, file, name } = makeTempFile('# Heading\n\n---\n\nbody\n', 'frontmatter-hr')
    try {
      await openPost(app, page, file, name)

      await expect(page.locator('pre[data-frontmatter]:visible')).toHaveCount(0)
      await expect(page.locator('.ProseMirror:visible hr').first()).toBeVisible()
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test('没有闭合分隔符的 --- 不吞正文', async ({ app, window: page }) => {
    const { dir, file, name } = makeTempFile('---\ntitle: not frontmatter\n\nbody\n', 'frontmatter-open')
    try {
      await openPost(app, page, file, name)

      await expect(page.locator('pre[data-frontmatter]:visible')).toHaveCount(0)
      await expect(page.locator('.ProseMirror:visible')).toContainText('title: not frontmatter')
      await expect(page.locator('.ProseMirror:visible')).toContainText('body')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test('源码模式修改 frontmatter，切回 WYSIWYG 仍是节点', async ({ app, window: page }) => {
    const { dir, file, name } = makeTempFile(FRONTMATTER + BODY)
    try {
      await openPost(app, page, file, name)

      await page.keyboard.press('Control+/')
      await page.waitForTimeout(800)
      const source = page.locator('.cm-content:visible').first()
      await expect(source).toBeVisible({ timeout: 10000 })
      await expect(source).toContainText('title: Phase0 Frontmatter')

      // 改源码中的 title 行
      await source.click()
      await page.keyboard.press('Control+Home')
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Home')
      await page.keyboard.press('Shift+End')
      await page.keyboard.type('title: Source Renamed', { delay: 20 })
      await page.waitForTimeout(400)

      await page.keyboard.press('Control+/')
      await page.waitForTimeout(1000)

      const frontmatter = page.locator('pre[data-frontmatter]:visible').first()
      await expect(frontmatter).toBeVisible({ timeout: 10000 })
      await expect(frontmatter).toContainText('title: Source Renamed')
      await expect(page.locator('.ProseMirror:visible h1').first()).toContainText('Phase0 heading')

      await save(page)
      const saved = fs.readFileSync(file, 'utf-8')
      expect(saved.startsWith('---\ntitle: Source Renamed\n')).toBe(true)
      expect(saved).toContain('# Phase0 heading')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
