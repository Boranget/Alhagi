// ============================================================
// Blog URL 工具
// ============================================================
//
// 站点全部使用相对链接，并且显式指向 index.html，
// 这样 outputDir 直接用 file:// 打开即可浏览。

import path from 'node:path'

/** 路由 '2023/中文/' -> 输出文件 '2023/中文/index.html' */
export function routeToFile(route: string): string {
  const trimmed = route.replace(/^\/+/, '')
  if (trimmed === '' || trimmed.endsWith('/')) {
    return `${trimmed}index.html`
  }
  return `${trimmed}/index.html`
}

/** 路由 '2023/中文/' -> 页面所在目录 '2023/中文' */
export function routeToPageDir(route: string): string {
  return route.replace(/^\/+/, '').replace(/\/+$/, '')
}

/** 逐段编码，保留 '/' 分隔符；用于 href/src */
export function encodeUrlPath(value: string): string {
  return value
    .split('/')
    .map((segment) => (segment === '..' || segment === '.' ? segment : encodeURIComponent(segment)))
    .join('/')
}

/** 从页面目录指向输出目录内某个文件（相对路径 + 分段编码） */
export function relativeHref(fromPageDir: string, targetFile: string): string {
  const from = fromPageDir === '' ? '.' : fromPageDir
  const relative = path.posix.relative(from, targetFile)
  return encodeUrlPath(relative)
}

/** 内容锚点：'#' + 编码后的 id */
export function anchorHref(id: string): string {
  return `#${encodeURIComponent(id)}`
}

/** 拼接站点相对 POSIX 路径，去除多余斜杠 */
export function joinSitePath(...parts: string[]): string {
  return parts
    .map((part) => part.replace(/^\/+|\/+$/g, ''))
    .filter((part) => part.length > 0)
    .join('/')
}
