// ============================================================
// 命令行参数 → Markdown 文件路径
// ============================================================
//
// Windows 通过文件关联启动应用时，会把目标文件作为命令行参数传入：
//   Alhagi.exe "C:\notes\demo.md"
// Electron 的 argv 已按空格拆分，这里只做扩展名与存在性校验。
//
// 保持纯函数（不 import electron），方便单元测试。

import fs from 'node:fs'
import path from 'node:path'

const MARKDOWN_EXTENSIONS = new Set(['.md', '.markdown'])

/**
 * 从命令行参数中筛出真实存在的 Markdown 文件路径（去重、保序）。
 * 开发模式下的 `.`、`--inspect` 等参数会被扩展名/前缀过滤自然排除。
 */
export function extractMarkdownPaths(argv: readonly string[]): string[] {
  const result: string[] = []

  for (const raw of argv) {
    if (typeof raw !== 'string' || raw.length === 0 || raw.startsWith('-')) continue

    // 个别启动器会保留引号；去掉成对引号后再判断。
    const candidate = raw.replace(/^"(.*)"$/, '$1')
    if (!MARKDOWN_EXTENSIONS.has(path.extname(candidate).toLowerCase())) continue
    if (!fs.existsSync(candidate)) continue
    if (!result.includes(candidate)) result.push(candidate)
  }

  return result
}
