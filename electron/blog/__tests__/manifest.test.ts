import { afterEach, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import {
  cleanupStaleFiles,
  countUnknownFiles,
  MANIFEST_NAME,
  normalizeManifestPath,
  readManifest,
  writeManifest,
} from '../manifest'
import { createTempDir, pathExists, removeTempDir, writeText } from './helpers'

const cleanups: Array<() => Promise<void>> = []

async function tempRoot(): Promise<string> {
  const root = await createTempDir('alhagi-manifest-')
  cleanups.push(() => removeTempDir(root))
  return root
}

afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()))
})

describe('normalizeManifestPath', () => {
  it('接受普通相对路径', () => {
    expect(normalizeManifestPath('a/b.html')).toBe('a/b.html')
    expect(normalizeManifestPath('a\\b.html')).toBe('a/b.html')
    expect(normalizeManifestPath('./a//b.html')).toBe('a/b.html')
  })

  it('拒绝逃逸与绝对路径', () => {
    expect(normalizeManifestPath('../evil.txt')).toBeNull()
    expect(normalizeManifestPath('a/../../evil.txt')).toBeNull()
    expect(normalizeManifestPath('/etc/passwd')).toBeNull()
    expect(normalizeManifestPath('C:/Windows/win.ini')).toBeNull()
    expect(normalizeManifestPath('')).toBeNull()
  })
})

describe('manifest 生命周期', () => {
  it('只删除上次清单中记录且本次不再生成的文件', async () => {
    const out = await tempRoot()
    const outside = path.join(await tempRoot(), 'outside.txt')

    await writeText(out, 'a.html', 'a')
    await writeText(out, 'dir/b.html', 'b')
    await writeText(out, 'c.html', 'c')
    await writeText(out, 'keep.txt', 'keep')
    await fs.writeFile(outside, 'outside', 'utf-8')

    // 伪造包含越界条目的旧清单
    const manifestPath = path.join(out, MANIFEST_NAME)
    await fs.writeFile(
      manifestPath,
      JSON.stringify({
        version: 1,
        generatedAt: '2024-01-01T00:00:00.000Z',
        files: ['a.html', 'dir/b.html', 'c.html', '../outside.txt'],
      }),
      'utf-8'
    )

    const previous = await readManifest(out)
    expect(previous?.files).toContain('c.html')

    const deleted = await cleanupStaleFiles(out, previous, ['a.html'])

    expect(deleted).toBe(2)
    expect(await pathExists(out, 'a.html')).toBe(true)
    expect(await pathExists(out, 'dir/b.html')).toBe(false)
    expect(await pathExists(out, 'c.html')).toBe(false)
    expect(await pathExists(out, 'keep.txt')).toBe(true)
    expect(await fs.readFile(outside, 'utf-8')).toBe('outside')

    expect(await countUnknownFiles(out, ['a.html'])).toBe(1)
  })

  it('写入清单时过滤危险路径并排序', async () => {
    const out = await tempRoot()
    await writeManifest(out, ['b.html', 'a.html', '../evil.txt', '/abs.txt'], '2024-01-01')
    const manifest = await readManifest(out)
    expect(manifest?.files).toEqual(['a.html', 'b.html'])
    expect(manifest?.generatedAt).toBe('2024-01-01')
  })

  it('清单损坏时返回 null', async () => {
    const out = await tempRoot()
    await writeText(out, MANIFEST_NAME, '{ not json')
    expect(await readManifest(out)).toBeNull()

    await writeText(out, MANIFEST_NAME, JSON.stringify({ version: 2, files: [] }))
    expect(await readManifest(out)).toBeNull()
  })

  it('清理时跳过符号链接文件', async () => {
    const out = await tempRoot()
    const target = path.join(await tempRoot(), 'target.txt')
    await fs.writeFile(target, 'target', 'utf-8')
    const link = path.join(out, 'link.txt')
    try {
      await fs.symlink(target, link)
    } catch {
      return // Windows 无权限时跳过该断言
    }
    await writeManifest(out, ['link.txt'], '2024-01-01')
    const previous = await readManifest(out)
    const deleted = await cleanupStaleFiles(out, previous, [])
    expect(deleted).toBe(0)
    expect(await fs.readFile(target, 'utf-8')).toBe('target')
  })
})
