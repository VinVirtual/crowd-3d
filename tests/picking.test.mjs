import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pickNearest, pointerToNdc, rayCapsule, raySphere } from '../src/picking.js'

const near = (a, b, e = 1e-9) => assert.ok(a !== null && Math.abs(a - b) <= e, `${a} is not close to ${b}`)
const v = (x, y, z) => ({ x, y, z }), body = { x: 0, z: 0, y0: 0.2, y1: 1, radius: 0.2 }
const unit = (x, y, z) => { const l = Math.hypot(x, y, z); return v(x / l, y / l, z / l) }

test('pointer to screen coordinates', () => {
  const rect = { left: 100, top: 50, width: 200, height: 100 }
  assert.deepEqual(pointerToNdc(200, 100, rect), { x: 0, y: 0 })
  assert.deepEqual(pointerToNdc(100, 50, rect), { x: -1, y: 1 })
  assert.equal(pointerToNdc(1, 1, { left: 0, top: 0, width: 0, height: 0 }), null)
})
test('sphere: front, miss, behind, inside', () => {
  near(raySphere(v(0, 0, 5), v(0, 0, -1), v(0, 0, 0), 1), 4)
  assert.equal(raySphere(v(0, 2, 5), v(0, 0, -1), v(0, 0, 0), 1), null)
  assert.equal(raySphere(v(0, 0, 5), v(0, 0, 1), v(0, 0, 0), 1), null)
  assert.equal(raySphere(v(0, 0, 0), v(0, 0, 1), v(0, 0, 0), 1), 0)
})
test('capsule: side, caps, straight down, miss, behind', () => {
  near(rayCapsule(v(0, 0.5, 5), v(0, 0, -1), body), 4.8)
  near(rayCapsule(v(0, 5, 0), v(0, -1, 0), body), 3.8)
  near(rayCapsule(v(0, 1.1, 5), v(0, 0, -1), body), 5 - Math.sqrt(0.04 - 0.01))
  assert.equal(rayCapsule(v(0, 1.3, 5), v(0, 0, -1), body), null)
  assert.equal(rayCapsule(v(0.3, 0.5, 5), v(0, 0, -1), body), null)
  assert.equal(rayCapsule(v(0, 0.5, 5), v(0, 0, 1), body), null)
  assert.equal(rayCapsule(v(0, 0.5, 0), v(0, 0, 1), body), 0)
})
test('capsule agrees with stepping along the ray', () => {
  const inside = (p) => Math.hypot(p.x, p.y - Math.min(1, Math.max(0.2, p.y)), p.z) <= 0.2
  for (let k = 0; k < 60; k++) {
    const o = v(Math.sin(k) * 3, 1.6, Math.cos(k) * 3), d = unit(-o.x + Math.sin(k * 7) * 0.4, -1 + Math.cos(k * 3) * 0.6, -o.z)
    let stepped = null
    for (let t = 0; t < 8 && stepped === null; t += 0.001) if (inside(v(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t))) stepped = t
    const exact = rayCapsule(o, d, body)
    if (stepped === null) assert.ok(exact === null || exact > 0, 'grazing hits only')
    else near(exact, stepped, 0.002)
  }
})
test('the nearest of several wins, and skipped ones are ignored', () => {
  const row = [{ ...body, z: -4 }, { ...body, z: 0 }, null, { ...body, z: 2 }]
  assert.equal(pickNearest(v(0, 0.5, 6), v(0, 0, -1), row).index, 3)
  assert.equal(pickNearest(v(0, 0.5, 6), v(0, 0, -1), row.slice(0, 3)).index, 1)
  assert.equal(pickNearest(v(0, 0.5, 6), v(0, 0, 1), row), null)
})
test('slop helps far targets, but a direct hit beats a near miss in front of it', () => {
  const far = { ...body, x: 0.35, z: -20 }, ray = [v(0, 0.5, 0), v(0, 0, -1)]
  assert.equal(pickNearest(...ray, [far]), null)
  assert.deepEqual([pickNearest(...ray, [far], { slop: 0.012 }).index, pickNearest(...ray, [far], { slop: 0.012 }).exact], [0, false])
  const nearMiss = { ...body, x: 0.24, z: -5 }, direct = { ...body, z: -9 }
  assert.equal(pickNearest(...ray, [nearMiss, direct], { slop: 0.012 }).index, 1)
})
