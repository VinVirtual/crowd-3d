// Draws frames of a page in film mode (window.demo.draw(t)) and joins them into an MP4, or saves single stills.
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { ROOT, findFfmpeg, openBrowser } from './env.mjs'
import { startServer } from './server.mjs'

/** Runs `use(draw, seconds)` with a page open. draw(t) returns { image, stats }. */
export async function withFilm({ page: path = '/examples/desk-party/', query = 'film', width = 1280, height = 720, root = ROOT }, use) {
  const server = await startServer(root), browser = await openBrowser()
  try {
    const page = await browser.newPage({ viewport: { width, height } }), errors = []
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    await page.goto(`${server.url}${path}?${query}`)
    await page.waitForFunction(() => window.demo?.ready || !document.getElementById('problem')?.hidden, null, { timeout: 60_000 }).catch(() => {})
    const seconds = await page.evaluate(() => window.demo?.seconds)
    if (!seconds) throw new Error(`The page did not start.\n${errors.join('\n')}`)
    const draw = async (t, type = 'image/png') => {
      const { data, stats } = await page.evaluate(([at, kind]) => { const s = window.demo.draw(at); return { stats: s, data: document.querySelector('canvas').toDataURL(kind, 0.95) } }, [t, type])
      if (errors.length) throw new Error(errors.join('\n'))
      return { image: Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'), stats }
    }
    return await use(draw, seconds)
  } finally { await browser.close(); await server.close() }
}

export async function saveStills({ times, out, ...options }) {
  return withFilm(options, async (draw) => {
    const files = []
    for (const t of [...times].sort((a, b) => a - b)) {
      const { image, stats } = await draw(t), file = resolve(out, `still-${t.toFixed(2)}.png`)
      mkdirSync(out, { recursive: true })
      writeFileSync(file, image)
      files.push({ file, stats })
    }
    return files
  })
}

export async function saveFilm({ out, fps = 30, crf = 20, log = () => {}, ...options }) {
  mkdirSync(dirname(out), { recursive: true })
  return withFilm(options, async (draw, seconds) => {
    const ffmpeg = spawn(findFfmpeg(), ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-threads', '4', '-movflags', '+faststart', out], { stdio: ['pipe', 'ignore', 'pipe'] })
    let problem = ''
    ffmpeg.stderr.on('data', (d) => { problem += d })
    const finished = new Promise((done, fail) => { ffmpeg.on('error', fail); ffmpeg.on('close', (code) => (code === 0 ? done() : fail(new Error(`ffmpeg stopped: ${problem.trim()}`)))) })
    finished.catch(() => {}) // reported by the await below
    ffmpeg.stdin.on('error', () => {})
    const total = Math.round(seconds * fps)
    try {
      for (let i = 0; i < total && ffmpeg.exitCode === null; i++) {
        const { image } = await draw(i / fps)
        if (!ffmpeg.stdin.write(image)) await Promise.race([new Promise((r) => ffmpeg.stdin.once('drain', r)), finished])
        if (i % fps === 0) log(`frame ${i} of ${total}`)
      }
      ffmpeg.stdin.end()
      await finished
    } catch (error) {
      ffmpeg.kill('SIGKILL') // otherwise it waits for more frames for ever
      throw error
    }
    return { out, frames: total }
  })
}
