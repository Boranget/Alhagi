// ============================================================
// Blog - 本地预览服务器
// ============================================================
//
// 生成的站点是静态 file:// 文件，开发环境主窗口来自 http://localhost，
// 直接 iframe file:// 会被 Chromium 拦截。这里用仅监听 127.0.0.1 的
// 临时 HTTP 服务把输出目录映射为 /p/<随机 token>/，供主窗口内嵌预览。
//
// 安全边界：
// - 只绑定 loopback，token 随机，路径必须落在输出目录真实路径内；
// - 只允许 GET/HEAD，不提供目录列表；
// - 资源使用 no-store，重新生成后刷新即可看到新文件。

import { createServer, type IncomingMessage, type ServerResponse, type Server } from 'node:http'
import { createReadStream, promises as fs } from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'

export interface PreviewRoute {
  root: string
  outputDir: string
}

export interface PreviewTarget {
  filePath?: string
  redirect?: string
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.pdf': 'application/pdf',
}

function isInsideOrEqual(parent: string, child: string): boolean {
  const relative = path.relative(parent, child)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

/**
 * 把 URL path 解析为输出目录内的文件。
 * - `/` / 目录路径 -> index.html；目录缺少尾斜杠时返回 redirect；
 * - 拒绝 `..`、NUL、跨盘符和符号链接逃逸。
 */
export async function resolvePreviewTarget(
  outputDir: string,
  requestPath: string,
): Promise<PreviewTarget | null> {
  let decoded: string
  try {
    decoded = decodeURIComponent(requestPath)
  } catch {
    return null
  }
  if (decoded.includes('\0')) return null

  const normalized = decoded.replace(/\\/g, '/')
  if (normalized.split('/').some(segment => segment === '..')) return null

  let realRoot: string
  try {
    realRoot = await fs.realpath(outputDir)
  } catch {
    return null
  }

  const relative = normalized.replace(/^\/+/, '')
  const candidate = path.resolve(realRoot, relative)
  if (!isInsideOrEqual(realRoot, candidate)) return null

  let stat
  try {
    stat = await fs.stat(candidate)
  } catch {
    return null
  }

  if (stat.isDirectory()) {
    if (!requestPath.endsWith('/')) {
      return { redirect: `${requestPath}/` }
    }
    const index = path.join(candidate, 'index.html')
    try {
      const indexStat = await fs.stat(index)
      if (!indexStat.isFile()) return null
      const realIndex = await fs.realpath(index)
      if (!isInsideOrEqual(realRoot, realIndex)) return null
      return { filePath: realIndex }
    } catch {
      return null
    }
  }

  if (!stat.isFile()) return null
  try {
    const realFile = await fs.realpath(candidate)
    if (!isInsideOrEqual(realRoot, realFile)) return null
    return { filePath: realFile }
  } catch {
    return null
  }
}

function contentType(filePath: string): string {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream'
}

function sendPlain(res: ServerResponse, status: number, message: string): void {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(message)
}

export class BlogPreviewServer {
  private server: Server | null = null
  private port = 0
  private startPromise: Promise<void> | null = null
  private readonly routes = new Map<string, PreviewRoute>()

  /** 注册/更新博客根目录，返回可被 iframe 加载的基础 URL。 */
  async register(root: string, outputDir: string): Promise<string> {
    await this.ensureStarted()
    let token: string | undefined
    for (const [candidate, route] of this.routes) {
      if (route.root === root) {
        token = candidate
        route.outputDir = outputDir
        break
      }
    }
    if (!token) {
      token = randomBytes(24).toString('hex')
      this.routes.set(token, { root, outputDir })
    }
    return `http://127.0.0.1:${this.port}/p/${token}/`
  }

  async close(): Promise<void> {
    const server = this.server
    this.server = null
    this.startPromise = null
    this.port = 0
    this.routes.clear()
    if (!server) return
    await new Promise<void>((resolve) => {
      server.close(() => resolve())
    })
  }

  private async ensureStarted(): Promise<void> {
    if (this.server) return
    if (!this.startPromise) {
      this.startPromise = new Promise<void>((resolve, reject) => {
        const server = createServer((req, res) => {
          this.handle(req, res).catch(() => {
            if (!res.headersSent) sendPlain(res, 500, 'Internal Server Error')
            else res.destroy()
          })
        })
        server.once('error', reject)
        server.listen(0, '127.0.0.1', () => {
          const address = server.address()
          if (!address || typeof address === 'string') {
            server.close()
            reject(new Error('Failed to allocate preview port'))
            return
          }
          server.unref()
          this.server = server
          this.port = address.port
          resolve()
        })
      }).catch((error: unknown) => {
        this.startPromise = null
        throw error
      })
    }
    await this.startPromise
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendPlain(res, 405, 'Method Not Allowed')
      return
    }

    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const segments = url.pathname.split('/')
    // ['', 'p', token, ...rest]
    const token = segments[2]
    if (segments[1] !== 'p' || !token) {
      sendPlain(res, 404, 'Not Found')
      return
    }
    const route = this.routes.get(token)
    if (!route) {
      sendPlain(res, 404, 'Not Found')
      return
    }

    let rawPath = segments.slice(3).join('/')
    // `/p/<token>/` 的剩余段是空字符串；补回根斜杠，避免被当成“目录缺尾斜杠”反复重定向。
    if (rawPath === '' && url.pathname.endsWith('/')) rawPath = '/'
    const target = await resolvePreviewTarget(route.outputDir, rawPath)
    if (!target) {
      sendPlain(res, 404, 'Not Found')
      return
    }
    if (target.redirect) {
      const location = `${url.pathname.replace(/\/?$/, '/')}${url.search}`
      res.writeHead(308, {
        Location: location,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      })
      res.end()
      return
    }

    if (!target.filePath) {
      sendPlain(res, 404, 'Not Found')
      return
    }
    const filePath = target.filePath
    const stat = await fs.stat(filePath)
    res.writeHead(200, {
      'Content-Type': contentType(filePath),
      'Content-Length': stat.size,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    if (req.method === 'HEAD') {
      res.end()
      return
    }

    await new Promise<void>((resolve) => {
      const stream = createReadStream(filePath)
      stream.on('error', () => {
        if (!res.headersSent) sendPlain(res, 500, 'Internal Server Error')
        else res.destroy()
        resolve()
      })
      stream.on('end', resolve)
      stream.pipe(res)
    })
  }
}
