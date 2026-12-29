// Copies the module, or a whole starter page, into someone's project. Never writes over existing files.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { ROOT, findThree } from './env.mjs'

/** Copies src/ to <dir>/crowd-3d for a project that already has three.js. */
export function addModule(dir) {
  if (!dir) throw new Error('Say where: crowd-3d add <folder>')
  const target = resolve(dir, 'crowd-3d')
  if (existsSync(target)) throw new Error(`${target} already exists. Move it away first; nothing was changed.`)
  mkdirSync(target, { recursive: true })
  cpSync(join(ROOT, 'src'), target, { recursive: true })
  cpSync(join(ROOT, 'LICENSE'), join(target, 'LICENSE'))
  return target
}

/** The importmap paths of an example page, pointed at files inside the new folder. */
export function rewriteImports(html) {
  const swaps = [['../../node_modules/three/build/three.module.js', './three/three.module.js'], ['../../node_modules/three/examples/jsm/', './three/addons/'], ['../../src/index.js', './crowd-3d/index.js']]
  return swaps.reduce((text, [from, to]) => {
    if (!text.includes(from)) throw new Error(`The example page no longer mentions ${from}`)
    return text.replaceAll(from, to)
  }, html)
}

/** A folder that runs from any static web server: page, module and three.js. */
export function newProject(dir, { example = 'desk-party' } = {}) {
  if (!dir) throw new Error('Say where: crowd-3d new <folder>')
  const from = join(ROOT, 'examples', basename(example))
  if (example !== basename(example) || !existsSync(join(from, 'index.html'))) throw new Error(`Unknown example "${example}". Use desk-party or plaza.`)
  const target = resolve(dir), three = findThree()
  if (existsSync(target) && readdirSync(target).length > 0) throw new Error(`${target} is not empty. Choose a new folder; nothing was changed.`)
  mkdirSync(join(target, 'three', 'addons', 'controls'), { recursive: true })
  for (const name of readdirSync(from).filter((n) => /\.(html|js|css)$/.test(n))) {
    const text = readFileSync(join(from, name), 'utf8')
    writeFileSync(join(target, name), name === 'index.html' ? rewriteImports(text) : text)
  }
  // three.core.js exists from r171 on; earlier versions are one file
  for (const name of ['three.module.js', 'three.core.js'].filter((n) => existsSync(join(three, 'build', n)))) cpSync(join(three, 'build', name), join(target, 'three', name))
  cpSync(join(three, 'examples/jsm/controls/OrbitControls.js'), join(target, 'three/addons/controls/OrbitControls.js'))
  cpSync(join(three, 'LICENSE'), join(target, 'three', 'LICENSE'))
  addModule(target)
  return target
}
