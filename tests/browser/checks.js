// Checks that need a real browser: shaders, pixels, picking against the drawn picture, clean-up, the frame loop.
import * as THREE from 'three'
import { Crowd, PERSON_RIG, createDesks, createLoop, createWalkers, gridLayout } from 'crowd-3d'

const canvas = document.getElementById('view')
const renderer = new THREE.WebGLRenderer({ canvas, preserveDrawingBuffer: true, antialias: false })
renderer.setSize(320, 240, false)
renderer.shadowMap.enabled = true
const camera = new THREE.PerspectiveCamera(40, 320 / 240, 0.1, 100)
const results = []
const check = (name, isOk, detail = '') => results.push({ name, ok: Boolean(isOk), detail: String(detail) })

function stage(options = {}) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x000000)
  scene.fog = new THREE.Fog(0x000000, 30, 80)
  const sun = new THREE.DirectionalLight(0xffffff, 3)
  sun.position.set(3, 6, 5)
  sun.castShadow = true
  scene.add(sun, new THREE.HemisphereLight(0xffffff, 0x888888, 1))
  const crowd = new Crowd({ placements: gridLayout({ count: 9, spacingX: 1.4, spacingZ: 1.4 }), colors: [0xff3300, 0x00aa55, 0x3366ff], ...options })
  scene.add(crowd)
  camera.position.set(0, 3.2, 7)
  camera.lookAt(0, 0.4, 0)
  return { scene, crowd, sun, end() { crowd.dispose(); sun.dispose(); scene.clear() } }
}
function draw({ scene, crowd }, time) {
  crowd.update(time, camera)
  renderer.render(scene, camera)
  const gl = renderer.getContext(), pixels = new Uint8Array(320 * 240 * 4)
  gl.readPixels(0, 0, 320, 240, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
  return pixels
}
const lit = (p) => { let n = 0; for (let i = 0; i < p.length; i += 4) if (p[i] + p[i + 1] + p[i + 2] > 40) n++; return n }
const changed = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 12) n++; return n }

function looks() {
  for (const character of ['robot', 'person']) for (const quality of ['low', 'high']) {
    const s = stage({ character, quality })
    check(`${character} is drawn on the ${quality} tier`, lit(draw(s, 1)) > 2000, lit(draw(s, 1)))
    s.end()
  }
  const s = stage()
  check('idle characters move', changed(draw(s, 1), draw(s, 2)) > 30)
  const before = draw(s, 2)
  for (const action of ['walk', 'type', 'cheer', 'wave']) {
    s.crowd.setAction('all', action, { duration: 0 })
    check(`${action} looks different from idle`, changed(before, draw(s, 2)) > 200, changed(before, draw(s, 2)))
  }
  s.end()
}

function smoothness() {
  const s = stage()
  draw(s, 5)
  s.crowd.setAction('all', 'cheer', { duration: 1 })
  const middle = draw(s, 5.5)
  s.crowd.setAction('all', 'type', { duration: 1 })
  check('interrupting a change does not jump', changed(middle, draw(s, 5.5)) === 0, changed(middle, draw(s, 5.5)))
  check('and then the new change goes on', changed(middle, draw(s, 6.5)) > 200)
  const now = draw(s, 7)
  s.crowd.setSpeed('all', 2)
  check('changing speed does not jump', changed(now, draw(s, 7)) < 5, changed(now, draw(s, 7)))
  s.crowd.setAction('all', 'cheer', { duration: 0 }).setReducedMotion(true)
  check('reduced motion holds still', changed(draw(s, 8), draw(s, 9.37)) === 0)
  s.end()
}

function picking() {
  const s = stage(), ray = new THREE.Raycaster()
  const wrong = []
  for (const action of ['idle', 'type']) {
    s.crowd.setAction('all', action, { duration: 0 })
    draw(s, 1)
    for (let i = 0; i < 9; i++) {
      const plain = draw(s, 1)
      s.crowd.setHighlight(i, 1)
      const marked = draw(s, 1)
      s.crowd.setHighlight(i, 0)
      // the middle of the pixels that belong to this character, found from the picture itself
      let x = 0, y = 0, n = 0
      for (let k = 0; k < plain.length; k += 4) if (Math.abs(plain[k] - marked[k]) + Math.abs(plain[k + 1] - marked[k + 1]) + Math.abs(plain[k + 2] - marked[k + 2]) > 6) { x += (k / 4) % 320; y += Math.floor(k / 4 / 320); n++ }
      ray.setFromCamera(new THREE.Vector2((x / n / 320) * 2 - 1, (y / n / 240) * 2 - 1), camera)
      const got = s.crowd.pick(ray)?.index
      if (got !== i) wrong.push(`${action} ${i} gave ${got} (${n} pixels)`)
    }
  }
  check('tapping the drawn character picks it', wrong.length === 0, wrong.join(', '))
  s.crowd.position.set(20, 0, 0)
  draw(s, 1)
  ray.setFromCamera(new THREE.Vector2(0, 0), camera)
  check('nothing is picked after the crowd moves away', s.crowd.pick(ray) === null)
  s.end()
}

function budget() {
  const s = stage({ placements: gridLayout({ count: 300 }), quality: 'medium' })
  camera.position.set(0, 6, 16)
  camera.lookAt(0, 0, 0)
  draw(s, 1)
  const { calls } = renderer.info.render, stats = s.crowd.stats()
  check('300 characters take at most 7 draw calls with shadows', calls <= 7, calls)
  check('300 characters stay inside the medium budget', stats.triangles <= stats.budget && !stats.overBudget, `${stats.triangles} of ${stats.budget}`)
  s.end()
}

function walking() {
  const s = stage({ placements: gridLayout({ count: 4 }), character: 'person', action: 'walk' })
  const walkers = createWalkers(s.crowd, [0, 1, 2, 3], [{ x: -3, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 3 }], { closed: true })
  const before = s.crowd.getTransform(0)
  walkers.update(0.2)
  const after = s.crowd.getTransform(0), moved = Math.hypot(after.x - before.x, after.z - before.z)
  check('walkers move at the pace of their feet', Math.abs(moved - walkers.pace * 0.2) < 0.02 && walkers.pace < PERSON_RIG.stride * 3, moved)
  s.end()
}

function cleanUp() {
  const { memory } = renderer.info
  draw({ scene: new THREE.Scene(), crowd: { update() {} } }, 0)
  const before = { ...memory }
  for (let i = 0; i < 3; i++) {
    const s = stage(), desks = createDesks(gridLayout({ count: 9 }))
    s.scene.add(desks)
    draw(s, i)
    desks.dispose()
    s.end()
  }
  check('dispose gives back every geometry and texture', memory.geometries === before.geometries && memory.textures <= before.textures, `${JSON.stringify(before)} then ${JSON.stringify({ ...memory })}`)
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
/** Waits for something to become true, for up to 15 seconds, so a busy machine is slow but not wrong. */
async function until(test) { for (let i = 0; i < 300 && !test(); i++) await wait(50); return test() }
async function loop() {
  let frames = 0
  const run = createLoop({ element: canvas, frame: () => { frames++ } })
  check('the loop runs while visible', await until(() => frames > 2), frames)
  canvas.style.transform = 'translateY(-3000px)'
  await until(() => !run.isRunning)
  const paused = frames
  await wait(300)
  check('the loop stops when the canvas is off screen', frames === paused && !run.isRunning, frames - paused)
  canvas.style.transform = ''
  check('and starts again', await until(() => frames > paused))
  run.dispose()
  const end = frames
  await wait(150)
  check('dispose ends the loop', frames === end)
}

try { looks(); smoothness(); picking(); budget(); walking(); cleanUp(); await loop() } catch (error) { check('no exception', false, error.stack) }
window.results = results
