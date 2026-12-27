// ============================================================
// Blog 文章资源复制
// ============================================================
//
// 以文章所在目录为基准解析相对引用，复制到
// output/assets/posts/NNN/<原相对路径>，并保持相对结构。
// 远程 URL、data:、根路径不改写。

import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { AssetCopy, PostSeed } from './types'

function isInsideOrEqual(parent: string, child: string): boolean {
  const relative = path.relative(parent, child)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

function sanitizeAssetSegment(segment: string): string {
  return segment
    // eslint-disable-next-line no-control-regex -- 文件名安全化必须覆盖控制字符
    .replace(/[<>:"|?*\u0000-\u001f\u007f]/g, '_')
    .replace(/[. ]+$/g, '')
}

function sanitizeAssetPath(relative: string): string | null {
  const segments: string[] = []
  for (const segment of relative.replace(/\\/g, '/').split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') return null
    const safe = sanitizeAssetSegment(segment)
    if (safe === '') return null
    segments.push(safe)
  }
  if (segments.length === 0) return null
  return segments.join('/')
}

export interface AssetResolution {
  /** 输出目录中的站点相对路径（未编码）；null 表示未复制 */
  target: string | null
  /** 远程封面等保留原样的情况 */
  remote: string | null
}

export class PostAssetResolver {
  private readonly copies: Map<string, AssetCopy>
  private readonly warnings: string[]
  private readonly cache = new Map<string, AssetResolution>()
  private postDirReal: string | null = null

  constructor(
    private readonly post: PostSeed,
    copies: Map<string, AssetCopy>,
    warnings: string[]
  ) {
    this.copies = copies
    this.warnings = warnings
  }

  private async realPostDir(): Promise<string> {
    if (this.postDirReal) return this.postDirReal
    const resolved = await fs.realpath(path.dirname(this.post.sourcePath))
    this.postDirReal = resolved
    return resolved
  }

  /**
   * 解析并登记一个相对资源。
   * @param relative 已归一化、相对文章目录的路径
   * @param raw 原始引用，仅用于警告
   */
  async resolve(relative: string, raw: string): Promise<AssetResolution> {
    const cacheKey = relative
    const cached = this.cache.get(cacheKey)
    if (cached) return cached

    const skipped: AssetResolution = { target: null, remote: null }
    const safeRelative = sanitizeAssetPath(relative)
    if (safeRelative === null) {
      this.warnings.push(`资源路径非法，已跳过：${this.post.relativePath} -> ${raw}`)
      this.cache.set(cacheKey, skipped)
      return skipped
    }

    if (/\.md$/i.test(safeRelative)) {
      this.warnings.push(`文章内链暂不改写：${this.post.relativePath} -> ${raw}`)
      this.cache.set(cacheKey, skipped)
      return skipped
    }

    const sourcePath = path.resolve(path.dirname(this.post.sourcePath), relative)
    try {
      const postDirReal = await this.realPostDir()
      const real = await fs.realpath(sourcePath)
      if (!isInsideOrEqual(postDirReal, real)) {
        this.warnings.push(`资源通过符号链接逃逸，已跳过：${this.post.relativePath} -> ${raw}`)
        this.cache.set(cacheKey, skipped)
        return skipped
      }
      const stat = await fs.stat(real)
      if (!stat.isFile()) {
        this.warnings.push(`资源不可用，已跳过：${this.post.relativePath} -> ${raw}`)
        this.cache.set(cacheKey, skipped)
        return skipped
      }

      const target = `${this.post.assetDir}/${safeRelative}`
      const existing = this.copies.get(target)
      if (existing && existing.source !== real) {
        this.warnings.push(`资源输出路径冲突，已跳过：${this.post.relativePath} -> ${target}`)
        this.cache.set(cacheKey, skipped)
        return skipped
      }
      this.copies.set(target, { source: real, target })
      const resolution: AssetResolution = { target, remote: null }
      this.cache.set(cacheKey, resolution)
      return resolution
    } catch {
      this.warnings.push(`资源不存在，已跳过：${this.post.relativePath} -> ${raw}`)
      this.cache.set(cacheKey, skipped)
      return skipped
    }
  }

  /** 封面：远程 URL 原样返回，本地相对路径按资源复制 */
  async resolveCover(raw: string): Promise<AssetResolution> {
    const value = raw.trim()
    if (/^https?:/i.test(value) || value.startsWith('//')) {
      return { target: null, remote: value }
    }
    if (value.startsWith('/') || value.startsWith('#') || /^data:/i.test(value)) {
      this.warnings.push(`封面使用绝对路径或 data URL，已忽略：${this.post.relativePath} -> ${value}`)
      return { target: null, remote: null }
    }
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) {
      this.warnings.push(`封面协议不受支持，已忽略：${this.post.relativePath} -> ${value}`)
      return { target: null, remote: null }
    }

    let pathPart = value
    const hashIndex = pathPart.indexOf('#')
    if (hashIndex >= 0) pathPart = pathPart.slice(0, hashIndex)
    const queryIndex = pathPart.indexOf('?')
    if (queryIndex >= 0) pathPart = pathPart.slice(0, queryIndex)

    let decoded = pathPart.replace(/\\/g, '/').replace(/^\.\/+/, '')
    try {
      decoded = decodeURIComponent(decoded)
    } catch {
      // 按字面路径处理
    }
    return this.resolve(decoded, raw)
  }
}
