import { test, expect } from './fixtures'
import type { ElectronApplication, Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const CONTENT = `---
title: Theme check
---

# Theme check

正文内容。

\`\`\`js
const answer = 42
\`\`\`
`

function makeTempFile(): { dir: string; file: string; name: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alhagi-theme-'))
  const name = `theme-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const file = path.join(dir, `${name}.md`)
  fs.writeFileSync(file, CONTENT, 'utf-8')
  return { dir, file, name }
}

async function openPost(app: ElectronApplication, page: Page, file: string, name: string) {
  await app.evaluate(({ dialog }: any, target: string) => {
    dialog.showOpenDialog = () =>
      Promise.resolve({ canceled: false, filePaths: [target] })
  }, file)
  await page.keyboard.press('Control+o')
  await page.waitForTimeout(1200)
  await page.locator('.tab-item', { hasText: name }).first().click()
  await page.waitForTimeout(800)
}

async function isDark(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.classList.contains('dark'))
}

async function ensureTheme(page: Page, dark: boolean): Promise<void> {
  if (await isDark(page) === dark) return
  await page.keyboard.press('Control+Shift+d')
  await page.waitForTimeout(500)
}

async function cmBackground(page: Page): Promise<string> {
  return page.locator('.cm-editor:visible').first().evaluate((el) => {
    return getComputedStyle(el).backgroundColor
  })
}

function rgbLuminance(color: string): number {
  const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
  if (!match) return -1
  return Number(match[1]) + Number(match[2]) + Number(match[3])
}

test.describe('编辑器主题跟随应用主题', () => {
  test('源码模式在切主题时及切主题后都跟随暗色/亮色', async ({ app, window: page }) => {
    const { dir, file, name } = makeTempFile()
    try {
      await openPost(app, page, file, name)
      await ensureTheme(page, false)

      await page.keyboard.press('Control+/')
      await page.waitForTimeout(700)
      await expect(page.locator('.cm-content:visible').first()).toBeVisible()

      expect(rgbLuminance(await cmBackground(page))).toBeGreaterThan(600)

      await ensureTheme(page, true)
      expect(rgbLuminance(await cmBackground(page))).toBeLessThan(300)

      await ensureTheme(page, false)
      expect(rgbLuminance(await cmBackground(page))).toBeGreaterThan(600)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test('分屏源码区域跟随切主题', async ({ app, window: page }) => {
    const { dir, file, name } = makeTempFile()
    try {
      await openPost(app, page, file, name)
      await ensureTheme(page, false)

      await page.locator('.status-btn.mode-toggle').click()
      await page.waitForTimeout(800)
      await expect(page.locator('.cm-content:visible').first()).toBeVisible()

      expect(rgbLuminance(await cmBackground(page))).toBeGreaterThan(600)

      await ensureTheme(page, true)
      expect(rgbLuminance(await cmBackground(page))).toBeLessThan(300)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
