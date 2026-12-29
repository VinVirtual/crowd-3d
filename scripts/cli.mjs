#!/usr/bin/env node
// crowd-3d command line. Run `crowd-3d help` for the list.
import { spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { ROOT, findBrowser, findFfmpeg, findPlaywright, findThree } from './env.mjs'

const HELP = `crowd-3d <command>

  check                        look for three.js, Playwright, a browser and ffmpeg
  new <folder>                 a page that runs from any static server   [--example desk-party|plaza]
  add <folder>                 copy the module into <folder>/crowd-3d (for a project that already has three.js)
  serve [folder]               local web server on 127.0.0.1             [--port N]
  measure                      draw calls, triangles and frame times of the example at desktop and phone sizes
          [--url http://...]   the same for your own page   [--seconds 10] [--out report.json] [--gpu]
  stills <seconds...>          single frames of an example film          [--out DIR] [--size 1280x720] [--example NAME]
  film                         the example film as an MP4                [--out FILE] [--size 1280x720] [--fps 30] [--crf 20]
  test                         unit tests, then the browser checks       [--no-browser]`

export function parse(argv) {
  const flags = {}, rest = [], alone = new Set(['gpu', 'no-browser'])
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) { rest.push(argv[i]); continue }
    const name = argv[i].slice(2)
    if (alone.has(name)) { flags[name] = true; continue }
    if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) throw new Error(`--${name} needs a value`)
    flags[name] = argv[++i]
  }
  return { flags, rest }
}
export function parseSize(text = '1280x720') {
  const m = /^(\d{2,4})x(\d{2,4})$/.exec(text)
  if (!m) throw new Error(`--size must look like 1280x720, got ${text}`)
  return { width: Number(m[1]), height: Number(m[2]) }
}
export function parseNumber(value, name, { min, max, fallback }) {
  if (value === undefined) return fallback
  const n = Number(value)
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`--${name} must be a number from ${min} to ${max}, got ${value}`)
  return n
}
const pageOf = (example = 'desk-party') => { if (!['desk-party', 'plaza'].includes(example)) throw new Error(`Unknown example "${example}". Use desk-party or plaza.`); return `/examples/${example}/` }

function check() {
  const items = [['three.js', findThree], ['playwright-core', () => (findPlaywright(), 'found')], ['browser', findBrowser], ['ffmpeg (only for film)', findFfmpeg]]
  let missing = Number(process.versions.node.split('.')[0]) < 20 ? 1 : 0
  console.log(`${missing ? 'MISS' : 'ok  '}  Node.js ${process.versions.node}${missing ? ': version 20 or newer is needed, from https://nodejs.org' : ''}`)
  for (const [name, find] of items) {
    try { find(); console.log(`ok    ${name}`) } catch (error) { missing++; console.log(`MISS  ${error.message}`) }
  }
  return missing ? 1 : 0
}

async function main([command = 'help', ...argv]) {
  const { flags, rest } = parse(argv)
  if (command === 'help' || command === '--help') { console.log(HELP); return 0 }
  if (command === 'check') return check()
  if (command === 'new' || command === 'add') {
    const { newProject, addModule } = await import('./project.mjs')
    const made = command === 'new' ? newProject(rest[0], { example: flags.example }) : addModule(rest[0])
    console.log(`Wrote ${made}${command === 'new' ? `\nSee it: crowd-3d serve "${made}"` : ''}`)
    return 0
  }
  if (command === 'serve') {
    const { startServer } = await import('./server.mjs')
    const folder = rest[0] ? resolve(rest[0]) : ROOT
    const { url } = await startServer(folder, flags.port ? { port: parseNumber(flags.port, 'port', { min: 1024, max: 65535 }) } : {})
    console.log(`${url}${rest[0] ? '/' : '/examples/desk-party/'}\nCtrl+C stops it.`)
    return new Promise(() => {})
  }
  if (command === 'measure') {
    const { measure, saveReport, toTable } = await import('./measure.mjs')
    const results = await measure({ url: flags.url, software: !flags.gpu, seconds: parseNumber(flags.seconds, 'seconds', { min: 1, max: 300, fallback: 10 }), log: console.error })
    console.log(`Renderer: ${results[0].renderer}\n\n${toTable(results)}`)
    if (/swiftshader|llvmpipe/i.test(results[0].renderer)) console.log('\nThis browser drew on the CPU. Compare these frame times only with each other, not with a real phone or graphics card.')
    if (flags.out) saveReport(results, resolve(flags.out))
    const errors = results.flatMap((r) => r.errors)
    errors.forEach((e) => console.error(`page error: ${e}`))
    return errors.length ? 1 : 0
  }
  if (command === 'stills') {
    if (rest.length === 0) throw new Error('Say which seconds: crowd-3d stills 1 5 12')
    const { saveStills } = await import('./film.mjs')
    const times = rest.map((t) => parseNumber(t, 'seconds', { min: 0, max: 600 }))
    for (const { file } of await saveStills({ times, out: resolve(flags.out ?? 'out'), page: pageOf(flags.example), ...parseSize(flags.size) })) console.log(file)
    return 0
  }
  if (command === 'film') {
    const { saveFilm } = await import('./film.mjs')
    const { out, frames } = await saveFilm({ out: resolve(flags.out ?? 'out/film.mp4'), page: pageOf(flags.example), fps: parseNumber(flags.fps, 'fps', { min: 5, max: 60, fallback: 30 }), crf: parseNumber(flags.crf, 'crf', { min: 0, max: 51, fallback: 20 }), log: console.error, ...parseSize(flags.size) })
    console.log(`${out} (${frames} frames)`)
    return 0
  }
  if (command === 'test') {
    const go = (args) => spawnSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' }).status ?? 1
    const units = go(['--test', join('tests', '*.test.mjs')])
    return units || flags['no-browser'] ? units : go([join('scripts', 'smoke.mjs')])
  }
  throw new Error(`Unknown command "${command}".\n\n${HELP}`)
}

if (process.argv[1] && import.meta.url.endsWith('/scripts/cli.mjs') && /(cli\.mjs|crowd-3d)$/.test(process.argv[1])) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code }, (error) => { console.error(`crowd-3d: ${error.message}`); process.exitCode = 2 })
}
