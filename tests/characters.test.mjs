import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CHARACTERS, PartBuilder, ball, getCharacter, lathe, limb, roundedBox } from '../src/characters.js'
import { createDesks } from '../src/desks.js'
import { WALK_DROP, crowdDefines } from '../src/shader.js'

const facesOutward = ([points, faces]) => {
  for (let i = 0; i < faces.length; i += 3) {
    const [a, b, c] = faces.slice(i, i + 3).map((k) => points[k]), u = b.p.map((x, k) => x - a.p[k]), v = c.p.map((x, k) => x - a.p[k])
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const mean = [0, 1, 2].map((k) => a.n[k] + b.n[k] + c.n[k])
    assert.ok(n[0] * mean[0] + n[1] * mean[1] + n[2] * mean[2] > -1e-12, `face ${i / 3} points inwards`)
  }
}

test('shapes have outward faces and unit normals', () => {
  for (const shape of [roundedBox(1, 2, 3, 0.3, 3), roundedBox(1, 1, 1, 0.2, 0), ball(1, 9, 6), limb(1, 0.2, 0.1, 8, 3), lathe([[0, 1], [1, 1], [1, 1], [1, 0]], 7)]) {
    facesOutward(shape)
    for (const { n } of shape[0]) assert.ok(Math.abs(Math.hypot(...n) - 1) < 1e-9)
  }
})
test('a rounded box is exactly the size asked for', () => {
  for (const k of [0, 1, 3]) {
    const [points] = roundedBox(1, 0.6, 0.4, 0.15, k)
    for (const [axis, size] of [1, 0.6, 0.4].entries()) assert.ok(Math.abs(Math.max(...points.map((q) => q.p[axis])) - size / 2) < 1e-9)
  }
  assert.equal(roundedBox(1, 1, 1, 0.2, 0)[1].length / 3, 12)
})
for (const [name, { rig, build }] of Object.entries(CHARACTERS)) {
  test(`${name}: three levels, each much lighter, all twelve parts in each`, () => {
    const levels = [0, 1, 2].map(build), triangles = levels.map((g) => g.index.count / 3)
    assert.ok(triangles[0] > triangles[1] * 1.8 && triangles[1] > triangles[2] * 1.8, triangles.join(' '))
    assert.ok(triangles[2] <= 420)
    for (const g of levels) {
      assert.equal(new Set(g.attributes.aPart.array).size, 12)
      assert.ok(g.attributes.position.array.every(Number.isFinite) && g.attributes.normal.array.every(Number.isFinite))
      assert.ok(Math.max(...g.index.array) < g.attributes.position.count)
    }
  })
  test(`${name}: legs reach the floor and hands reach the keys`, () => {
    assert.ok(rig.thigh + rig.shin + rig.ankle >= rig.hipY && rig.hipY > rig.seatY)
    const reach = rig.upperArm + rig.foreArm, shoulder = [rig.shoulderW, rig.seatY + rig.shoulderY * Math.cos(0.2), rig.seatZ + rig.shoulderY * Math.sin(0.2)]
    assert.ok(Math.hypot(...rig.keys.map((k, i) => k - shoulder[i])) < reach * 0.97)
    const step = Math.hypot(rig.stride / 2, rig.hipY * (1 - WALK_DROP) - 0.006 - rig.ankle) // hips are low when the feet are apart
    assert.ok(step < rig.thigh + rig.shin, `a stride needs ${step}`)
  })
}
test('unknown characters and parts are refused; custom ones are checked', () => {
  assert.throws(() => getCharacter('dragon'), /robot, person/)
  assert.throws(() => getCharacter('toString'), RangeError)
  assert.throws(() => getCharacter({ rig: {} }), TypeError)
  assert.throws(() => new PartBuilder().add(12, [], []), RangeError)
})
test('numbers in the shader are always written as floats', () => {
  for (const { rig } of Object.values(CHARACTERS)) for (const line of crowdDefines(rig).trim().split('\n')) {
    for (const n of line.replace(/^#define \w+ (vec3)?/, '').match(/-?[\d.e+-]+/g)) assert.match(n, /\./, line)
  }
})
test('desks: one instance per seat, a lighter version for phones', () => {
  const seats = [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 2, z: 0 }], full = createDesks(seats), light = createDesks(seats, { detail: 0, material: 'lambert' })
  assert.deepEqual(full.children.map((m) => m.count), [3, 3])
  assert.ok(light.trianglesPerDesk < full.trianglesPerDesk / 2)
  assert.throws(() => createDesks([]), TypeError)
  full.dispose()
  assert.equal(full.children.length, 0)
})
