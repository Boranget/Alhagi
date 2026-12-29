/**
 * 图片块 Markdown 兼容层
 *
 * Crepe 自带的 `image-block` 用 Markdown 图片的 `alt` 保存缩放比例，
 * 并把 `title` 当作 caption。结果是：只要编辑过文档再保存，普通图片的
 * `![alt](src)` 会被改写成 `![1.00](src)`，丢失原始 alt 文本。
 *
 * 这里扩展同一个 `image-block` schema，新增独立的 `alt` 属性：
 * - 解析 Markdown 时保留原始 alt；
 * - 序列化回 Markdown 时写回 alt；
 * - `caption` 仍对应 Markdown title，`ratio` 仅用于当前会话的视觉缩放。
 *
 * 缩放比例不写回 Markdown，避免为了保存一个纯视觉状态而破坏 alt 语义。
 */

import { IMAGE_DATA_TYPE, imageBlockSchema } from '@milkdown/kit/component/image-block'
import type { MarkdownNode, ParserState, SerializerState } from '@milkdown/transformer'
import type { Node as ProseNode } from '@milkdown/kit/prose/model'

export const imageBlockAltSchema = imageBlockSchema.extendSchema((prev) => (ctx) => {
  const base = prev(ctx)
  return {
    ...base,
    attrs: {
      ...base.attrs,
      alt: { default: '', validate: 'string' },
    },
    parseDOM: [
      {
        tag: `img[data-type="${IMAGE_DATA_TYPE}"]`,
        getAttrs: (dom) => {
          if (!(dom instanceof HTMLElement)) return false
          return {
            src: dom.getAttribute('src') || '',
            caption: dom.getAttribute('caption') || '',
            ratio: Number(dom.getAttribute('ratio') ?? 1),
            alt: dom.getAttribute('alt') || '',
          }
        },
      },
    ],
    parseMarkdown: {
      match: base.parseMarkdown.match,
      runner: (state: ParserState, node: MarkdownNode, type) => {
        const src = (node.url as string | undefined) ?? ''
        const caption = (node.title as string | undefined) ?? ''
        const alt = (node.alt as string | undefined) ?? ''
        state.addNode(type, { src, caption, alt, ratio: 1 })
      },
    },
    toMarkdown: {
      match: base.toMarkdown.match,
      runner: (state: SerializerState, node: ProseNode) => {
        state.openNode('paragraph')
        state.addNode('image', undefined, undefined, {
          title: node.attrs.caption,
          url: node.attrs.src,
          alt: node.attrs.alt || '',
        })
        state.closeNode()
      },
    },
  }
})
