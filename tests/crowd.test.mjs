// The Crowd class without a renderer: building, planning, picking and clean-up are plain JavaScript.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PerspectiveCamera, Raycaster, Vector2 } from 'three'
import { Crowd } from '../src/crowd.js'
import { gridLayout } from '../src/layouts.js'
import { createLoop } from '../src/loop.js'

function lookFrom(x, y, z, tx = 0, ty = 0.5, tz = 0) {
  const camera = new PerspectiveCamera(45, 1.5, 0.1, 100)
  camera.position.set(x, y, z)
  camera.lookAt(tx, ty, tz)
  camera.updateMatrixWorld()
  return camera
}

test('a crowd needs placements', () => { for (const placements of [undefined, [], 'x']) assert.throws(() => new Crowd({ placements }), TypeError) })
test('500 characters are 4 meshes, inside the budget', () => {
  const crowd = new Crowd({ placements: gridLayout({ count: 500 }), quality: 'high' })
  crowd.update(0, lookFrom(0, 12, 26))
  const s = crowd.stats()
  assert.equal(crowd.children.length, 4)
  assert.ok(s.drawCalls <= 4)
  assert.ok(s.visible > 300 && s.triangles <= s.budget, JSON.stringify(s))
  assert.equal(s.perLevel.reduce((a, b) => a + b), s.visible)
})
test('looking away draws nobody', () => {
  const crowd = new Crowd({ placements: gridLayout({ count: 50 }) })
  crowd.update(0, lookFrom(0, 2, 20))
  assert.ok(crowd.stats().visible > 0)
  crowd.update(0, lookFrom(0, 2, 20, 0, 2, 40))
  assert.equal(crowd.stats().visible, 0)
  assert.equal(crowd.stats().drawCalls, 0)
})
test('ids in the meshes match the levels', () => {
  const crowd = new Crowd({ placements: gridLayout({ count: 60 }), quality: 'low' })
  crowd.update(0, lookFrom(0, 3, 8))
  const ids = crowd.meshes.flatMap((m) => [...m.geometry.attributes.aId.array.subarray(0, m.geometry.instanceCount)])
  assert.equal(new Set(ids).size, ids.length)
  crowd.meshes.forEach((m, level) => { for (const i of m.geometry.attributes.aId.array.subarray(0, m.geometry.instanceCount)) assert.equal(crowd.levels[i], level) })
})
test('pick works when the crowd itself is moved, turned and scaled', () => {
  const crowd = new Crowd({ placements: gridLayout({ count: 9, spacingX: 2, spacingZ: 2 }) })
  crowd.position.set(5, 1, -3)
  crowd.rotation.y = 0.7
  crowd.scale.setScalar(2)
  crowd.updateMatrixWorld(true)
  const camera = lookFrom(5, 14, 14, 5, 1, -3), ray = new Raycaster()
  crowd.update(0, camera)
  for (let i = 0; i < 9; i++) {
    const p = crowd.getTransform(i), head = crowd.position.clone().set(p.x, 0.85, p.z).applyMatrix4(crowd.matrixWorld), ndc = head.clone().project(camera)
    ray.setFromCamera(new Vector2(ndc.x, ndc.y), camera)
    const hit = crowd.pick(ray)
    assert.equal(hit.index, i)
    assert.ok(Math.abs(hit.distance - head.distanceTo(camera.position)) < 1)
  }
})
test('a delay function sends a wave through the crowd', () => {
  const crowd = new Crowd({ placements: gridLayout({ count: 3 }) })
  crowd.setAction('all', 'cheer', { duration: 1, delay: (i) => i })
  assert.deepEqual([0, 1, 2].map((i) => crowd.state.weightsAt(i, 1)[2]), [1, 0, 0])
})
test('reduced motion makes changes at once', () => {
  const crowd = new Crowd({ placements: gridLayout({ count: 2 }) }).setReducedMotion(true)
  crowd.setAction('all', 'cheer', { duration: 5, delay: 5 })
  assert.equal(crowd.state.weightsAt(1, 0)[2], 1)
  assert.equal(crowd.uniforms.uMotion.value, 0)
})
test('changing quality swaps the material and the budget', () => {
  const crowd = new Crowd({ placements: gridLayout({ count: 4 }), quality: 'high' }), before = crowd.meshes[0].material
  crowd.setQuality('low')
  assert.notEqual(crowd.meshes[0].material, before)
  assert.equal(crowd.stats().budget, 60000)
  assert.throws(() => crowd.setQuality('best'), RangeError)
})
test('dispose tells three.js to free everything, once', () => {
  const crowd = new Crowd({ placements: gridLayout({ count: 4 }) }).setQuality('low'), freed = new Map()
  const things = new Set([...crowd.children.flatMap((m) => [m.geometry, m.material]), ...Object.values(crowd.materials), crowd.depthMaterial, crowd.stateTexture, crowd.positionTexture])
  for (const thing of things) thing.addEventListener('dispose', () => freed.set(thing, (freed.get(thing) ?? 0) + 1))
  crowd.dispose()
  crowd.dispose()
  assert.equal(freed.size, things.size)
  assert.ok([...freed.values()].every((n) => n === 1))
  assert.equal(crowd.children.length, 0)
  crowd.update(1, lookFrom(0, 1, 5))
})

function fakeWindow({ reduced = false } = {}) {
  const queue = new Map(), listeners = { visibilitychange: new Set(), change: new Set() }
  let id = 0, watcher = null
  const motion = { matches: reduced, addEventListener: (n, f) => listeners.change.add(f), removeEventListener: (n, f) => listeners.change.delete(f) }
  const document = { hidden: false, addEventListener: (n, f) => listeners[n].add(f), removeEventListener: (n, f) => listeners[n].delete(f) }
  return {
    document, motion, listeners, queue, matchMedia: () => motion,
    requestAnimationFrame: (f) => { queue.set(++id, f); return id }, cancelAnimationFrame: (n) => queue.delete(n),
    IntersectionObserver: class { constructor(f) { watcher = f } observe() {} disconnect() { watcher = null } },
    onScreen: (isIntersecting) => watcher([{ isIntersecting }]), watching: () => watcher !== null,
    step(now) { const jobs = [...queue.values()]; queue.clear(); jobs.forEach((f) => f(now)); return jobs.length },
    hide(hidden) { document.hidden = hidden; listeners.visibilitychange.forEach((f) => f()) },
  }
}
test('loop: time spent hidden or off screen does not count', () => {
  const view = fakeWindow(), seen = [], loop = createLoop({ element: {}, view, frame: (t, d) => seen.push([t, d]) })
  view.step(1000); view.step(1016)
  view.hide(true)
  assert.equal(view.step(5000), 0)
  view.hide(false)
  view.step(9000); view.step(9016)
  view.onScreen(false)
  assert.equal(loop.isRunning, false)
  view.onScreen(true)
  view.step(20000)
  assert.ok(Math.abs(loop.time - 0.032) < 1e-9, String(loop.time))
  assert.equal(seen.length, 5)
})
test('loop: reduced motion draws once per request', () => {
  const view = fakeWindow({ reduced: true }), told = []
  let frames = 0
  const loop = createLoop({ element: {}, view, frame: () => { frames++ }, onReducedMotion: (r) => told.push(r) })
  view.step(1); view.step(2); view.step(3)
  assert.equal(frames, 1)
  loop.invalidate(); loop.invalidate()
  view.step(4)
  assert.deepEqual([frames, loop.time, told], [2, 0, [true]])
})
test('loop: slow frames lower quality, and dispose removes every listener', () => {
  const view = fakeWindow(), changes = [], loop = createLoop({ element: {}, view, tier: 'medium', frame() {}, onQuality: (c) => changes.push(c) })
  for (let i = 0; i < 200; i++) view.step(i * 80)
  assert.ok(changes.length >= 2 && changes[0].scale < 1)
  loop.dispose()
  assert.deepEqual([view.queue.size, view.watching(), view.listeners.change.size, view.listeners.visibilitychange.size], [0, false, 0, 0])
  assert.throws(() => createLoop({ element: {}, view }), TypeError)
})
