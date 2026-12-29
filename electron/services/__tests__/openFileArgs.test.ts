import { describe, expect, it, beforeAll, afterAll } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { extractMarkdownPaths } from '../openFileArgs'

let tempDir: string
let mdPath: string
let markdownPath: string
let txtPath: string

beforeAll(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alhagi-open-args-'))
  mdPath = path.join(tempDir, 'note.md')
  markdownPath = path.join(tempDir, 'long.markdown')
  txtPath = path.join(tempDir, 'note.txt')
  fs.writeFileSync(mdPath, '# note')
  fs.writeFileSync(markdownPath, '# long')
  fs.writeFileSync(txtPath, 'text')
})

afterAll(() => {
  fs.rmSync(tempDir, { recursive: true, force: true })
})

describe('extractMarkdownPaths', () => {
  it('只保留真实存在的 .md / .markdown 文件', () => {
    const result = extractMarkdownPaths([
      'D:\\Apps\\Alhagi.exe',
      mdPath,
      markdownPath,
      txtPath,
      path.join(tempDir, 'missing.md'),
    ])

    expect(result).toEqual([mdPath, markdownPath])
  })

  it('忽略命令行开关并去重', () => {
    const result = extractMarkdownPaths(['--inspect', '.', mdPath, mdPath, '--flag=1'])

    expect(result).toEqual([mdPath])
  })

  it('扩展名大小写不敏感', () => {
    const upperPath = path.join(tempDir, 'UPPER.MD')
    fs.writeFileSync(upperPath, '# upper')

    expect(extractMarkdownPaths([upperPath])).toEqual([upperPath])
  })

  it('没有 Markdown 文件时返回空数组', () => {
    expect(extractMarkdownPaths(['Alhagi.exe', '--dev'])).toEqual([])
  })
})
