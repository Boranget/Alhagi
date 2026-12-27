// ============================================================
// Blog 主题组件：导航、卡片、侧栏、分页、归档、TOC
// ============================================================

import { escapeHtml, formatDate } from '../html'
import { anchorHref, relativeHref, routeToFile } from '../url'
import type { BlogPost, SiteRenderContext, TaxonomyEntry, TocItem } from '../types'
import {
  ICON_ARCHIVE,
  ICON_ARROW_RIGHT,
  ICON_CALENDAR,
  ICON_CLOCK,
  ICON_FOLDER,
  ICON_INFO,
  ICON_MEGAPHONE,
  ICON_MENU,
  ICON_MOON,
  ICON_RSS,
  ICON_SUN,
  ICON_TAG,
} from './icons'

export type NavKey = 'home' | 'archives' | 'categories' | 'tags' | 'post' | 'none'

export interface NavItem {
  key: NavKey
  label: string
  route: string
}

const NAV_ITEMS: NavItem[] = [
  { key: 'home', label: '首页', route: '' },
  { key: 'archives', label: '归档', route: 'archives/' },
  { key: 'categories', label: '分类', route: 'categories/' },
  { key: 'tags', label: '标签', route: 'tags/' },
]

function postHref(post: BlogPost, pageDir: string): string {
  return relativeHref(pageDir, routeToFile(post.route))
}

function taxonomyRoute(entries: TaxonomyEntry[], name: string): string | null {
  return entries.find((entry) => entry.name === name)?.route ?? null
}

function renderChips(
  names: string[],
  entries: TaxonomyEntry[] | null,
  pageDir: string,
  className = 'meta-chip'
): string {
  if (names.length === 0) return ''
  return names
    .map((name) => {
      const route = entries ? taxonomyRoute(entries, name) : null
      if (!route) return `<span class="${className}">${escapeHtml(name)}</span>`
      return `<a class="${className}" href="${escapeHtml(relativeHref(pageDir, routeToFile(route)))}">${escapeHtml(name)}</a>`
    })
    .join('')
}

export function renderNav(site: SiteRenderContext, active: NavKey, pageDir: string): string {
  const homeHref = relativeHref(pageDir, 'index.html')
  const links = NAV_ITEMS.map((item) => {
    const isActive = item.key === active
    return `<a class="nav-link${isActive ? ' active' : ''}" href="${escapeHtml(
      relativeHref(pageDir, routeToFile(item.route))
    )}"${isActive ? ' aria-current="page"' : ''}>${item.label}</a>`
  }).join('')

  return `<header class="site-header" id="site-header">
  <div class="container nav-inner">
    <a class="brand" href="${escapeHtml(homeHref)}">
      <span class="brand-mark" aria-hidden="true">${escapeHtml(firstCharacter(site.config.title))}</span>
      <span class="brand-text">${escapeHtml(site.config.title)}</span>
    </a>
    <nav class="nav-links" aria-label="主导航">${links}</nav>
    <div class="nav-actions">
      <button class="icon-button theme-toggle" type="button" aria-label="切换深浅色主题" title="切换深浅色主题">${ICON_SUN}${ICON_MOON}</button>
      <button class="icon-button nav-toggle" type="button" aria-label="展开菜单" aria-expanded="false" data-menu-toggle>${ICON_MENU}</button>
    </div>
  </div>
</header>`
}

function firstCharacter(value: string): string {
  return Array.from(value.trim())[0] ?? 'A'
}

export function renderHomeHero(site: SiteRenderContext): string {
  const subtitle = site.config.subtitle
    ? `<p class="hero-subtitle">${escapeHtml(site.config.subtitle)}</p>`
    : ''
  return `<section class="hero">
  <div class="hero-inner">
    <h1 class="hero-title">${escapeHtml(site.config.title)}</h1>
    ${subtitle}
  </div>
  <div class="hero-wave" aria-hidden="true"><svg viewBox="0 0 1440 60" preserveAspectRatio="none"><path d="M0 32c180-32 360-32 540 0s360 32 540 0 300-20 360-12v40H0Z"/></svg></div>
</section>`
}

export function renderPageHero(title: string, subtitle: string): string {
  return `<section class="hero hero--compact">
  <div class="hero-inner">
    <h1 class="hero-title">${escapeHtml(title)}</h1>
    ${subtitle ? `<p class="hero-subtitle">${escapeHtml(subtitle)}</p>` : ''}
  </div>
  <div class="hero-wave" aria-hidden="true"><svg viewBox="0 0 1440 60" preserveAspectRatio="none"><path d="M0 32c180-32 360-32 540 0s360 32 540 0 300-20 360-12v40H0Z"/></svg></div>
</section>`
}

export function renderPostHero(post: BlogPost, site: SiteRenderContext, pageDir: string): string {
  const cover =
    post.coverAsset !== null
      ? `<img class="hero-cover" src="${escapeHtml(relativeHref(pageDir, post.coverAsset))}" alt="" aria-hidden="true">`
      : post.coverRemote !== null
        ? `<img class="hero-cover" src="${escapeHtml(post.coverRemote)}" alt="" aria-hidden="true">`
        : ''

  const categories = renderChips(post.categories, site.categories, pageDir)
  const updated =
    post.updated && formatDate(post.updated) !== formatDate(post.date)
      ? `<span>更新于 ${escapeHtml(formatDate(post.updated))}</span>`
      : ''

  return `<section class="post-hero">
  ${cover}
  <div class="post-hero-inner">
    <div class="post-meta">
      <span>${ICON_CALENDAR}${escapeHtml(formatDate(post.date))}</span>
      <span>${ICON_CLOCK}${post.readingTime} 分钟阅读</span>
      ${updated}
      ${categories}
    </div>
    <h1 class="post-title">${escapeHtml(post.title)}</h1>
    <div class="tag-list">${renderChips(post.tags, site.tags, pageDir, 'tag-chip')}</div>
  </div>
</section>`
}

export function renderPostCard(post: BlogPost, site: SiteRenderContext, pageDir: string): string {
  const href = postHref(post, pageDir)
  const coverSrc =
    post.coverAsset !== null
      ? relativeHref(pageDir, post.coverAsset)
      : post.coverRemote
  const cover = coverSrc
    ? `<a class="post-cover" href="${escapeHtml(href)}" tabindex="-1" aria-hidden="true"><img src="${escapeHtml(
        coverSrc
      )}" alt="" loading="lazy"></a>`
    : ''

  const categories = renderChips(post.categories, site.categories, pageDir)
  const tags = post.tags.length
    ? `<div class="tag-list">${post.tags
        .slice(0, 5)
        .map((tag) => {
          const route = taxonomyRoute(site.tags, tag)
          if (!route) return `<span class="tag-chip">${escapeHtml(tag)}</span>`
          return `<a class="tag-chip" href="${escapeHtml(
            relativeHref(pageDir, routeToFile(route))
          )}">${escapeHtml(tag)}</a>`
        })
        .join('')}</div>`
    : ''

  return `<article class="post-card${cover ? '' : ' post-card--nocover'}">
  ${cover}
  <div class="post-card-body">
    <div class="post-meta">
      <span>${ICON_CALENDAR}${escapeHtml(formatDate(post.date))}</span>
      ${categories}
      <span>${ICON_CLOCK}${post.readingTime} 分钟</span>
    </div>
    <h2 class="post-card-title"><a href="${escapeHtml(href)}">${escapeHtml(post.title)}</a></h2>
    <p class="post-excerpt">${escapeHtml(post.excerpt)}</p>
    ${tags}
    <a class="read-more" href="${escapeHtml(href)}">阅读全文${ICON_ARROW_RIGHT}</a>
  </div>
</article>`
}

export function renderPostList(posts: BlogPost[], site: SiteRenderContext, pageDir: string): string {
  if (posts.length === 0) {
    return `<div class="empty-state">这里还没有文章。</div>`
  }
  return `<div class="post-list">${posts
    .map((post) => renderPostCard(post, site, pageDir))
    .join('')}</div>`
}

export function pageRoute(page: number): string {
  return page <= 1 ? '' : `page/${page}/`
}

export interface PaginationInfo {
  currentPage: number
  totalPages: number
}

export function renderPagination(info: PaginationInfo, pageDir: string): string {
  if (info.totalPages <= 1) return ''
  const link = (page: number, label: string, extraClass = ''): string => {
    const classes = `page-link${extraClass}`
    if (page < 1 || page > info.totalPages) {
      return `<span class="${classes} disabled">${label}</span>`
    }
    return `<a class="${classes}" href="${escapeHtml(
      relativeHref(pageDir, routeToFile(pageRoute(page)))
    )}">${label}</a>`
  }

  const numbers: string[] = []
  for (let page = 1; page <= info.totalPages; page += 1) {
    if (page === info.currentPage) {
      numbers.push(`<span class="page-link active" aria-current="page">${page}</span>`)
    } else {
      numbers.push(link(page, String(page)))
    }
  }

  return `<nav class="pagination" aria-label="分页">
    ${link(info.currentPage - 1, '上一页')}
    ${numbers.join('')}
    ${link(info.currentPage + 1, '下一页')}
  </nav>`
}

export function renderSidebar(site: SiteRenderContext, pageDir: string): string {
  const author = site.config.author || site.config.title
  const description = site.config.description || site.config.subtitle
  const recent = site.posts.slice(0, 5)
  const categories = site.categories.slice(0, 8)
  const tags = site.tags.slice(0, 40)
  const since = site.config.theme.since

  const announcement = site.config.theme.announcement
    ? `<section class="card">
  <div class="card-head">${ICON_MEGAPHONE}<span>公告</span></div>
  <div class="card-body"><p class="announcement">${escapeHtml(site.config.theme.announcement)}</p></div>
</section>`
    : ''

  return `<aside class="sidebar" aria-label="侧栏">
  <section class="card author-card">
    <div class="author-avatar" aria-hidden="true">${escapeHtml(firstCharacter(author))}</div>
    <h2 class="author-name">${escapeHtml(author)}</h2>
    ${description ? `<p class="author-desc">${escapeHtml(description)}</p>` : ''}
    <div class="author-stats">
      <span><strong>${site.posts.length}</strong>文章</span>
      <span><strong>${site.categories.length}</strong>分类</span>
      <span><strong>${site.tags.length}</strong>标签</span>
    </div>
  </section>
  ${announcement}
  <section class="card">
    <div class="card-head">${ICON_CLOCK}<span>最近更新</span></div>
    <div class="card-body card-body--tight">
      <ul class="side-list">
        ${recent
          .map(
            (post) => `<li><a href="${escapeHtml(postHref(post, pageDir))}" title="${escapeHtml(
              post.title
            )}">${escapeHtml(post.title)}</a><span class="side-date">${escapeHtml(
              formatDate(post.date).slice(5)
            )}</span></li>`
          )
          .join('')}
      </ul>
    </div>
  </section>
  <section class="card">
    <div class="card-head">${ICON_FOLDER}<span>分类</span></div>
    <div class="card-body">
      <div class="side-taxonomy">
        ${categories
          .map(
            (entry) =>
              `<a href="${escapeHtml(
                relativeHref(pageDir, routeToFile(entry.route))
              )}">${escapeHtml(entry.name)}<span class="count">${entry.count}</span></a>`
          )
          .join('')}
      </div>
    </div>
  </section>
  <section class="card">
    <div class="card-head">${ICON_TAG}<span>标签</span></div>
    <div class="card-body">
      <div class="side-taxonomy">
        ${tags
          .map(
            (entry) =>
              `<a href="${escapeHtml(
                relativeHref(pageDir, routeToFile(entry.route))
              )}">${escapeHtml(entry.name)}<span class="count">${entry.count}</span></a>`
          )
          .join('')}
      </div>
    </div>
  </section>
  <section class="card">
    <div class="card-head">${ICON_INFO}<span>站点信息</span></div>
    <div class="card-body">
      <div class="site-info">
        <span><strong>${site.posts.length}</strong>文章</span>
        <span><strong>${site.tags.length}</strong>标签</span>
        <span><strong>${site.categories.length}</strong>分类</span>
        <span><strong>${formatWordCount(site.totalWords)}</strong>总字数</span>
      </div>
      ${since ? `<p class="announcement" style="margin:12px 0 0">本站始于 ${since} 年</p>` : ''}
    </div>
  </section>
</aside>`
}

function formatWordCount(value: number): string {
  if (value >= 10000) return `${(value / 10000).toFixed(1)}w`
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`
  return String(value)
}

export function renderToc(toc: TocItem[]): string {
  if (toc.length === 0) return ''
  return `<aside class="sidebar" aria-label="文章目录">
  <section class="card toc-card">
    <div class="card-head">${ICON_ARCHIVE}<span>目录</span></div>
    <nav class="card-body card-body--tight">
      <ul class="toc-list">
        ${toc
          .map(
            (item) =>
              `<li><a class="toc-depth-${item.depth}" href="${escapeHtml(
                anchorHref(item.id)
              )}" data-toc-target="${escapeHtml(item.id)}">${escapeHtml(item.text)}</a></li>`
          )
          .join('')}
      </ul>
    </nav>
  </section>
</aside>`
}

export function renderPostFooter(post: BlogPost, site: SiteRenderContext, pageDir: string): string {
  const tags = post.tags.length
    ? `<div class="post-tags">${post.tags
        .map((tag) => {
          const route = taxonomyRoute(site.tags, tag)
          if (!route) return `<span class="tag-chip">${escapeHtml(tag)}</span>`
          return `<a class="tag-chip" href="${escapeHtml(
            relativeHref(pageDir, routeToFile(route))
          )}">${escapeHtml(tag)}</a>`
        })
        .join('')}</div>`
    : ''
  return `<footer class="post-footer">
    ${tags}
    <span class="footer-note">${post.wordCount} 字 · 约 ${post.readingTime} 分钟</span>
  </footer>`
}

export function renderPostNav(
  posts: BlogPost[],
  index: number,
  pageDir: string
): string {
  const newer = index > 0 ? posts[index - 1] : null
  const older = index < posts.length - 1 ? posts[index + 1] : null
  if (!newer && !older) return ''

  const newerLink = newer
    ? `<a class="prev" href="${escapeHtml(postHref(newer, pageDir))}"><span class="label">上一篇</span><span class="title">${escapeHtml(
        newer.title
      )}</span></a>`
    : `<span></span>`
  const olderLink = older
    ? `<a class="next" href="${escapeHtml(postHref(older, pageDir))}"><span class="label">下一篇</span><span class="title">${escapeHtml(
        older.title
      )}</span></a>`
    : `<span></span>`
  return `<nav class="post-nav" aria-label="相邻文章">${newerLink}${olderLink}</nav>`
}

export function renderArchiveGroups(posts: BlogPost[], pageDir: string): string {
  if (posts.length === 0) {
    return `<div class="empty-state">还没有文章。</div>`
  }
  const years = new Map<string, BlogPost[]>()
  for (const post of posts) {
    const year = String(post.date.getFullYear())
    const bucket = years.get(year)
    if (bucket) bucket.push(post)
    else years.set(year, [post])
  }

  const groups = [...years.entries()]
    .map(
      ([year, yearPosts]) => `<section class="archive-year">
  <h2 class="archive-year-title">${escapeHtml(year)}<span class="year-count">${yearPosts.length} 篇</span></h2>
  <ul class="archive-list">
    ${yearPosts
      .map(
        (post) => `<li class="archive-item">
      <span class="archive-date">${escapeHtml(formatDate(post.date).slice(5))}</span>
      <a class="archive-title" href="${escapeHtml(postHref(post, pageDir))}">${escapeHtml(post.title)}</a>
      ${post.categories.length ? `<span class="archive-cats">${escapeHtml(post.categories.join(' / '))}</span>` : ''}
    </li>`
      )
      .join('')}
  </ul>
</section>`
    )
    .join('')

  return `<div class="archive-list">${groups}</div>`
}

export function renderTaxonomyGrid(
  entries: TaxonomyEntry[],
  pageDir: string,
  emptyText: string
): string {
  if (entries.length === 0) {
    return `<div class="empty-state">${escapeHtml(emptyText)}</div>`
  }
  return `<div class="taxonomy-grid">
    ${entries
      .map(
        (entry) =>
          `<a class="taxonomy-item" href="${escapeHtml(
            relativeHref(pageDir, routeToFile(entry.route))
          )}"><span class="name">${escapeHtml(entry.name)}</span><span class="count">${entry.count}</span></a>`
      )
      .join('')}
  </div>`
}

export function renderTagCloud(entries: TaxonomyEntry[], pageDir: string): string {
  if (entries.length === 0) {
    return `<div class="empty-state">还没有标签。</div>`
  }
  return `<div class="tag-cloud">
    ${entries
      .map(
        (entry) =>
          `<a href="${escapeHtml(
            relativeHref(pageDir, routeToFile(entry.route))
          )}">${escapeHtml(entry.name)}<span class="cloud-count">${entry.count}</span></a>`
      )
      .join('')}
  </div>`
}

export function renderFooter(site: SiteRenderContext, pageDir: string): string {
  const year = new Date().getFullYear()
  const since = site.config.theme.since
  const range = since && since < year ? `${since}–${year}` : String(since ?? year)
  const author = site.config.author || site.config.title
  const rss = relativeHref(pageDir, 'rss.xml')
  return `<footer class="site-footer">
  <div class="container footer-inner">
    <span>© ${escapeHtml(range)} ${escapeHtml(author)}</span>
    <span>由 <strong>Alhagi</strong> 生成 · <a href="${escapeHtml(rss)}">RSS 订阅</a> ${ICON_RSS}</span>
  </div>
</footer>`
}

export function renderEmpty(message: string): string {
  return `<div class="empty-state">${escapeHtml(message)}</div>`
}
