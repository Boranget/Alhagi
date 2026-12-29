import { describe, expect, it } from 'vitest'
import { extractTitleFromPath } from '../helpers'

describe('extractTitleFromPath', () => {
  it('去掉 .md 扩展名', () => {
    expect(extractTitleFromPath('C:\\notes\\demo.md')).toBe('demo')
  })

  it('去掉 .markdown 扩展名', () => {
    expect(extractTitleFromPath('/home/user/demo.markdown')).toBe('demo')
  })

  it('扩展名大小写不敏感', () => {
    expect(extractTitleFromPath('/notes/DEMO.MD')).toBe('DEMO')
    expect(extractTitleFromPath('/notes/DEMO.Markdown')).toBe('DEMO')
  })

  it('保留非 Markdown 文件名', () => {
    expect(extractTitleFromPath('/notes/data.txt')).toBe('data.txt')
  })
})
