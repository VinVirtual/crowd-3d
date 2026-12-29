// Opens a page in a real browser at desktop and phone sizes and reports draw calls, triangles and frame times.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { ROOT, openBrowser } from './env.mjs'
import { installCounter, summarise } from './gl-counter.mjs'
import { startServer } from './server.mjs'

export const VIEWS = [
  { name: 'desktop', tier: 'high', width: 1440, height: 900, scale: 1 },
  { name: 'phone, medium tier', tier: 'medium', width: 390, height: 844, scale: 3, phone: true },
  { name: 'phone, low tier', tier: 'low', width: 390, height: 844, scale: 3, phone: true },
]

export function checkUrl(url) {
  let parsed
  try { parsed = new URL(url) } catch { throw new Error(`Not a web address: ${url}`) }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error(`Only http and https pages can be measured, got ${parsed.protocol}`)
  return parsed
}

export async function measure({ url, views = VIEWS, seconds = 10, software = true, log = () => {} } = {}) {
  const server = url ? null : await startServer(ROOT)
  const base = url ? checkUrl(url) : new URL(`${server.url}/examples/desk-party/`)
  const browser = await openBrowser({ software })
  const results = []
  try {
    for (const view of views) {
      log(`measuring ${view.name}`)
      const context = await browser.newContext({ viewport: { width: view.width, height: view.height }, deviceScaleFactor: view.scale, isMobile: Boolean(view.phone), hasTouch: Boolean(view.phone) })
      const page = await context.newPage(), errors = []
      page.on('pageerror', (e) => errors.push(String(e)))
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
      await page.addInitScript(installCounter)
      const address = new URL(base)
      if (!url) address.searchParams.set('tier', view.tier)
      await page.goto(address.href, { timeout: 60_000 })
      await page.waitForFunction(() => window.__frames?.filter((f) => f.calls > 0).length > 5, null, { timeout: 120_000 })
      await page.waitForTimeout(seconds * 1000)
      const info = await page.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl2'), ext = gl?.getExtension('WEBGL_debug_renderer_info')
        return { frames: window.__frames, renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown', crowd: window.demo?.party?.crowd.stats() ?? null }
      })
      results.push({ view: view.name, size: `${view.width}x${view.height} @${view.scale}`, renderer: info.renderer, ...summarise(info.frames), crowd: info.crowd, errors })
      await context.close()
    }
  } finally { await browser.close(); await server?.close() }
  return results
}

export function toTable(results) {
  const n = (v) => Number(v).toLocaleString('en')
  return [
    '| View | Size | Characters | Draw calls | Triangles | Character triangles / budget | Frame median | Frame p95 |', '|---|---|---|---|---|---|---|---|',
    ...results.map((r) => `| ${r.view} | ${r.size} | ${r.crowd ? r.crowd.characters : '-'} | ${r.calls} | ${n(r.triangles)} | ${r.crowd ? `${n(r.crowd.triangles)} / ${n(r.crowd.budget)}` : '-'} | ${r.medianMs} ms | ${r.p95Ms} ms |`),
  ].join('\n')
}

export function saveReport(results, file) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `${JSON.stringify(results, null, 2)}\n`)
}
