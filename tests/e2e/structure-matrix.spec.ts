import { test, expect } from './fixtures'
import type { ElectronApplication, Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const FIXTURES = path.resolve('tests/fixtures')

interface TempFixture {
  dir: string
  file: string
  name: string
}

function makeTempFixture(relativePath: string, withPixel = false): TempFixture {
  const source = path.join(FIXTURES, relativePath)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alhagi-structure-'))
  const fileName = path.basename(relativePath)
  const file = path.join(dir, fileName)
  fs.copyFileSync(source, file)
  if (withPixel) {
    fs.copyFileSync(path.join(FIXTURES, 'pixel.png'), path.join(dir, 'pixel.png'))
  }
  return { dir, file, name: path.basename(fileName, '.md') }
}

async function openPost(
  app: ElectronApplication,
  page: Page,
  file: string,
  name: string,
): Promise<void> {
  await app.evaluate(({ dialog }: any, target: string) => {
    dialog.showOpenDialog = () =>
      Promise.resolve({ canceled: false, filePaths: [target] })
  }, file)
  await page.keyboard.press('Control+o')
  await page.waitForTimeout(1400)

  const tab = page.locator('.tab-item', { hasText: name }).first()
  await expect(tab).toBeVisible({ timeout: 10000 })
  await tab.click()
  await page.waitForTimeout(900)
}

async function save(page: Page): Promise<void> {
  await page.keyboard.press('Control+s')
  await page.waitForTimeout(1600)
}

async function read(file: string): Promise<string> {
  return fs.readFileSync(file, 'utf-8')
}

async function visibleEditor(page: Page) {
  const editor = page.locator('.tab-editor-container:visible .ProseMirror').first()
  await expect(editor).toBeVisible({ timeout: 10000 })
  return editor
}

test.describe('复杂文档结构矩阵', () => {
  test('全结构文档渲染：块级、行内、数学、图片、脚注、HTML 均可用', async ({
    app,
    window: page,
  }) => {
    const { dir, file, name } = makeTempFixture('all-structures.md', true)
    try {
      await openPost(app, page, file, name)
      const editor = await visibleEditor(page)

      const counts = await editor.evaluate((root) => {
        const selectors = [
          'pre[data-frontmatter]',
          'h1',
          'h2',
          'h3',
          'h4',
          'h5',
          'h6',
          'blockquote',
          'ul',
          'ol',
          '.milkdown-list-item-block',
          '.label.checked',
          '.label.unchecked',
          'table',
          'th',
          'td',
          '.milkdown-code-block',
          '.cm-content',
          'hr',
          'a',
          'strong',
          'em',
          'del',
          'mark',
          'code',
          '.milkdown-image-block img',
          '.katex-display',
          '[data-type="math_inline"]',
          'dl',
          'sup[data-type="footnote_reference"]',
          '[data-type="html"]',
        ]
        return Object.fromEntries(
          selectors.map((selector) => [selector, root.querySelectorAll(selector).length]),
        )
      })

      expect(counts['pre[data-frontmatter]']).toBe(1)
      expect(counts.h1).toBe(1)
      expect(counts.h2).toBe(2)
      expect(counts.h3).toBe(1)
      expect(counts.h4).toBe(1)
      expect(counts.h5).toBe(1)
      expect(counts.h6).toBe(1)
      expect(counts.blockquote).toBe(1)
      expect(counts.ul).toBeGreaterThanOrEqual(3)
      expect(counts.ol).toBeGreaterThanOrEqual(3)
      expect(counts['.milkdown-list-item-block']).toBeGreaterThanOrEqual(10)
      expect(counts['.label.checked']).toBe(1)
      expect(counts['.label.unchecked']).toBe(1)
      expect(counts.table).toBeGreaterThanOrEqual(1)
      expect(counts.th).toBe(3)
      expect(counts.td).toBe(6)
      expect(counts['.milkdown-code-block']).toBe(4)
      // CodeMirror 代码块按需实例化，未滚入视口时没有 .cm-content；
      // 这里只校验块级容器，编辑测试会单独点击代码块。
      expect(counts.hr).toBe(2)
      expect(counts.a).toBeGreaterThanOrEqual(2)
      expect(counts.strong).toBeGreaterThanOrEqual(3)
      expect(counts.em).toBeGreaterThanOrEqual(2)
      expect(counts.del).toBe(1)
      expect(counts.mark).toBe(1)
      expect(counts.code).toBeGreaterThanOrEqual(6)
      expect(counts['.milkdown-image-block img']).toBe(1)
      expect(counts['[data-type="math_inline"]']).toBe(1)
      expect(counts.dl).toBe(1)
      expect(counts['sup[data-type="footnote_reference"]']).toBe(1)
      expect(counts['[data-type="html"]']).toBeGreaterThanOrEqual(4)

      await expect(editor.locator('h1').first()).toContainText('一级标题')
      await expect(editor.locator('h6').first()).toContainText('六级标题')
      await expect(editor.locator('blockquote').first()).toContainText('引用第一段')
      await expect(editor.locator('table').last()).toContainText('左对齐')
      await expect(editor.locator('.milkdown-code-block').first()).toContainText('const message')
      await expect(editor.locator('dl').first()).toContainText('这是一个脚注定义')

      // 数学块复用 Crepe 的 LaTeX 代码块，预览按 IntersectionObserver 懒加载；
      // 滚入视口后再断言 KaTeX 输出。
      const mathBlock = editor.locator('.milkdown-code-block').nth(3)
      await mathBlock.scrollIntoViewIfNeeded()
      await page.waitForTimeout(700)
      await expect(mathBlock).toContainText('E = mc^2')
      await expect(mathBlock.locator('.katex-display')).toHaveCount(1)

      // frontmatter 的 Decoration 不得越过节点边界污染正文。
      await expect(
        editor.locator(
          'h1 .frontmatter-value, h2 .frontmatter-value, h3 .frontmatter-value, p > .frontmatter-value',
        ),
      ).toHaveCount(0)

      const src = await editor.locator('.milkdown-image-block img').first().getAttribute('src')
      expect(src).toContain('pixel.png')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test('全结构文档编辑后保存：结构、图片 alt/title、任务状态均保留', async ({
    app,
    window: page,
  }) => {
    const { dir, file, name } = makeTempFixture('all-structures.md', true)
    try {
      await openPost(app, page, file, name)
      const editor = await visibleEditor(page)

      // 触发一次内容变更，确保保存走 Markdown 序列化，而不是直接回写原文。
      await editor.locator('h1').first().click()
      await page.keyboard.press('End')
      await page.keyboard.type(' 已编辑', { delay: 20 })
      await page.waitForTimeout(800)
      await save(page)

      const saved = await read(file)
      expect(saved.startsWith('---\ntitle: 全结构测试')).toBe(true)
      expect(saved).toContain('# 一级标题 已编辑')
      expect(saved).toContain('## 二级标题')
      expect(saved).toContain('### 三级标题')
      expect(saved).toContain('#### 四级标题')
      expect(saved).toContain('##### 五级标题')
      expect(saved).toContain('###### 六级标题')
      expect(saved).toContain('> 引用第一段')
      expect(saved).toMatch(/[*+-] 无序列表项 A/)
      expect(saved).toContain('嵌套有序 B.2.1')
      expect(saved).toMatch(/[*+-] \[ \] 未完成任务/)
      expect(saved).toMatch(/[*+-] \[x\] 已完成任务/)
      expect(saved).toContain('| 左对齐')
      expect(saved).toContain('| 普通')
      expect(saved).toContain('```js')
      expect(saved).toContain('const message')
      expect(saved).toContain('```json')
      expect(saved).toContain('$$\nE = mc^2\n$$')
      expect(saved).toContain('![像素图](pixel.png "像素图标题")')
      expect(saved).toContain('[^note]')
      expect(saved).toContain('[^note]: 这是一个脚注定义。')
      expect(saved).toContain('<div class="raw-html">原始 HTML 块</div>')
      expect(saved).toContain('行内 HTML：<span>span 内容</span>')
      expect((saved.match(/^\*\*\*$/gm) ?? []).length).toBeGreaterThanOrEqual(2)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test('真实博客副本：渲染、编辑、保存不丢章节和代码块', async ({ app, window: page }) => {
    const { dir, file, name } = makeTempFixture('blog/markdown-guide.md')
    try {
      await openPost(app, page, file, name)
      const editor = await visibleEditor(page)

      await expect(editor.locator('pre[data-frontmatter]').first()).toContainText(
        'title: markdown规范教程',
      )
      await expect(editor.locator('h1').first()).toContainText('参考资料')
      await expect(editor.locator('h1').filter({ hasText: '待办事项' })).toHaveCount(1)
      await expect(editor.locator('table').last()).toContainText('Character')
      await expect(editor.locator('.milkdown-code-block').first()).toContainText('markdown')

      const h1Count = await editor.locator('h1').count()
      expect(h1Count).toBeGreaterThanOrEqual(12)
      const codeBlockCount = await editor.locator('.milkdown-code-block').count()
      expect(codeBlockCount).toBeGreaterThanOrEqual(15)

      // 修改真实文章的第一个标题，强制全量序列化。
      await editor.locator('h1').first().click()
      await page.keyboard.press('End')
      await page.keyboard.type(' 验证', { delay: 20 })
      await page.waitForTimeout(900)
      await save(page)

      const saved = await read(file)
      expect(saved.startsWith('---\ntitle: markdown规范教程')).toBe(true)
      expect(saved).toContain('# 参考资料 验证')
      expect(saved).toContain('# 标题')
      expect(saved).toContain('# 表格')
      expect(saved).toContain('# 围栏代码块')
      expect(saved).toContain('# 待办事项')
      expect(saved).toContain('| Character | Name')
      expect(saved).toContain('```html')
      expect(saved).toContain('- [x] Write the press release')
      expect((saved.match(/^```/gm) ?? []).length).toBeGreaterThanOrEqual(30)
      // 末尾章节必须仍在，防止只渲染前半篇。
      expect(saved.lastIndexOf('# 待办事项')).toBeGreaterThan(saved.indexOf('# 表格'))
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test('逐块编辑：标题、段落、列表、表格、代码块、任务、图片', async ({
    app,
    window: page,
  }) => {
    const { dir, file, name } = makeTempFixture('all-structures.md', true)
    try {
      await openPost(app, page, file, name)
      const editor = await visibleEditor(page)
      const pageErrors: string[] = []
      page.on('pageerror', (error) => pageErrors.push(error.message))

      await editor.locator('h1').first().click()
      await page.keyboard.press('End')
      await page.keyboard.type(' 标题编辑', { delay: 15 })
      await page.waitForTimeout(400)

      await editor.locator('p').first().click()
      await page.keyboard.press('End')
      await page.keyboard.type(' 段落编辑', { delay: 15 })
      await page.waitForTimeout(400)

      const listItem = editor.locator('li').filter({ hasText: '无序列表项 A' }).first()
      await listItem.locator('p').first().click()
      await page.keyboard.press('End')
      await page.keyboard.type(' 列表编辑', { delay: 15 })
      await page.keyboard.press('Enter')
      await page.keyboard.type('新增列表项', { delay: 15 })
      await page.waitForTimeout(800)

      const cell = editor.locator('td').filter({ hasText: '普通' }).first()
      await cell.click()
      await page.keyboard.press('End')
      await page.keyboard.type('X', { delay: 20 })
      await page.waitForTimeout(800)

      const code = editor.locator('.milkdown-code-block .cm-content').first()
      await code.click()
      await page.keyboard.press('Control+End')
      await page.keyboard.type('\n// 代码编辑', { delay: 15 })
      await page.waitForTimeout(800)

      await editor.locator('.milkdown-list-item-block .label.unchecked').first().click()
      await page.waitForTimeout(600)
      await save(page)

      const saved = await read(file)
      expect(saved).toContain('# 一级标题 标题编辑')
      expect(saved).toContain('段落编辑')
      expect(saved).toMatch(/[*+-] 无序列表项 A 列表编辑/)
      expect(saved).toContain('新增列表项')
      expect(saved).toMatch(/\| 普通X/)
      expect(saved).toContain('// 代码编辑')
      expect(saved).toMatch(/[*+-] \[x\] 未完成任务/)
      expect(saved).toContain('![像素图](pixel.png "像素图标题")')
      expect(pageErrors).toEqual([])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test('源码模式往返：复杂文档切到源码追加后仍保留全部结构', async ({
    app,
    window: page,
  }) => {
    const { dir, file, name } = makeTempFixture('all-structures.md', true)
    try {
      await openPost(app, page, file, name)
      await visibleEditor(page)

      await page.keyboard.press('Control+/')
      await page.waitForTimeout(1000)
      const source = page.locator('.cm-content:visible').first()
      await expect(source).toBeVisible({ timeout: 10000 })
      await source.click()
      await page.keyboard.press('Control+End')
      await page.keyboard.type('\n\n源码模式追加。', { delay: 15 })
      await page.waitForTimeout(900)

      await page.keyboard.press('Control+/')
      await page.waitForTimeout(1000)
      await expect(page.locator('.ProseMirror:visible').first()).toBeVisible({ timeout: 10000 })
      await save(page)

      const saved = await read(file)
      expect(saved).toContain('源码模式追加。')
      expect(saved.startsWith('---')).toBe(true)
      expect(saved).toContain('# 一级标题')
      expect(saved).toContain('###### 六级标题')
      expect(saved).toContain('| 左对齐')
      expect(saved).toContain('![像素图](pixel.png "像素图标题")')
      expect(saved).toContain('[^note]')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
