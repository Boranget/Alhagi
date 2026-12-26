import { test as base, expect, _electron as electron } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import { exec } from 'node:child_process'

// Use args: ['.'] to launch - reads package.json main field → dist-electron/main.js
// Must build before testing: npm run build or vite build

type ElectronFixtures = {
  app: ElectronApplication
  window: Page
}

export const test = base.extend<ElectronFixtures>({
  // Playwright 要求 fixture 首参使用对象解构；该 fixture 不依赖其他 fixture。
  // eslint-disable-next-line no-empty-pattern
  app: async ({}, use) => {
    const electronApp = await electron.launch({
      args: ['.'],
      timeout: 15000,
      env: {
        ...process.env,
        ELECTRON_ENABLE_LOGGING: '1',
      },
    })
    // Must await firstWindow before any action
    const win = await electronApp.firstWindow()
    await win.waitForLoadState('domcontentloaded')
    await use(electronApp)
    // 正常关闭优先；Windows 上后台任务偶尔阻止退出，超时后强杀进程树，
    // 否则 Playwright worker teardown 会等待 120s 并把整轮测试标记为失败。
    const pid = electronApp.process()?.pid
    try {
      await Promise.race([
        electronApp.close(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('close timeout')), 5000)),
      ])
    } catch {
      if (pid) {
        await new Promise<void>((resolve) => {
          exec(`taskkill /F /T /PID ${pid}`, () => resolve())
        })
      }
    }
  },
  window: async ({ app }, use) => {
    const win = await app.firstWindow()
    await win.waitForLoadState('domcontentloaded')
    await win.waitForTimeout(2000)
    await use(win)
  },
})

export { expect }
