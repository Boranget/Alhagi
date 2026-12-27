// ============================================================
// Blog RSS 2.0
// ============================================================

import { escapeHtml, formatRfc822 } from './html'
import { encodeUrlPath, routeToFile } from './url'
import type { BlogPost, SiteRenderContext } from './types'

function siteBaseUrl(site: SiteRenderContext): string {
  return site.config.url.replace(/\/+$/, '')
}

function postLink(post: BlogPost, site: SiteRenderContext): string {
  const base = siteBaseUrl(site)
  const path = encodeUrlPath(routeToFile(post.route))
  return base === '' ? path : `${base}/${encodeUrlPath(post.route)}`
}

export function renderRss(site: SiteRenderContext, posts: BlogPost[]): string {
  const base = siteBaseUrl(site)
  const channelLink = base === '' ? 'index.html' : `${base}/`
  const buildDate = posts[0]?.updated ?? posts[0]?.date ?? new Date()

  const items = posts
    .map((post) => {
      const link = postLink(post, site)
      const categories = [...post.categories, ...post.tags]
        .map((name) => `      <category>${escapeHtml(name)}</category>`)
        .join('\n')
      return `    <item>
      <title>${escapeHtml(post.title)}</title>
      <link>${escapeHtml(link)}</link>
      <guid isPermaLink="false">${escapeHtml(link)}</guid>
      <pubDate>${escapeHtml(formatRfc822(post.date))}</pubDate>
      <description>${escapeHtml(post.excerpt)}</description>
${categories}
    </item>`
    })
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeHtml(site.config.title)}</title>
    <link>${escapeHtml(channelLink)}</link>
    <description>${escapeHtml(site.config.description || site.config.subtitle || site.config.title)}</description>
    <language>${escapeHtml(site.config.language || 'zh-CN')}</language>
    <lastBuildDate>${escapeHtml(formatRfc822(buildDate))}</lastBuildDate>
    <generator>Alhagi Blog</generator>
${items}
  </channel>
</rss>
`
}
