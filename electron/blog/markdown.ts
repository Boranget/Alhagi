// ============================================================
// Blog Markdown 渲染
// ============================================================
//
// unified/remark 渲染正文，rehype-slug 生成标题锚点，
// rehype-highlight 提供代码高亮。相对图片/附件先替换为占位符，
// 由生成器复制资源后回填最终相对路径。

import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkFrontmatter from 'remark-frontmatter'
import remarkRehype from 'remark-rehype'
import rehypeSlug from 'rehype-slug'
import rehypeHighlight from 'rehype-highlight'
import rehypeStringify from 'rehype-stringify'
import type { Element, Root, RootContent } from 'hast'
import type { MarkdownAssetRef, RenderedMarkdown, TocItem } from './types'

const PLACEHOLDER_PREFIX = '__ALHAGI_ASSET_'

export function assetPlaceholder(id: number): string {
  return `${PLACEHOLDER_PREFIX}${id}__`
}

export function replaceAssetPlaceholders(
  html: string,
  replacements: ReadonlyMap<number, string>
): string {
  let output = html
  for (const [id, value] of replacements) {
    output = output.split(assetPlaceholder(id)).join(value)
  }
  return output
}

/** http(s)、data:、mailto:、协议相对、站内锚点、根路径都不改写 */
export function isExternalReference(raw: string): boolean {
  const value = raw.trim()
  if (value === '') return true
  if (value.startsWith('#')) return true
  if (value.startsWith('//')) return true
  if (value.startsWith('/')) return true
  return /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)
}

export interface NormalizedReference {
  /** 去掉 query/hash、解码后的相对路径 */
  relative: string
  /** 原样保留的 query/hash 后缀（含 ? 或 #） */
  suffix: string
}

/** 归一化 Markdown 中的本地引用；非法/越界返回 null */
export function normalizeReference(raw: string): NormalizedReference | null {
  const trimmed = raw.trim()
  if (trimmed === '' || isExternalReference(trimmed)) return null

  let pathPart = trimmed
  let suffix = ''
  const hashIndex = pathPart.indexOf('#')
  if (hashIndex >= 0) {
    suffix = pathPart.slice(hashIndex) + suffix
    pathPart = pathPart.slice(0, hashIndex)
  }
  const queryIndex = pathPart.indexOf('?')
  if (queryIndex >= 0) {
    suffix = pathPart.slice(queryIndex) + suffix
    pathPart = pathPart.slice(0, queryIndex)
  }

  let decoded = pathPart.replace(/\\/g, '/')
  try {
    decoded = decodeURIComponent(decoded)
  } catch {
    // 保留原始形式，后续按字面路径处理
  }
  decoded = decoded.replace(/^\.\/+/, '')

  if (decoded === '' || decoded.startsWith('/') || /^[a-zA-Z]:/.test(decoded)) return null
  const normalized = pathNormalize(decoded)
  if (normalized === null) return null
  return { relative: normalized, suffix }
}

/** POSIX 归一化并禁止逃出当前目录 */
function pathNormalize(value: string): string | null {
  const segments: string[] = []
  for (const segment of value.split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') {
      if (segments.length === 0) return null
      segments.pop()
      continue
    }
    segments.push(segment)
  }
  if (segments.length === 0) return null
  return segments.join('/')
}

function isElement(node: Root | RootContent): node is Element {
  return node.type === 'element'
}

function isParentNode(node: Root | RootContent): node is Root | Element {
  return node.type === 'root' || node.type === 'element'
}

function headingText(node: RootContent | Root): string {
  if (node.type === 'text') return node.value
  if ('children' in node && Array.isArray(node.children)) {
    return node.children.map((child) => headingText(child)).join('')
  }
  return ''
}

function collectHeadings(node: Root | RootContent, toc: TocItem[]): void {
  if (isParentNode(node)) {
    if (isElement(node)) {
      const match = /^h([1-6])$/.exec(node.tagName)
      if (match) {
        const depth = Number(match[1])
        if (depth <= 3) {
          const id = node.properties.id
          if (typeof id === 'string' && id.length > 0) {
            toc.push({ depth, id, text: headingText(node).trim() })
          }
        }
      }
    }
    for (const child of node.children) collectHeadings(child, toc)
  }
}

interface AssetCollector {
  assets: MarkdownAssetRef[]
  tokens: Map<string, number>
}

function rewriteNodeAssets(node: Root | RootContent, collector: AssetCollector): void {
  if (isParentNode(node)) {
    if (isElement(node)) {
      const { tagName, properties } = node
      const attributes: string[] =
        tagName === 'img' || tagName === 'source' || tagName === 'video' || tagName === 'audio'
          ? ['src']
          : tagName === 'a'
            ? ['href']
            : []

      for (const attribute of attributes) {
        const value = properties[attribute]
        if (typeof value !== 'string') continue
        if (isExternalReference(value)) continue

        const existing = collector.tokens.get(value)
        if (existing !== undefined) {
          properties[attribute] = assetPlaceholder(existing)
          continue
        }

        const id = collector.assets.length
        collector.tokens.set(value, id)
        collector.assets.push({
          id,
          kind: tagName === 'a' ? 'link' : 'image',
          raw: value,
          relative: normalizeReference(value)?.relative ?? '',
        })
        properties[attribute] = assetPlaceholder(id)
      }
    }
    for (const child of node.children) rewriteNodeAssets(child, collector)
  }
}

export async function renderMarkdown(body: string): Promise<RenderedMarkdown> {
  const processor = unified()
    .use(remarkParse)
    .use(remarkFrontmatter, ['yaml'])
    .use(remarkGfm)
    .use(remarkRehype)
    .use(rehypeSlug)
    .use(rehypeHighlight, { detect: false, ignoreMissing: true })
    .use(rehypeStringify)

  const mdast = processor.parse(body)
  const tree = (await processor.run(mdast)) as unknown as Root

  const collector: AssetCollector = { assets: [], tokens: new Map() }
  rewriteNodeAssets(tree, collector)

  const toc: TocItem[] = []
  collectHeadings(tree, toc)

  const html = processor.stringify(tree)
  return { html, toc, assets: collector.assets }
}
