import { describe, it, expect } from 'vitest'
import { Schema } from '@milkdown/kit/prose/model'
import { leadingMarksAt } from '../replaceMarks'

const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { content: 'inline*', group: 'block' },
    text: { group: 'inline' },
  },
  marks: { strong: {}, em: {} },
})

const p = (...content: any[]) => schema.node('paragraph', null, content)

describe('leadingMarksAt — 替换跟随起始格式', () => {
  it('整个命中都在加粗内 → 保留加粗', () => {
    const doc = schema.node('doc', null, [
      p(schema.text('plain '), schema.text('bold', [schema.marks.strong.create()])),
    ])
    expect(leadingMarksAt(doc, 7, 11).map(m => m.type.name)).toEqual(['strong'])
  })

  it('从普通开始跨到加粗 → 无格式', () => {
    const doc = schema.node('doc', null, [
      p(schema.text('al'), schema.text('pha', [schema.marks.strong.create()])),
    ])
    expect(leadingMarksAt(doc, 1, 6)).toEqual([])
  })

  it('从加粗开始跨到普通 → 保留加粗', () => {
    const doc = schema.node('doc', null, [
      p(schema.text('al', [schema.marks.strong.create()]), schema.text('pha')),
    ])
    expect(leadingMarksAt(doc, 1, 6).map(m => m.type.name)).toEqual(['strong'])
  })

  it('普通文本 → 无格式', () => {
    const doc = schema.node('doc', null, [p(schema.text('plain'))])
    expect(leadingMarksAt(doc, 1, 6)).toEqual([])
  })
})
