/**
 * Frontmatter InputRule
 *
 * 在文档第一段输入 `---` → 替换成空 frontmatter 节点。
 * 其他位置一律让位给 preset-commonmark 的 hr 规则。
 *
 * 注册顺序：必须排在 hr 规则之前；preset-commonmark 的 hr 规则会在自己的
 * runner 阶段 push 到 inputRulesCtx 末尾，因此这里在 runner 阶段 unshift。
 */

import { InitReady, inputRulesCtx } from '@milkdown/kit/core'
import type { MilkdownPlugin } from '@milkdown/ctx'
import { InputRule } from '@milkdown/kit/prose/inputrules'
import { TextSelection } from '@milkdown/kit/prose/state'

import { frontmatterSchema } from './schema'

export const frontmatterInputRule: MilkdownPlugin = (ctx) => async () => {
  await ctx.wait(InitReady)

  const rule = new InputRule(/^---$/, (state) => {
    const { $from } = state.selection

    // 必须是文档顶层的普通段落，且位于文档第一个 block。
    if ($from.depth !== 1) return null
    if ($from.before(1) !== 0) return null
    if ($from.parent.type.name !== 'paragraph') return null
    // 第三个 '-' 正在输入，textContent 此时只反映已落地的两个 '-'。
    if ($from.parent.textContent !== '--') return null

    const node = frontmatterSchema.type(ctx).createAndFill()
    if (!node) return null

    const from = $from.before()
    const to = $from.after()
    const tr = state.tr.replaceRangeWith(from, to, node)
    // 光标放进空 frontmatter 节点内部。
    tr.setSelection(TextSelection.near(tr.doc.resolve(from + 1)))
    return tr
  })

  ctx.update(inputRulesCtx, (rules) => [rule, ...rules])

  return () => {
    ctx.update(inputRulesCtx, (rules) => rules.filter((r) => r !== rule))
  }
}
