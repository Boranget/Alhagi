import { describe, it, expect } from 'vitest'
import { Schema } from '@milkdown/kit/prose/model'
import { findAllMatches } from '../CrepeSearchService'

const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { content: 'inline*', group: 'block' },
    code_block: { content: 'text*', marks: '', group: 'block', code: true },
    text: { group: 'inline' },
  },
  marks: {
    strong: {},
  },
})

const query = (search: string, overrides: Partial<{ caseSensitive: boolean; wholeWord: boolean; regexp: boolean }> = {}) => ({
  search,
  caseSensitive: false,
  wholeWord: false,
  regexp: false,
  ...overrides,
})

describe('findAllMatches — ProseMirror 搜索命中', () => {
  it('跨 inline mark 的连续文本能命中（al + strong(pha) → alpha）', () => {
    const doc = schema.node('doc', null, [
      schema.node('paragraph', null, [
        schema.text('al'),
        schema.text('pha', [schema.marks.strong.create()]),
        schema.text(' beta'),
      ]),
    ])

    const matches = findAllMatches(doc, query('alpha'))
    expect(matches.map(m => ({ from: m.from, to: m.to }))).toEqual([{ from: 1, to: 6 }])
  })

  it('代码块内容命中并携带 codeBlockPmPos', () => {
    const doc = schema.node('doc', null, [
      schema.node('paragraph', null, [schema.text('outside alpha')]),
      schema.node('code_block', null, [schema.text('const alpha = 1')]),
    ])

    const matches = findAllMatches(doc, query('alpha'))
    expect(matches).toHaveLength(2)
    expect(matches[0].codeBlockPmPos).toBeUndefined()
    expect(matches[1].codeBlockPmPos).toBeTypeOf('number')
    expect(matches[1].from).toBeGreaterThan(matches[1].codeBlockPmPos!)
  })

  it('同一段内多个命中按位置排序，且不重复', () => {
    const doc = schema.node('doc', null, [
      schema.node('paragraph', null, [schema.text('alpha alpha')]),
    ])

    const matches = findAllMatches(doc, query('alpha'))
    expect(matches.map(m => m.from)).toEqual([1, 7])
  })

  it('整词与正则选项生效', () => {
    const doc = schema.node('doc', null, [
      schema.node('paragraph', null, [schema.text('alphabet alpha')]),
    ])

    expect(findAllMatches(doc, query('alpha', { wholeWord: true }))).toHaveLength(1)
    expect(findAllMatches(doc, query('a\\w+a', { regexp: true }))).toHaveLength(2)
  })
})
