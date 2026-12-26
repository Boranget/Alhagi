import { describe, it, expect } from 'vitest'
import { Schema } from '@milkdown/kit/prose/model'
import { commonMarksAt } from '../replaceMarks'

const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { content: 'inline*', group: 'block' },
    text: { group: 'inline' },
  },
  marks: { strong: {}, em: {} },
})

const p = (...content: any[]) => schema.node('paragraph', null, content)

describe('commonMarksAt', () => {
  it('整个命中都在加粗内 → 保留加粗', () => {
    const doc = schema.node('doc', null, [
      p(schema.text('plain '), schema.text('bold', [schema.marks.strong.create()])),
    ])
    const marks = commonMarksAt(doc, 7, 11)
    expect(marks.map(m => m.type.name)).toEqual(['strong'])
  })

  it('跨普通与加粗 → 无共同格式', () => {
    const doc = schema.node('doc', null, [
      p(schema.text('al'), schema.text('pha', [schema.marks.strong.create()])),
    ])
    expect(commonMarksAt(doc, 1, 6)).toEqual([])
  })

  it('普通文本 → 无格式', () => {
    const doc = schema.node('doc', null, [p(schema.text('plain'))])
    expect(commonMarksAt(doc, 1, 6)).toEqual([])
  })
})
