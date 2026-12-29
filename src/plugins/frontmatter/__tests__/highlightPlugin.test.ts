import { describe, expect, it } from 'vitest'
import { Schema } from '@milkdown/kit/prose/model'
import { buildDecorations } from '../highlightPlugin'

const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { content: 'inline*', group: 'block' },
    heading: { content: 'inline*', group: 'block', attrs: { level: { default: 1 } } },
    frontmatter: { content: 'text*', group: 'block', code: true },
    text: { group: 'inline' },
  },
  marks: {},
})

function makeDoc(yaml: string) {
  return schema.nodes.doc.create(null, [
    schema.nodes.frontmatter.create(null, yaml ? schema.text(yaml) : undefined),
    schema.nodes.heading.create({ level: 1 }, schema.text('Heading')),
    schema.nodes.paragraph.create(null, schema.text('Body paragraph')),
  ])
}

describe('frontmatter highlight decorations', () => {
  it('所有 decoration 都限制在 frontmatter 节点内，不泄漏到正文', () => {
    const yaml = 'title: Probe\ntags:\n  - a\n  - b'
    const doc = makeDoc(yaml)
    const frontmatterSize = doc.child(0).nodeSize
    const decorations = buildDecorations(doc).find()

    expect(decorations.length).toBeGreaterThan(0)
    for (const decoration of decorations) {
      expect(decoration.from).toBeGreaterThanOrEqual(1)
      expect(decoration.to).toBeLessThanOrEqual(frontmatterSize - 1)
      expect(decoration.to).toBeGreaterThan(decoration.from)
    }
  })

  it('多行 YAML 的每个 value 都只覆盖当前行', () => {
    const yaml = 'title: Probe\ntags:\n  - a\n  - b'
    const doc = makeDoc(yaml)
    const frontmatterSize = doc.child(0).nodeSize
    const decorations = buildDecorations(doc).find()

    const values = decorations
      .filter((decoration) => (decoration as unknown as { type: { attrs: { class?: string } } }).type.attrs.class?.includes('frontmatter-value'))
      .map((decoration) => ({ from: decoration.from, to: decoration.to }))

    // title 的值、两个列表项的值；最后一项不能越过节点边界。
    expect(values).toHaveLength(3)
    expect(Math.max(...values.map((value) => value.to))).toBeLessThan(frontmatterSize)
  })
})
