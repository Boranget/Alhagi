/**
 * Frontmatter 一等公民插件
 *
 * 加载：remark-frontmatter → mdast `yaml` 节点 → schema.parseMarkdown → frontmatter 节点；
 * 保存：frontmatter 节点 → schema.toMarkdown → mdast `yaml` 节点 → remark-frontmatter；
 * 输入：文档第一段输入 `---` → inputRule 创建空节点；其他位置让位 hr。
 *
 * 注意：remark-frontmatter 必须在 plugin 的同步 prepare 阶段注册。Milkdown 内部
 * schema plugin 的 runner 也等 InitReady，如果 remark 插件晚一拍注册，parser
 * 就会把文档开头的 `---` 解析成 setext heading / thematic break。
 */

import remarkFrontmatter from 'remark-frontmatter'
import { remarkPluginsCtx } from '@milkdown/kit/core'
import type { MilkdownPlugin } from '@milkdown/ctx'

import { frontmatterSchema } from './schema'
import { frontmatterInputRule } from './inputRule'
import { frontmatterPositionPlugin } from './positionPlugin'
import { frontmatterSelectionPlugin } from './selectionPlugin'
import { frontmatterDeletePlugin } from './deletePlugin'
import { frontmatterHighlightPlugin } from './highlightPlugin'

const remarkFrontmatterRegister: MilkdownPlugin = (ctx) => {
  ctx.update(remarkPluginsCtx, (plugins) => [
    ...plugins,
    {
      plugin: remarkFrontmatter,
      options: { type: 'yaml', marker: '-' },
    },
  ] as typeof plugins)
  // 仍需返回 runner 以满足 MilkdownPlugin 签名；不依赖任何 timer。
  return async () => {}
}

/**
 * `$nodeSchema` 返回 `[schemaCtx, $Node]` 元组，需要展开成独立 plugin，
 * 因此整个数组用 `.flat()` 平铺。
 */
export const frontmatterFeature: MilkdownPlugin[] = [
  remarkFrontmatterRegister,
  frontmatterSchema,
  frontmatterInputRule,
  frontmatterPositionPlugin,
  frontmatterSelectionPlugin,
  frontmatterDeletePlugin,
  frontmatterHighlightPlugin,
].flat()
