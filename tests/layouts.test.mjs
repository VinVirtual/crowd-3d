import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createPath, deskLayout, gridLayout, pathLayout, ringLayout, scatterLayout, smallestGap } from '../src/layouts.js'

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} is not close to ${b}`)

test('grid: right count, centred, exact spacing', () => {
  const g = gridLayout({ count: 12, columns: 4, spacingX: 2, spacingZ: 3 })
  assert.equal(g.length, 12)
  near(g.reduce((s, p) => s + p.x, 0), 0)
  near(g.reduce((s, p) => s + p.z, 0), 0)
  near(smallestGap(g), 2)
  assert.ok(g[0].z > g[11].z, 'the first row is in front')
})
test('grid: jitter is seeded and bounded', () => {
  const plain = gridLayout({ count: 30 }), a = gridLayout({ count: 30, jitter: 0.2, seed: 4 }), b = gridLayout({ count: 30, jitter: 0.2, seed: 4 })
  assert.deepEqual(a, b)
  a.forEach((p, i) => assert.ok(Math.abs(p.x - plain[i].x) <= 0.1 && Math.abs(p.z - plain[i].z) <= 0.1))
})
test('layouts accept zero and refuse bad counts', () => {
  assert.deepEqual(gridLayout({ count: 0 }), [])
  assert.deepEqual(deskLayout({ count: 0 }), [])
  assert.deepEqual(ringLayout({ count: 0 }), [])
  for (const count of [-1, 1.5, NaN, '9']) for (const f of [gridLayout, deskLayout, ringLayout, scatterLayout]) assert.throws(() => f({ count }), RangeError)
})
test('desks: blocks and aisles', () => {
  const d = deskLayout({ count: 48, blocksAcross: 2, desksPerBlock: 3, rowsPerBlock: 4, spacingX: 1, spacingZ: 2, aisleX: 0.5, aisleZ: 0.7 })
  near(d[1].x - d[0].x, 1)
  near(d[3].x - d[2].x, 1.5)
  near(d[6].z - d[0].z, -2)
  near(d[24].z - d[18].z, -2.7)
  assert.equal(new Set(d.map((p) => p.block)).size, 4)
  near(d[0].x, -d[5].x)
})
test('desks: a curved room keeps its spacing and faces one point', () => {
  const d = deskLayout({ count: 60, blocksAcross: 1, desksPerBlock: 12, rowsPerBlock: 5, spacingX: 1, spacingZ: 1.2, curve: 12, aisleZ: 0 })
  assert.ok(smallestGap(d) > 0.97)
  for (const p of d) {
    const toPoint = Math.atan2(0 - p.x, 12 - p.z)
    near(Math.sin(p.rotation), Math.sin(toPoint), 1e-9)
  }
})
test('desks: rise lifts rows, and an impossible curve is refused', () => {
  const d = deskLayout({ count: 24, rise: 0.3 })
  near(d[12].y, 0.3)
  assert.throws(() => deskLayout({ count: 100, blocksAcross: 5, desksPerBlock: 10, curve: 3 }), /too tight/)
})
test('ring: neighbours keep the spacing and everyone faces the middle', () => {
  const r = ringLayout({ count: 90, radius: 3, spacing: 0.8, ringGap: 1 })
  assert.equal(r.length, 90)
  assert.ok(smallestGap(r) >= 0.8 - 1e-9)
  for (const p of r) near(Math.cos(p.rotation - Math.atan2(-p.x, -p.z)), 1)
  assert.throws(() => ringLayout({ count: 3, facing: 'up' }), /facing/)
})
test('ring: a radius smaller than the spacing still works', () => assert.ok(smallestGap(ringLayout({ count: 12, radius: 0.3, spacing: 0.9 })) > 0.5))
test('scatter: never closer than the spacing, inside the area, seeded', () => {
  const options = { count: 200, width: 20, depth: 12, spacing: 0.7, seed: 9 }, s = scatterLayout(options)
  assert.equal(s.length, 200)
  assert.ok(smallestGap(s) >= 0.7)
  assert.ok(s.every((p) => Math.abs(p.x) <= 10 && Math.abs(p.z) <= 6))
  assert.deepEqual(s, scatterLayout(options))
})
test('scatter: a full area ends early instead of hanging', () => {
  const s = scatterLayout({ count: 500, width: 3, depth: 3, spacing: 1 })
  assert.ok(s.length > 4 && s.length < 20)
  assert.ok(smallestGap(s) >= 1)
})
test('scatter: circle, avoided areas and facing', () => {
  const s = scatterLayout({ count: 80, width: 14, depth: 14, shape: 'circle', spacing: 0.6, avoid: [{ x: 0, z: 0, radius: 2 }], facing: { x: 0, z: 0 } })
  for (const p of s) {
    const r = Math.hypot(p.x, p.z)
    assert.ok(r >= 2 && r <= 7)
    near(Math.sin(p.rotation), -p.x / r)
  }
})
test('path: length, ends, wrapping and heading', () => {
  const square = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }], open = createPath(square), closed = createPath(square, { closed: true })
  near(open.length, 12)
  near(closed.length, 16)
  near(open.at(99).x, 0)
  near(closed.at(18).x, 2)
  near(closed.at(-2).z, 2)
  near(open.at(2).rotation, Math.PI / 2)
})
test('path: bad points are refused', () => {
  assert.throws(() => createPath([{ x: 0, z: 0 }]), /at least 2/)
  assert.throws(() => createPath([{ x: 0, z: 0 }, { x: 0, z: 0 }]), /same place/)
  assert.throws(() => createPath([{ x: 0, z: 0 }, { x: '1', z: 0 }]), TypeError)
})
test('path layout: even spacing in lanes', () => {
  const p = pathLayout({ count: 20, lanes: 2, laneGap: 0.8, points: [{ x: 0, z: 0 }, { x: 0, z: 18 }] })
  near(p[2].z - p[0].z, 2)
  near(Math.abs(p[1].x - p[0].x), 0.8)
  near(smallestGap(p), 0.8)
})
test('smallestGap of one or none is Infinity', () => { assert.equal(smallestGap([]), Infinity); assert.equal(smallestGap([{ x: 1, z: 1 }]), Infinity) })
