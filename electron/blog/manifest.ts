// ============================================================
// Blog 输出清单与安全清理
// ============================================================
//
// 只删除“上次清单中记录、本次不再生成”的文件；
// 未知文件一律保留，清单与页面写入都使用临时文件 + 重命名。

import { promises as fs } from 'node:fs'
import path from 'node:path'
import { isRecord } from './frontmatter'
import type { BlogManifest } from './types'

export const MANIFEST_NAME = '.alhagi-blog-manifest.json'
let tempCounter = 0

function isInsideOrEqual(parent: string, child: string): boolean {
  const relative = path.relative(parent, child)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

/** 清单路径归一化：拒绝绝对路径、盘符与 .. 逃逸 */
export function normalizeManifestPath(entry: string): string | null {
  if (typeof entry !== 'string') return null
  const normalized = entry.trim().replace(/\\/g, '/')
  if (normalized === '') return null
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) return null
  const segments: string[] = []
  for (const segment of normalized.split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') return null
    segments.push(segment)
  }
  if (segments.length === 0) return null
  return segments.join('/')
}

export async function readManifest(outputDir: string): Promise<BlogManifest | null> {
  try {
    const raw = await fs.readFile(path.join(outputDir, MANIFEST_NAME), 'utf-8')
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || parsed.version !== 1 || !Array.isArray(parsed.files)) return null
    const files = parsed.files
      .map((entry) => (typeof entry === 'string' ? normalizeManifestPath(entry) : null))
      .filter((entry): entry is string => entry !== null)
    return {
      version: 1,
      generatedAt: typeof parsed.generatedAt === 'string' ? parsed.generatedAt : '',
      files,
    }
  } catch {
    return null
  }
}

export async function writeFileAtomic(filePath: string, content: string): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  tempCounter += 1
  const tempPath = `${filePath}.tmp-${process.pid}-${tempCounter}`
  try {
    await fs.writeFile(tempPath, content, 'utf-8')
    await fs.rename(tempPath, filePath)
  } catch (error: unknown) {
    await fs.rm(tempPath, { force: true }).catch(() => undefined)
    throw error
  }
}

export async function writeManifest(
  outputDir: string,
  files: Iterable<string>,
  generatedAt: string
): Promise<void> {
  const normalized = [...new Set(files)]
    .map((entry) => normalizeManifestPath(entry))
    .filter((entry): entry is string => entry !== null)
    .sort()
  const manifest: BlogManifest = { version: 1, generatedAt, files: normalized }
  await writeFileAtomic(
    path.join(outputDir, MANIFEST_NAME),
    `${JSON.stringify(manifest, null, 2)}\n`
  )
}

async function pruneEmptyParents(outputDir: string, startFile: string): Promise<void> {
  const root = path.resolve(outputDir)
  let directory = path.dirname(path.resolve(outputDir, startFile))
  while (directory !== root && isInsideOrEqual(root, directory)) {
    try {
      const entries = await fs.readdir(directory)
      if (entries.length > 0) return
      await fs.rmdir(directory)
    } catch {
      return
    }
    directory = path.dirname(directory)
  }
}

/**
 * 删除上次清单中记录、本次不再生成的文件。
 * 返回删除数量；越界、符号链接与目录条目都不会被删除。
 */
export async function cleanupStaleFiles(
  outputDir: string,
  previous: BlogManifest | null,
  currentFiles: Iterable<string>
): Promise<number> {
  if (!previous) return 0
  const current = new Set(
    [...currentFiles]
      .map((entry) => normalizeManifestPath(entry))
      .filter((entry): entry is string => entry !== null)
  )
  const root = path.resolve(outputDir)
  let deleted = 0

  for (const entry of previous.files) {
    if (current.has(entry)) continue
    const absolute = path.resolve(root, entry)
    if (!isInsideOrEqual(root, absolute) || absolute === root) continue

    try {
      const stat = await fs.lstat(absolute)
      if (!stat.isFile() || stat.isSymbolicLink()) continue
      await fs.unlink(absolute)
      deleted += 1
      await pruneEmptyParents(root, entry)
    } catch {
      // 文件已不存在或无法删除：继续处理其余条目
    }
  }

  return deleted
}

async function countFilesRecursive(
  directory: string,
  relativeDir: string,
  files: string[]
): Promise<void> {
  let entries
  try {
    entries = await fs.readdir(directory, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    const relative = relativeDir === '' ? entry.name : `${relativeDir}/${entry.name}`
    if (entry.isSymbolicLink()) continue
    if (entry.isDirectory()) {
      await countFilesRecursive(path.join(directory, entry.name), relative, files)
    } else if (entry.isFile()) {
      files.push(relative)
    }
  }
}

/** 统计输出目录中不属于本工具管理的文件数量 */
export async function countUnknownFiles(
  outputDir: string,
  known: Iterable<string>
): Promise<number> {
  const knownSet = new Set(
    [...known]
      .map((entry) => normalizeManifestPath(entry))
      .filter((entry): entry is string => entry !== null)
  )
  const files: string[] = []
  await countFilesRecursive(outputDir, '', files)
  return files.filter((file) => file !== MANIFEST_NAME && !knownSet.has(file)).length
}
