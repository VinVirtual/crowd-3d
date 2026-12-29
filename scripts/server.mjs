// A small file server for local use. It answers only on 127.0.0.1 and only from the folder it is given.
import { createReadStream, realpathSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.webp': 'image/webp' }

/** The real file for a request path, or null when it is missing or outside the folder. */
export function resolveFile(root, requestPath) {
  let path
  try { path = decodeURIComponent(String(requestPath).split(/[?#]/)[0]) } catch { return null }
  if (path.includes('\0') || path.split(/[\\/]/).some((part) => part.startsWith('.') && part !== '.')) return null
  try {
    const base = realpathSync(root)
    let file = realpathSync(resolve(base, '.' + (path.startsWith('/') ? path : `/${path}`)))
    if (statSync(file).isDirectory()) file = realpathSync(join(file, 'index.html'))
    return file.startsWith(base + sep) && Object.hasOwn(TYPES, extname(file)) ? file : null
  } catch { return null }
}

export function startServer(root, { port = 41000 + Math.floor(Math.random() * 8999) } = {}) {
  const server = createServer((request, response) => {
    const host = String(request.headers.host ?? '').replace(/:\d+$/, '')
    const file = ['127.0.0.1', 'localhost'].includes(host) && ['GET', 'HEAD'].includes(request.method) ? resolveFile(root, request.url) : null
    if (!file) { response.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); return }
    response.writeHead(200, { 'content-type': TYPES[extname(file)], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
    if (request.method === 'HEAD') { response.end(); return }
    createReadStream(file).on('error', () => response.destroy()).pipe(response)
  })
  return new Promise((done, fail) => {
    server.once('error', fail)
    server.listen(port, '127.0.0.1', () => done({ url: `http://127.0.0.1:${port}`, close: () => new Promise((r) => { server.close(r); server.closeAllConnections() }) }))
  })
}
