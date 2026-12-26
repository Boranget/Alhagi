import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

/**
 * EditorPool 会为每个标签保留 DOM，只有活动标签可见；
 * 必须定位可见编辑器，否则 .first() 可能命中隐藏的旧标签。
 */
function activeEditor(page: Page) {
  return page.locator('.ProseMirror:visible, .cm-content:visible, [contenteditable="true"]:visible').first()
}

/** 标签切换已不设快捷键，统一点击标签栏。 */
async function switchToTab(page: Page, index: number) {
  const tab = page.locator('.tab-item').nth(index)
  await tab.click()
  await expect(tab).toHaveClass(/active/)
  await page.waitForTimeout(800)
}

test.describe('标签页切换内容保留测试', () => {
  test('点击标签切换不应丢失内容', async ({ window: page }) => {
    await page.waitForTimeout(2000)
    // 兼容应用恢复了历史标签的情况：新建标签从当前数量开始。
    const base = await page.locator('.tab-item').count()

    // 第一个标签
    await page.keyboard.press('Control+n')
    await page.waitForTimeout(500)
    await activeEditor(page).click()
    await page.keyboard.type('这是标签1的内容', { delay: 50 })
    await page.waitForTimeout(500)

    // 第二个标签
    await page.keyboard.press('Control+n')
    await page.waitForTimeout(500)
    await activeEditor(page).click()
    await page.keyboard.type('这是标签2的内容', { delay: 50 })
    await page.waitForTimeout(500)

    await switchToTab(page, base)
    expect(await activeEditor(page).textContent()).toContain('标签1')

    await switchToTab(page, base + 1)
    expect(await activeEditor(page).textContent()).toContain('标签2')

    await switchToTab(page, base)
    expect(await activeEditor(page).textContent()).toContain('标签1')
  })

  test('标签切换快捷键已移除，Ctrl+1 仍应用标题', async ({ window: page }) => {
    await page.waitForTimeout(2000)

    // 两个标签，确保 Ctrl+Tab 有可切换目标
    await page.keyboard.press('Control+n')
    await page.waitForTimeout(500)
    await page.keyboard.press('Control+n')
    await page.waitForTimeout(500)
    await activeEditor(page).click()
    await page.keyboard.type('标题测试', { delay: 50 })
    await page.waitForTimeout(300)

    // Ctrl+1 应命中 paragraph.heading1，而不是切换标签
    await page.keyboard.press('Control+1')
    await page.waitForTimeout(500)
    await expect(page.locator('.ProseMirror:visible h1')).toContainText('标题测试')

    // Ctrl+Tab / Ctrl+Shift+Tab 不再切换标签
    const activeTabIndex = () =>
      page.locator('.tab-item').evaluateAll(els => els.findIndex(el => el.classList.contains('active')))
    const before = await activeTabIndex()
    await page.keyboard.press('Control+Tab')
    await page.waitForTimeout(300)
    await page.keyboard.press('Control+Shift+Tab')
    await page.waitForTimeout(300)
    expect(await activeTabIndex()).toBe(before)
  })

  test('关闭标签后切换不应丢失其他标签内容', async ({ window: page }) => {
    await page.waitForTimeout(2000)
    const base = await page.locator('.tab-item').count()

    // 创建两个标签并输入内容
    for (let i = 1; i <= 2; i++) {
      await page.keyboard.press('Control+n')
      await page.waitForTimeout(500)
      await activeEditor(page).click()
      await page.keyboard.type(`保留内容${i}`, { delay: 50 })
      await page.waitForTimeout(300)
    }

    // 回到第一个标签
    await switchToTab(page, base)

    // 再创建一个临时标签
    await page.keyboard.press('Control+n')
    await page.waitForTimeout(500)
    await activeEditor(page).click()
    await page.keyboard.type('临时内容', { delay: 50 })
    await page.waitForTimeout(300)

    // 关闭当前标签 (Ctrl+W)
    await page.keyboard.press('Control+w')
    await page.waitForTimeout(500)

    // 如果出现确认对话框（有未保存内容时），点击"关闭"按钮
    const confirmBtn = page.locator('.confirm-dialog button.confirm')
    if (await confirmBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
      await confirmBtn.click()
      await page.waitForTimeout(500)
    }

    // 验证剩余标签的内容
    const content = await activeEditor(page).textContent()
    expect(content).toBeTruthy()
    expect(content).not.toContain('临时内容')
  })
})
