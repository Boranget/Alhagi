// ============================================================
// Blog 静态站点生成器
// ============================================================

import { promises as fs } from 'node:fs'
import path from 'node:path'
import { PostAssetResolver } from './assets'
import { loadBlogConfig, validateOutputDirectory } from './config'
import type { BlogSiteInfo } from './detect'
import { renderRss } from './feed'
import {
  countWords,
  htmlToText,
  readingTimeOf,
  truncateText,
} from './html'
import {
  cleanupStaleFiles,
  countUnknownFiles,
  readManifest,
  writeFileAtomic,
  writeManifest,
} from './manifest'
import { normalizeReference, renderMarkdown, replaceAssetPlaceholders } from './markdown'
import { assignRoutes } from './permalink'
import { scanPosts } from './posts'
import { renderSearchIndex } from './search'
import { buildTaxonomies } from './taxonomy'
import { BLOG_CLIENT_JS } from './theme/client'
import {
  pageRoute,
  renderArchiveGroups,
  renderHomeHero,
  renderPageHero,
  renderPagination,
  renderPostFooter,
  renderPostHero,
  renderPostList,
  renderPostNav,
  renderTagCloud,
  renderTaxonomyGrid,
  renderToc,
} from './theme/components'
import { renderPage } from './theme/layout'
import { BLOG_CSS } from './theme/styles'
import type {
  AssetCopy,
  BlogConfig,
  BlogPost,
  PostSeed,
  SiteRenderContext,
} from './types'
import { relativeHref, routeToFile, routeToPageDir } from './url'

export interface BlogBuildResult {
  outputDir: string
  postCount: number
  warnings: string[]
  generatedAt: string
}

export type { BlogSiteInfo }

function isInsideOrEqual(parent: string, child: string): boolean {
  const relative = path.relative(parent, child)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

function diskPath(outputDir: string, sitePath: string): string {
  return path.join(outputDir, ...sitePath.split('/'))
}

function siteTitle(site: SiteRenderContext, title: string): string {
  return `${title} - ${site.config.title}`
}

async function isDirectory(target: string): Promise<boolean> {
  try {
    const stat = await fs.stat(target)
    return stat.isDirectory()
  } catch {
    return false
  }
}

async function renderPostPage(
  seed: PostSeed,
  copies: Map<string, AssetCopy>,
  warnings: string[]
): Promise<BlogPost> {
  const rendered = await renderMarkdown(seed.body)
  const pageDir = routeToPageDir(seed.route)
  const resolver = new PostAssetResolver(seed, copies, warnings)
  const replacements = new Map<number, string>()

  for (const asset of rendered.assets) {
    const normalized = normalizeReference(asset.raw)
    if (!normalized) {
      replacements.set(asset.id, asset.raw)
      continue
    }
    const resolution = await resolver.resolve(normalized.relative, asset.raw)
    if (resolution.target !== null) {
      replacements.set(
        asset.id,
        `${relativeHref(pageDir, resolution.target)}${normalized.suffix}`
      )
    } else {
      replacements.set(asset.id, asset.raw)
    }
  }

  const html = replaceAssetPlaceholders(rendered.html, replacements)
  const text = htmlToText(html)
  const wordCount = countWords(text)
  const excerpt = seed.description.trim() !== '' ? seed.description : truncateText(text, 140)

  let coverAsset: string | null = null
  let coverRemote: string | null = null
  if (seed.cover) {
    const cover = await resolver.resolveCover(seed.cover)
    coverAsset = cover.target
    coverRemote = cover.remote
  }

  return {
    ...seed,
    html,
    toc: rendered.toc,
    excerpt,
    wordCount,
    readingTime: readingTimeOf(wordCount),
    coverAsset,
    coverRemote,
  }
}

function createSiteContext(config: BlogConfig, posts: BlogPost[]): SiteRenderContext {
  const taxonomies = buildTaxonomies(posts)
  return {
    config,
    posts,
    categories: taxonomies.categories,
    tags: taxonomies.tags,
    recent: posts.slice(0, 5),
    totalWords: posts.reduce((sum, post) => sum + post.wordCount, 0),
  }
}

function renderHomePages(site: SiteRenderContext, files: Map<string, string>): void {
  const { posts, config } = site
  const perPage = Math.max(1, config.perPage)
  const totalPages = Math.max(1, Math.ceil(posts.length / perPage))

  for (let page = 1; page <= totalPages; page += 1) {
    const pageDir = routeToPageDir(pageRoute(page))
    const slice = posts.slice((page - 1) * perPage, page * perPage)
    const main = `${renderPostList(slice, site, pageDir)}${renderPagination(
      { currentPage: page, totalPages },
      pageDir
    )}`
    const pageTitle =
      page === 1
        ? config.subtitle
          ? `${config.title} - ${config.subtitle}`
          : config.title
        : siteTitle(site, `第 ${page} 页`)
    const hero =
      page === 1
        ? renderHomeHero(site)
        : renderPageHero(`第 ${page} 页`, `共 ${posts.length} 篇文章`)

    files.set(
      routeToFile(pageRoute(page)),
      renderPage({
        site,
        pageTitle,
        description: config.description || config.subtitle || config.title,
        pageDir,
        active: 'home',
        main,
        hero,
        layout: 'page',
      })
    )
  }
}

function renderArchivePage(site: SiteRenderContext, files: Map<string, string>): void {
  const pageDir = 'archives'
  const main = `<div class="card"><div class="card-body">${renderArchiveGroups(
    site.posts,
    pageDir
  )}</div></div>`
  files.set(
    'archives/index.html',
    renderPage({
      site,
      pageTitle: siteTitle(site, '归档'),
      description: `共 ${site.posts.length} 篇文章的归档`,
      pageDir,
      active: 'archives',
      main,
      hero: renderPageHero('归档', `共 ${site.posts.length} 篇文章`),
      layout: 'page',
    })
  )
}

function renderCategoryPages(site: SiteRenderContext, files: Map<string, string>): void {
  const indexDir = 'categories'
  files.set(
    'categories/index.html',
    renderPage({
      site,
      pageTitle: siteTitle(site, '分类'),
      description: `共 ${site.categories.length} 个分类`,
      pageDir: indexDir,
      active: 'categories',
      main: renderTaxonomyGrid(site.categories, indexDir, '还没有分类。'),
      hero: renderPageHero('分类', `共 ${site.categories.length} 个分类`),
      layout: 'page',
    })
  )

  for (const entry of site.categories) {
    const pageDir = routeToPageDir(entry.route)
    files.set(
      routeToFile(entry.route),
      renderPage({
        site,
        pageTitle: siteTitle(site, `分类：${entry.name}`),
        description: `分类 ${entry.name} 下的 ${entry.count} 篇文章`,
        pageDir,
        active: 'categories',
        main: renderPostList(entry.posts, site, pageDir),
        hero: renderPageHero(entry.name, `分类 · ${entry.count} 篇文章`),
        layout: 'page',
      })
    )
  }
}

function renderTagPages(site: SiteRenderContext, files: Map<string, string>): void {
  const indexDir = 'tags'
  files.set(
    'tags/index.html',
    renderPage({
      site,
      pageTitle: siteTitle(site, '标签'),
      description: `共 ${site.tags.length} 个标签`,
      pageDir: indexDir,
      active: 'tags',
      main: `<div class="card"><div class="card-body">${renderTagCloud(
        site.tags,
        indexDir
      )}</div></div>`,
      hero: renderPageHero('标签', `共 ${site.tags.length} 个标签`),
      layout: 'page',
    })
  )

  for (const entry of site.tags) {
    const pageDir = routeToPageDir(entry.route)
    files.set(
      routeToFile(entry.route),
      renderPage({
        site,
        pageTitle: siteTitle(site, `标签：${entry.name}`),
        description: `标签 ${entry.name} 下的 ${entry.count} 篇文章`,
        pageDir,
        active: 'tags',
        main: renderPostList(entry.posts, site, pageDir),
        hero: renderPageHero(`#${entry.name}`, `标签 · ${entry.count} 篇文章`),
        layout: 'page',
      })
    )
  }
}

function renderPostPages(site: SiteRenderContext, files: Map<string, string>): void {
  site.posts.forEach((post, index) => {
    const pageDir = routeToPageDir(post.route)
    const main = `<article class="post-shell">
  <div class="post-content">${post.html}</div>
  ${renderPostFooter(post, site, pageDir)}
</article>
${renderPostNav(site.posts, index, pageDir)}`

    files.set(
      routeToFile(post.route),
      renderPage({
        site,
        pageTitle: siteTitle(site, post.title),
        description: post.description || post.excerpt || post.title,
        pageDir,
        active: 'post',
        main,
        hero: renderPostHero(post, site, pageDir),
        layout: 'post',
        aside: renderToc(post.toc),
        ogType: 'article',
      })
    )
  })
}

async function ensureSafeOutput(
  root: string,
  sourceDir: string,
  outputDir: string
): Promise<void> {
  const error = validateOutputDirectory(root, sourceDir, outputDir)
  if (error) throw new Error(error)

  await fs.mkdir(outputDir, { recursive: true })
  const stat = await fs.lstat(outputDir)
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw new Error(`输出目录必须是普通文件夹：${outputDir}`)
  }

  const realRoot = await fs.realpath(root)
  const realOutput = await fs.realpath(outputDir)
  if (realOutput === realRoot || !isInsideOrEqual(realRoot, realOutput)) {
    throw new Error(`输出目录通过符号链接逃逸出博客目录：${outputDir}`)
  }

  const realSource = await fs.realpath(sourceDir).catch(() => null)
  if (
    realSource !== null &&
    (isInsideOrEqual(realOutput, realSource) || isInsideOrEqual(realSource, realOutput))
  ) {
    throw new Error(`输出目录与文章源目录不能重叠：${outputDir}`)
  }
}

async function copyAssets(
  outputDir: string,
  copies: Map<string, AssetCopy>,
  warnings: string[]
): Promise<string[]> {
  const written: string[] = []
  const outputRoot = path.resolve(outputDir)
  for (const copy of copies.values()) {
    const target = diskPath(outputDir, copy.target)
    if (!isInsideOrEqual(outputRoot, path.resolve(target))) {
      warnings.push(`资源输出路径越界，已跳过：${copy.target}`)
      continue
    }
    try {
      await fs.mkdir(path.dirname(target), { recursive: true })
      await fs.copyFile(copy.source, target)
      written.push(copy.target)
    } catch (error: unknown) {
      warnings.push(
        `复制资源失败：${copy.target}（${error instanceof Error ? error.message : String(error)}）`
      )
    }
  }
  return written
}

async function writePages(
  outputDir: string,
  files: Map<string, string>,
  warnings: string[]
): Promise<string[]> {
  const written: string[] = []
  const outputRoot = path.resolve(outputDir)
  for (const [sitePath, content] of files) {
    const target = diskPath(outputDir, sitePath)
    if (!isInsideOrEqual(outputRoot, path.resolve(target))) {
      warnings.push(`页面输出路径越界，已跳过：${sitePath}`)
      continue
    }
    try {
      await writeFileAtomic(target, content)
      written.push(sitePath)
    } catch (error: unknown) {
      warnings.push(
        `写入页面失败：${sitePath}（${error instanceof Error ? error.message : String(error)}）`
      )
    }
  }
  return written
}

function unique(values: Iterable<string>): string[] {
  return [...new Set(values)]
}

export async function buildBlog(root: string): Promise<BlogBuildResult> {
  const trimmed = root.trim()
  if (trimmed === '') throw new Error('博客根目录不能为空')

  const loaded = await loadBlogConfig(trimmed)
  const { config, warnings } = loaded

  if (!loaded.hasBlogJson) {
    const defaultPosts = path.join(config.root, 'source', '_posts')
    if (!loaded.hasHexoConfig || !(await isDirectory(defaultPosts))) {
      throw new Error('不是博客目录：缺少 blog.json，或缺少 _config.yml + source/_posts')
    }
  }

  await ensureSafeOutput(config.root, config.sourceDir, config.outputDir)

  const previousManifest = await readManifest(config.outputDir)
  const scan = await scanPosts(config)
  warnings.push(...scan.warnings)

  assignRoutes(scan.posts, config.permalink, warnings)

  const copies = new Map<string, AssetCopy>()
  const posts: BlogPost[] = []
  for (const postSeed of scan.posts) {
    posts.push(await renderPostPage(postSeed, copies, warnings))
  }

  if (!config.url) {
    warnings.push('未配置 url，RSS 与站外分享链接将使用相对路径')
  }

  const site = createSiteContext(config, posts)
  const files = new Map<string, string>()

  renderHomePages(site, files)
  renderArchivePage(site, files)
  renderCategoryPages(site, files)
  renderTagPages(site, files)
  renderPostPages(site, files)

  files.set('search.json', renderSearchIndex(posts))
  files.set('rss.xml', renderRss(site, posts))
  files.set('assets/css/style.css', BLOG_CSS)
  files.set('assets/js/app.js', BLOG_CLIENT_JS)

  const intendedPages = files.size
  const pageWrites = await writePages(config.outputDir, files, warnings)
  const assetWrites = await copyAssets(config.outputDir, copies, warnings)
  const complete = pageWrites.length === intendedPages && assetWrites.length === copies.size

  let currentFiles = unique([...pageWrites, ...assetWrites])
  if (!complete) {
    warnings.push('部分文件写入失败，已保留上次生成结果，暂不清理旧文件')
    currentFiles = unique([...(previousManifest?.files ?? []), ...currentFiles])
  } else {
    await cleanupStaleFiles(config.outputDir, previousManifest, currentFiles)
  }

  const unknown = await countUnknownFiles(config.outputDir, currentFiles)
  if (unknown > 0) {
    warnings.push(`输出目录包含 ${unknown} 个非 Alhagi 管理的文件，已保留`)
  }

  const generatedAt = new Date().toISOString()
  await writeManifest(config.outputDir, currentFiles, generatedAt)

  return {
    outputDir: config.outputDir,
    postCount: posts.length,
    warnings,
    generatedAt,
  }
}
