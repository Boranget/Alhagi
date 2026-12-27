/**
 * Frontmatter 节点 schema
 *
 * YAML frontmatter（`---\n...\n---`）作为一等公民 ProseMirror 节点：
 * - `content: 'text*'` + `code: true`：ProseMirror 原生编辑文本，保留空白；
 * - 不提供 NodeView：不需要嵌套 CodeMirror，光标/输入法/撤销/复制粘贴走原生链路；
 * - `parseMarkdown` / `toMarkdown` 与 remark-frontmatter 的 `yaml` 节点互转；
 * - `toDOM` 使用 `<pre data-frontmatter><code>`，CSS 只针对这一节点，不再误伤普通代码块。
 */

import { $nodeSchema } from '@milkdown/utils'
import type { MarkdownNode, ParserState, SerializerState } from '@milkdown/transformer'
import type { Node as ProseNode } from '@milkdown/kit/prose/model'

export const FRONTMATTER_LANGUAGE = 'yaml'

export const frontmatterSchema = $nodeSchema('frontmatter', () => ({
  content: 'text*',
  marks: '',
  group: 'block',
  defining: true,
  isolating: true,
  // 与 code_block 一致：保留空白、不应用 mark，适合 YAML 文本。
  code: true,
  attrs: {
    language: { default: FRONTMATTER_LANGUAGE, validate: 'string' },
  },
  parseDOM: [
    {
      tag: 'pre[data-frontmatter]',
      preserveWhitespace: 'full',
      getAttrs: () => ({ language: FRONTMATTER_LANGUAGE }),
    },
  ],
  toDOM: (node) => [
    'pre',
    {
      'data-frontmatter': 'true',
      'data-language': node.attrs.language,
      class: 'frontmatter-block',
      spellcheck: 'false',
    },
    ['code', { class: 'frontmatter-code' }, 0],
  ],
  parseMarkdown: {
    match: (node: MarkdownNode) => node.type === 'yaml',
    runner: (state: ParserState, node: MarkdownNode, type) => {
      const value = (node.value as string | undefined) ?? ''
      state.openNode(type)
      if (value) state.addText(value)
      state.closeNode()
    },
  },
  toMarkdown: {
    match: (node: ProseNode) => node.type.name === 'frontmatter',
    runner: (state: SerializerState, node: ProseNode) => {
      // mdast-util-frontmatter 负责补 `---` 起止符；这里只提供原始 YAML。
      state.addNode('yaml', undefined, node.textContent)
    },
  },
}))
