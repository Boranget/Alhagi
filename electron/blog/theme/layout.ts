// ============================================================
// Blog 页面骨架
// ============================================================

import { escapeCssValue, escapeHtml, truncateText } from '../html'
import { relativeHref } from '../url'
import type { SiteRenderContext } from '../types'
import { renderFooter, renderNav, renderSidebar, type NavKey } from './components'
import { ICON_ARROW_UP } from './icons'

export type PageLayout = 'page' | 'post' | 'plain'

export interface PageRenderOptions {
  site: SiteRenderContext
  /** 完整 <title> */
  pageTitle: string
  description: string
  pageDir: string
  active: NavKey
  main: string
  layout?: PageLayout
  /** 预渲染的 hero */
  hero?: string
  /** 预渲染的 aside（文章 TOC、自定义侧栏） */
  aside?: string
  /** 是否禁用站点侧栏（文章页用 aside 代替） */
  bodyClass?: string
  ogType?: 'website' | 'article'
}

function layoutClass(options: PageRenderOptions, hasAside: boolean): string {
  if (options.layout === 'post') {
    return hasAside ? 'layout layout--post' : 'layout layout--post no-aside'
  }
  if (options.layout === 'plain') return 'layout layout--plain'
  return hasAside ? 'layout' : 'layout layout--plain'
}

export function renderPage(options: PageRenderOptions): string {
  const site = options.site
  const cssHref = relativeHref(options.pageDir, 'assets/css/style.css')
  const jsHref = relativeHref(options.pageDir, 'assets/js/app.js')
  const rssHref = relativeHref(options.pageDir, 'rss.xml')
  const description = truncateText(options.description, 160)
  const lang = site.config.language || 'zh-CN'
  const asideColumn =
    options.aside && options.aside.trim().length > 0
      ? options.aside
      : options.layout === 'post'
        ? ''
        : renderSidebar(site, options.pageDir)

  return `<!DOCTYPE html>
<html lang="${escapeHtml(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(options.pageTitle)}</title>
<meta name="description" content="${escapeHtml(description)}">
<meta name="generator" content="Alhagi Blog">
<meta property="og:site_name" content="${escapeHtml(site.config.title)}">
<meta property="og:title" content="${escapeHtml(options.pageTitle)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:type" content="${options.ogType ?? 'website'}">
<link rel="stylesheet" href="${escapeHtml(cssHref)}">
<style>:root{--accent:${escapeCssValue(site.config.theme.accent)}}</style>
<link rel="alternate" type="application/rss+xml" title="${escapeHtml(
    site.config.title
  )} RSS" href="${escapeHtml(rssHref)}">
</head>
<body${options.bodyClass ? ` class="${escapeHtml(options.bodyClass)}"` : ''}>
<a class="skip-link" href="#main">跳到正文</a>
${renderNav(site, options.active, options.pageDir)}
${options.hero ?? ''}
<main id="main">
  <div class="page-body">
    <div class="container">
      <div class="${layoutClass(options, asideColumn !== '')}">
        <div class="content-column">${options.main}</div>
        ${asideColumn}
      </div>
    </div>
  </div>
</main>
${renderFooter(site, options.pageDir)}
<button class="back-to-top" type="button" aria-label="返回顶部" title="返回顶部">${ICON_ARROW_UP}</button>
<script src="${escapeHtml(jsHref)}" defer></script>
</body>
</html>`
}
