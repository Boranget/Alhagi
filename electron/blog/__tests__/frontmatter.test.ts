import { describe, expect, it } from 'vitest'
import {
  parseDateValue,
  parseFrontmatter,
  splitFrontmatter,
  toBoolean,
  toStringList,
} from '../frontmatter'

describe('splitFrontmatter', () => {
  it('提取 YAML 并保留正文', () => {
    const source = '\uFEFF---\ntitle: 标题\ntags: [a]\n---\n\n正文\n'
    const result = splitFrontmatter(source)
    expect(result.yamlText).toContain('title: 标题')
    expect(result.body).toBe('\n正文\n')
    expect(result.unclosed).toBe(false)
  })

  it('支持 ... 闭合分隔线', () => {
    const result = splitFrontmatter('---\ntitle: A\n...\nbody')
    expect(result.yamlText).toBe('title: A')
    expect(result.body).toBe('body')
  })

  it('没有闭合分隔线时不吞正文', () => {
    const source = '---\ntitle: A\n\n正文\n'
    const result = splitFrontmatter(source)
    expect(result.yamlText).toBeNull()
    expect(result.body).toBe(source)
    expect(result.unclosed).toBe(true)
  })

  it('没有 front-matter 时原样返回', () => {
    const result = splitFrontmatter('# 标题\n\n正文')
    expect(result.yamlText).toBeNull()
    expect(result.body).toBe('# 标题\n\n正文')
    expect(result.unclosed).toBe(false)
  })
})

describe('parseFrontmatter', () => {
  it('解析合法 YAML', () => {
    const result = parseFrontmatter('---\ntitle: 标题\ntags:\n  - a\n  - b\n---\n正文')
    expect(result.error).toBeNull()
    expect(result.data.title).toBe('标题')
    expect(result.body).toBe('正文')
  })

  it('非法 YAML 保留正文并返回错误', () => {
    const result = parseFrontmatter('---\ntitle: "未闭合\n---\n正文')
    expect(result.error).not.toBeNull()
    expect(result.data).toEqual({})
    expect(result.body).toBe('正文')
  })

  it('顶层不是对象时报错但不丢失正文', () => {
    const result = parseFrontmatter('---\n- a\n- b\n---\n正文')
    expect(result.error).toContain('键值对象')
    expect(result.body).toBe('正文')
  })
})

describe('toStringList', () => {
  it('支持字符串、数组与嵌套分类', () => {
    expect(toStringList('标签')).toEqual(['标签'])
    expect(toStringList(['a', 'b'])).toEqual(['a', 'b'])
    expect(toStringList([['笔记', '子类'], '其他'])).toEqual(['笔记', '子类', '其他'])
    expect(toStringList(42)).toEqual(['42'])
    expect(toStringList(null)).toEqual([])
  })

  it('去重并忽略空白', () => {
    expect(toStringList(['a', ' A ', '', 'b'])).toEqual(['a', 'b'])
  })
})

describe('toBoolean', () => {
  it('兼容字符串与数字', () => {
    expect(toBoolean(true)).toBe(true)
    expect(toBoolean('true')).toBe(true)
    expect(toBoolean('no')).toBe(false)
    expect(toBoolean(0)).toBe(false)
    expect(toBoolean('unknown')).toBeNull()
  })
})

describe('parseDateValue', () => {
  it('仅日期按本地时区解析，不产生前一天', () => {
    const date = parseDateValue('2023-12-07')
    expect(date?.getFullYear()).toBe(2023)
    expect(date?.getMonth()).toBe(11)
    expect(date?.getDate()).toBe(7)
  })

  it('支持日期时间与毫秒', () => {
    const date = parseDateValue('2023-12-07 10:35:19')
    expect(date?.getHours()).toBe(10)
    expect(date?.getMinutes()).toBe(35)
    expect(date?.getSeconds()).toBe(19)

    const withMillis = parseDateValue('2023-12-07T10:35:19.250')
    expect(withMillis?.getMilliseconds()).toBe(250)
  })

  it('支持带时区的 ISO 字符串', () => {
    const date = parseDateValue('2023-12-07T10:35:19Z')
    expect(date?.toISOString()).toBe('2023-12-07T10:35:19.000Z')
  })

  it('拒绝非法日期', () => {
    expect(parseDateValue('2023-13-40')).toBeNull()
    expect(parseDateValue('not a date')).toBeNull()
    expect(parseDateValue('2023-02-30')).toBeNull()
    expect(parseDateValue(null)).toBeNull()
  })
})
