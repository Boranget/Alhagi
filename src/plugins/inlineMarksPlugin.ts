import { markRule } from '@milkdown/prose'
import { toggleMark } from '@milkdown/prose/commands'
import {
  $command,
  $inputRule,
  $markSchema,
  $remark,
} from '@milkdown/utils'
import { remarkHighlightMark } from 'remark-highlight-mark'
import type { Ctx } from '@milkdown/ctx'
import type { Mark, MarkType } from '@milkdown/kit/prose/model'
import type { MarkdownNode, ParserState, SerializerState } from '@milkdown/transformer'

export const highlightSchema = $markSchema('highlight', () => ({
  parseDOM: [{ tag: 'mark' }],
  toDOM: () => ['mark', { class: 'highlight' }] as const,
  parseMarkdown: {
    match: (node: MarkdownNode) => node.type === 'highlight',
    runner: (state: ParserState, node: MarkdownNode, markType: MarkType) => {
      state.openMark(markType)
      state.next((node.children as MarkdownNode[]))
      state.closeMark(markType)
    },
  },
  toMarkdown: {
    match: (mark: Mark) => mark.type.name === 'highlight',
    runner: (state: SerializerState, mark: Mark) => {
      state.withMark(mark, 'highlight')
    },
  },
}))

export const toggleHighlightCommand = $command(
  'ToggleHighlight',
  (ctx: Ctx) => () => toggleMark(highlightSchema.type(ctx))
)

export const highlightInputRule = $inputRule((ctx: Ctx) =>
  markRule(/==([^=\n]+)==$/, highlightSchema.type(ctx))
)

export const superscriptSchema = $markSchema('superscript', () => ({
  parseDOM: [{ tag: 'sup' }],
  toDOM: () => ['sup', {}] as const,
  parseMarkdown: {
    match: (node: MarkdownNode) => node.type === 'superscript',
    runner: (state: ParserState, node: MarkdownNode, markType: MarkType) => {
      state.openMark(markType)
      state.next((node.children as MarkdownNode[]))
      state.closeMark(markType)
    },
  },
  toMarkdown: {
    match: (mark: Mark) => mark.type.name === 'superscript',
    runner: (state: SerializerState, mark: Mark) => {
      state.withMark(mark, 'superscript')
    },
  },
}))

export const toggleSuperscriptCommand = $command(
  'ToggleSuperscript',
  (ctx: Ctx) => () => toggleMark(superscriptSchema.type(ctx))
)

export const superscriptInputRule = $inputRule((ctx: Ctx) =>
  // eslint-disable-next-line no-useless-escape
  markRule(/\^([^\^\n]+)\^$/, superscriptSchema.type(ctx))
)

export const subscriptSchema = $markSchema('subscript', () => ({
  parseDOM: [{ tag: 'sub' }],
  toDOM: () => ['sub', {}] as const,
  parseMarkdown: {
    match: (node: MarkdownNode) => node.type === 'subscript',
    runner: (state: ParserState, node: MarkdownNode, markType: MarkType) => {
      state.openMark(markType)
      state.next((node.children as MarkdownNode[]))
      state.closeMark(markType)
    },
  },
  toMarkdown: {
    match: (mark: Mark) => mark.type.name === 'subscript',
    runner: (state: SerializerState, mark: Mark) => {
      state.withMark(mark, 'subscript')
    },
  },
}))

export const toggleSubscriptCommand = $command(
  'ToggleSubscript',
  (ctx: Ctx) => () => toggleMark(subscriptSchema.type(ctx))
)

/**
 * `==高亮==` 的 markdown 解析/序列化。只有 mark schema 而没有 remark 扩展时，
 * 高亮只存在于编辑器内存里，保存后标记会被序列化器丢掉（用户看到「高亮消失」）。
 */
export const remarkHighlight = $remark(
  'remarkHighlightMark',
  // remark-highlight-mark 的类型参数是 mdast 通用 Node，与 Milkdown 的 Root 类型
  // 名义上不一致，但运行时就是同一个 unified transformer。
  () => remarkHighlightMark as unknown as () => void,
)

export const inlineMarksPlugin = [
  remarkHighlight,
  highlightSchema,
  toggleHighlightCommand,
  highlightInputRule,
  // 上下标暂不随插件注册：remark 侧没有对应的序列化扩展，
  // 保存时标记会丢，等于半残功能；需要时再补 remark 扩展后一起启用。
].flat()
