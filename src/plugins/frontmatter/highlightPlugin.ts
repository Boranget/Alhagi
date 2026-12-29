/**
 * Frontmatter YAML 轻量高亮
 *
 * 只按行识别最常见的 YAML 结构，不做完整 YAML 解析：
 *   - `key:`            → 键 + 冒号
 *   - `key: value`      → 键 + 值
 *   - `- item`          → 列表符号 + 值
 *   - `- key: value`    → 列表符号 + 键 + 值
 *
 * 使用 ProseMirror Decoration，不改变文档结构，也不引入嵌套 CodeMirror；
 * 编辑、输入法、撤销、复制粘贴仍走原生链路。
 */

import { $prose } from '@milkdown/kit/utils'
import { Plugin, PluginKey } from '@milkdown/kit/prose/state'
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view'
import type { Node as ProseNode } from '@milkdown/kit/prose/model'

const frontmatterHighlightKey = new PluginKey('frontmatter-highlight')

interface FrontmatterHighlightState {
  decorations: DecorationSet
}

function valueClasses(value: string): string {
  if (/^(["']).*\1$/.test(value)) return 'frontmatter-value frontmatter-string'
  if (/^(true|false|null|~)$/i.test(value)) return 'frontmatter-value frontmatter-constant'
  if (/^-?\d+(\.\d+)?$/.test(value)) return 'frontmatter-value frontmatter-number'
  return 'frontmatter-value'
}

function decorateLine(
  decorations: Decoration[],
  text: string,
  lineStart: number,
  lineEnd: number,
  base: number,
): void {
  const line = text.slice(lineStart, lineEnd)
  const indent = /^\s*/.exec(line)?.[0].length ?? 0
  let offset = indent

  // 列表符号：`- item` / `- key: value`
  const listMarker = /^-\s+/.exec(line.slice(offset))
  if (listMarker) {
    decorations.push(
      Decoration.inline(base + lineStart + offset, base + lineStart + offset + 1, {
        class: 'frontmatter-dash',
      }),
    )
    offset += listMarker[0].length
  }

  // 键：允许嵌套缩进和 `- ` 前缀
  const keyMatch = /^([A-Za-z_][\w.-]*)(\s*):/.exec(line.slice(offset))
  if (!keyMatch) {
    if (offset < line.length) {
      const value = line.slice(offset)
      // lineEnd 已是 text 内的绝对偏移，不能再叠加 lineStart，否则后续行的
      // 装饰会越过 frontmatter 节点边界，把 class 泄漏到正文。
      decorations.push(
        Decoration.inline(base + lineStart + offset, base + lineEnd, {
          class: valueClasses(value),
        }),
      )
    }
    return
  }

  const keyStart = lineStart + offset
  const keyEnd = keyStart + keyMatch[1].length
  decorations.push(
    Decoration.inline(base + keyStart, base + keyEnd, { class: 'frontmatter-key' }),
  )

  const colonPos = keyStart + keyMatch[0].length - 1
  decorations.push(
    Decoration.inline(base + colonPos, base + colonPos + 1, { class: 'frontmatter-colon' }),
  )

  let valueStart = lineStart + offset + keyMatch[0].length
  while (
    valueStart < lineEnd &&
    (line[valueStart - lineStart] === ' ' || line[valueStart - lineStart] === '\t')
  ) {
    valueStart += 1
  }
  // 去掉行尾空白，避免把空格也包进高亮 span
  let valueEnd = lineEnd
  while (valueEnd > valueStart && /\s/.test(text[valueEnd - 1])) {
    valueEnd -= 1
  }
  if (valueStart < valueEnd) {
    const value = text.slice(valueStart, valueEnd)
    decorations.push(
      Decoration.inline(base + valueStart, base + valueEnd, { class: valueClasses(value) }),
    )
  }
}

export function buildDecorations(doc: ProseNode): DecorationSet {
  const decorations: Decoration[] = []

  doc.descendants((node, pos) => {
    if (node.type.name !== 'frontmatter') return true

    const text = node.textContent
    const base = pos + 1
    let lineStart = 0
    while (lineStart <= text.length) {
      const newline = text.indexOf('\n', lineStart)
      const lineEnd = newline === -1 ? text.length : newline
      decorateLine(decorations, text, lineStart, lineEnd, base)
      if (newline === -1) break
      lineStart = newline + 1
    }

    // frontmatter 内部是纯文本，不需要继续下钻。
    return false
  })

  return DecorationSet.create(doc, decorations)
}

export const frontmatterHighlightPlugin = $prose(
  () =>
    new Plugin<FrontmatterHighlightState>({
      key: frontmatterHighlightKey,
      state: {
        init: (_config, state) => ({ decorations: buildDecorations(state.doc) }),
        apply: (tr, value, _oldState, newState) =>
          tr.docChanged ? { decorations: buildDecorations(newState.doc) } : value,
      },
      props: {
        decorations(state) {
          return this.getState(state)?.decorations ?? DecorationSet.empty
        },
      },
    }),
)
