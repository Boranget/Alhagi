import { describe, expect, it } from 'vitest'
import { NodeSelection, EditorState, TextSelection, type Transaction } from '@milkdown/kit/prose/state'
import { Schema } from '@milkdown/kit/prose/model'
import { deleteFrontmatterBackward, deleteFrontmatterForward } from '../deleteCommands'

const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { content: 'inline*', group: 'block' },
    frontmatter: { content: 'text*', group: 'block', isolating: true, code: true },
    text: { group: 'inline' },
  },
  marks: {},
})

function makeState(yaml: string, body = 'body', includeBody = true): EditorState {
  const nodes = []
  nodes.push(schema.nodes.frontmatter.create(null, yaml ? schema.text(yaml) : undefined))
  if (includeBody) nodes.push(schema.nodes.paragraph.create(null, schema.text(body)))
  const doc = schema.nodes.doc.create(null, nodes)
  return EditorState.create({ schema, doc, selection: TextSelection.create(doc, 1) })
}

function apply(state: EditorState, command: typeof deleteFrontmatterBackward): EditorState {
  let tr: Transaction | undefined
  expect(command(state, (next) => { tr = next })).toBe(true)
  expect(tr).toBeDefined()
  return state.apply(tr!)
}

describe('frontmatter delete commands', () => {
  it('将光标处到下一个字符的 Backspace 转为选中整个非空 frontmatter', () => {
    const state = makeState('title: Test')
    let tr: Transaction | undefined
    expect(deleteFrontmatterBackward(state, (next) => { tr = next })).toBe(true)
    expect(tr!.selection).toBeInstanceOf(NodeSelection)
    expect(tr!.selection.from).toBe(0)
    expect(tr!.doc.childCount).toBe(2)
  })

  it('第二次 Backspace 删除整块 frontmatter 并保留正文', () => {
    const selected = apply(makeState('title: Test'), deleteFrontmatterBackward)
    const deleted = apply(selected, deleteFrontmatterBackward)
    expect(deleted.doc.childCount).toBe(1)
    expect(deleted.doc.child(0).type.name).toBe('paragraph')
    expect(deleted.doc.textContent).toBe('body')
  })

  it('空 frontmatter 一次 Backspace 删除', () => {
    const deleted = apply(makeState(''), deleteFrontmatterBackward)
    expect(deleted.doc.childCount).toBe(1)
    expect(deleted.doc.textContent).toBe('body')
  })

  it('只有 frontmatter 时删除后补空段落', () => {
    const selected = apply(makeState('title: Test', '', false), deleteFrontmatterBackward)
    const deleted = apply(selected, deleteFrontmatterBackward)
    expect(deleted.doc.childCount).toBe(1)
    expect(deleted.doc.child(0).type.name).toBe('paragraph')
    expect(deleted.doc.textContent).toBe('')
  })

  it('光标位于 frontmatter 中间时让位给默认行为', () => {
    const state = makeState('title: Test')
    const middle = TextSelection.create(state.doc, 3)
    const next = state.apply(state.tr.setSelection(middle))
    let called = false
    expect(deleteFrontmatterBackward(next, () => { called = true })).toBe(false)
    expect(called).toBe(false)
  })

  it('Delete 在末尾也会先选中整块', () => {
    const state = makeState('title: Test')
    const end = TextSelection.create(state.doc, 12)
    const next = state.apply(state.tr.setSelection(end))
    let tr: Transaction | undefined
    expect(deleteFrontmatterForward(next, (tx) => { tr = tx })).toBe(true)
    expect(tr!.selection).toBeInstanceOf(NodeSelection)
  })

  it('输入法组合期间不处理删除键', () => {
    const state = makeState('title: Test')
    let called = false
    expect(deleteFrontmatterBackward(state, () => { called = true }, { composing: true } as never)).toBe(false)
    expect(called).toBe(false)
  })
})
