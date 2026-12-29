// Finds the tools the scripts need: three.js, Playwright, a browser, ffmpeg. Each has an override variable.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const run = (command, args) => execFileSync(command, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
const onPath = (name) => { try { return run('which', [name]).split('\n')[0] || null } catch { return null } }

export function findThree() {
  const dir = join(ROOT, 'node_modules', 'three')
  if (!existsSync(join(dir, 'build', 'three.module.js'))) throw new Error(`three.js is not installed. Run: npm install --prefix "${ROOT}"`)
  return dir
}

export function findPlaywright() {
  const require = createRequire(import.meta.url)
  for (const name of [process.env.PLAYWRIGHT_CORE, 'playwright-core'].filter(Boolean)) {
    try { return require(name).chromium } catch { /* try the next place */ }
  }
  throw new Error(`playwright-core is not installed. Run: npm install --prefix "${ROOT}"`)
}

export function findBrowser() {
  const own = process.env.CROWD_CHROME
  if (own) { if (existsSync(own)) return own; throw new Error(`CROWD_CHROME points at ${own}, which does not exist`) }
  const found = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].map(onPath).find(Boolean)
    ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'].find(existsSync)
  if (found) return found
  try { const p = findPlaywright().executablePath(); if (existsSync(p)) return p } catch { /* reported below */ }
  throw new Error('No Chrome or Chromium found. Install one, run `npx playwright-core install chromium`, or set CROWD_CHROME=/path/to/chrome')
}

export function findFfmpeg() {
  if (process.env.FF) return process.env.FF
  const system = onPath('ffmpeg')
  if (system) return system
  for (const python of [join(homedir(), 'kokoro/.venv/bin/python'), 'python3']) {
    try { return run(python, ['-I', '-c', 'import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())']) } catch { /* try the next place */ }
  }
  throw new Error('ffmpeg not found. Install ffmpeg, or `pip install imageio-ffmpeg`, or set FF=/path/to/ffmpeg')
}

/** `software` uses Chrome's CPU renderer, which works without a graphics card but is far slower than one. */
export async function openBrowser({ software = true } = {}) {
  const args = ['--ignore-gpu-blocklist', ...(software ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader-webgl'] : [])]
  return findPlaywright().launch({ executablePath: findBrowser(), args, timeout: 60_000 })
}
