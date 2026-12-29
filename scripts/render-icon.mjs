// 把 build/icon.svg 渲染成 1024×1024 透明 PNG。
// 用法：node scripts/render-icon.mjs
import { chromium } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const svgPath = path.join(root, 'build', 'icon.svg')
const outPath = path.join(root, 'build', 'icon.png')

// 使用系统 Edge（Playwright 自带的 chromium 版本可能与依赖版本不匹配）
const browser = await chromium.launch({ channel: 'msedge' })
const page = await browser.newPage({
  viewport: { width: 1024, height: 1024 },
  deviceScaleFactor: 1,
})
await page.goto(`file:///${svgPath.replace(/\\/g, '/')}`)
await page.screenshot({ path: outPath, omitBackground: true })
await browser.close()

console.log(`rendered: ${outPath}`)
