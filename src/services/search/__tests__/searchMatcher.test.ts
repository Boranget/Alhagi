import { describe, it, expect } from 'vitest'
import { findTextMatches, type SearchSpec } from '../searchMatcher'

const spec = (search: string, overrides: Partial<SearchSpec> = {}): SearchSpec => ({
  search,
  caseSensitive: false,
  wholeWord: false,
  regexp: false,
  ...overrides,
})

describe('findTextMatches — 统一搜索语义', () => {
  it('字面量与大小写', () => {
    expect(findTextMatches('Alpha alpha', spec('alpha')).matches.map(m => m.from)).toEqual([0, 6])
    expect(findTextMatches('Alpha alpha', spec('alpha', { caseSensitive: true })).matches.map(m => m.from)).toEqual([6])
  })

  it('中文整词仍能命中连续字（\b 将中文视为非单词字符）', () => {
    expect(findTextMatches('顾念笔记', spec('笔记', { wholeWord: true })).matches).toHaveLength(1)
  })

  it('整词不做子串误命中', () => {
    expect(findTextMatches('alphabet alpha', spec('alpha', { wholeWord: true })).matches).toEqual([
      { from: 9, to: 14, match: undefined },
    ])
  })

  it('正则与捕获组', () => {
    const result = findTextMatches('al1ph2', spec('(al)\\d(ph)', { regexp: true }))
    expect(result.matches).toHaveLength(1)
    expect(result.matches[0].match?.[1]).toBe('al')
    expect(result.matches[0].match?.[2]).toBe('ph')
  })

  it('无效正则返回错误', () => {
    expect(findTextMatches('x', spec('(', { regexp: true })).error).toBe('invalidRegex')
  })

  it('可匹配空串的正则被拒绝，且不会死循环', () => {
    expect(findTextMatches('aaa', spec('a*', { regexp: true })).error).toBe('matchEmpty')
  })

  it('限制结果数量', () => {
    const result = findTextMatches('a a a a', spec('a'), 2)
    expect(result.matches).toHaveLength(2)
  })
})
