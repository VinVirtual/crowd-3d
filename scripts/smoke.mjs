// Runs tests/browser in headless Chrome and prints one line per check.
import { ROOT, openBrowser } from './env.mjs'
import { startServer } from './server.mjs'

const server = await startServer(ROOT), browser = await openBrowser()
let failed = 0
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 480 } }), errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error' || /THREE|shader/i.test(m.text())) errors.push(m.text()) })
  await page.goto(`${server.url}/tests/browser/`)
  await page.waitForFunction(() => window.results, null, { timeout: 180_000 }).catch(() => errors.push('the checks did not finish'))
  const results = await page.evaluate(() => window.results ?? [])
  for (const { name, ok, detail } of results) {
    if (!ok) failed++
    console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${ok || !detail ? '' : `: ${detail}`}`)
  }
  for (const e of errors) { failed++; console.log(`FAIL  browser said: ${e.slice(0, 600)}`) }
  console.log(`${results.length} browser checks, ${failed} failed`)
} finally { await browser.close(); await server.close() }
process.exitCode = failed ? 1 : 0
