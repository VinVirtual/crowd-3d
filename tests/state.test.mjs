import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ROBOT_RIG } from '../src/characters.js'
import { CrowdState, blendAt, walkingSpeed } from '../src/state.js'
import { createWalkers } from '../src/walkers.js'

const near = (a, b, e = 1e-5) => assert.ok(Math.abs(a - b) <= e, `${a} is not close to ${b}`)
const same = (a, b, e) => a.forEach((v, i) => near(v, b[i], e))

test('counts are checked', () => {
  for (const n of [0, -1, 2.5, 5000, 'x']) assert.throws(() => new CrowdState(n), RangeError)
})
test('the same seed gives the same crowd', () => {
  assert.deepEqual(new CrowdState(20, { seed: 'a' }).data, new CrowdState(20, { seed: 'a' }).data)
  assert.notDeepEqual(new CrowdState(20, { seed: 'a' }).data, new CrowdState(20, { seed: 'b' }).data)
})
test('blend curve: ends, middle, zero length', () => {
  assert.deepEqual([blendAt(0, 1, 2), blendAt(2, 1, 2), blendAt(9, 1, 2)], [0, 0.5, 1])
  assert.deepEqual([blendAt(0.9, 1, 0), blendAt(1, 1, 0)], [0, 1])
})
test('an action fades in after its delay', () => {
  const s = new CrowdState(1)
  s.setAction(0, 'cheer', { now: 10, duration: 1, delay: 2 })
  same(s.weightsAt(0, 11.9), [0, 0, 0, 0])
  same(s.weightsAt(0, 12.5), [0, 0, 0.5, 0])
  same(s.weightsAt(0, 13), [0, 0, 1, 0])
  assert.equal(s.getAction(0), 'cheer')
})
test('interrupting a change carries on from the picture on screen', () => {
  const s = new CrowdState(1)
  s.setAction(0, 'type', { duration: 0 })
  s.setAction(0, 'cheer', { now: 1, duration: 1 })
  const before = s.weightsAt(0, 1.4)
  s.setAction(0, 'wave', { now: 1.4, duration: 1 })
  same(s.weightsAt(0, 1.4), before)
  for (let t = 1.4; t < 2.5; t += 0.1) assert.ok(s.weightsAt(0, t).reduce((a, b) => a + b) <= 1.00001)
  same(s.weightsAt(0, 2.4), [0, 0, 0, 1])
})
test('unknown actions and characters are refused', () => {
  const s = new CrowdState(3)
  assert.throws(() => s.setAction(0, 'dance'), /idle, walk, type, cheer, wave/)
  for (const who of [3, -1, 1.5, [0, 9], 'everyone']) assert.throws(() => s.resolve(who), RangeError)
})
test('who: all, one, list, typed array, test', () => {
  const s = new CrowdState(5)
  assert.deepEqual(s.resolve('all'), [0, 1, 2, 3, 4])
  assert.deepEqual(s.resolve(2), [2])
  assert.deepEqual(s.resolve([4, 1]), [4, 1])
  assert.deepEqual(s.resolve(new Uint8Array([3])), [3])
  assert.deepEqual(s.resolve((i) => i % 2 === 1), [1, 3])
})
test('changing speed or phase keeps the cycle continuous', () => {
  const s = new CrowdState(1), before = s.cycleAt(0, 50)
  s.setSpeed(0, 2.5, 50)
  near(s.cycleAt(0, 50), before, 1e-4)
  near(s.cycleAt(0, 51) - s.cycleAt(0, 50), 2.5, 1e-4)
  s.setPhase(0, 3, 80)
  near(s.cycleAt(0, 80), 3, 1e-4)
  assert.throws(() => s.setSpeed(0, -1), RangeError)
})
test('look-at: starts at the point, moves between points, lets go smoothly', () => {
  const s = new CrowdState(1)
  s.setLookAt(0, { x: 1, y: 2, z: 3 }, { now: 0, duration: 1 })
  same(s.lookAtNow(0, 0), [1, 2, 3, 0])
  same(s.lookAtNow(0, 1), [1, 2, 3, 1])
  s.setLookAt(0, { x: 5, y: 2, z: 3 }, { now: 1, duration: 1 })
  same(s.lookAtNow(0, 1.5), [3, 2, 3, 1])
  s.setLookAt(0, null, { now: 1.5, duration: 1 })
  same(s.lookAtNow(0, 1.5), [3, 2, 3, 1])
  same(s.lookAtNow(0, 2.5), [3, 2, 3, 0])
})
test('neighbours are not touched', () => {
  const s = new CrowdState(3), before = s.data.slice()
  s.setAction(1, 'wave', { now: 4 }); s.setColor(1, 0, 0, 0); s.setHighlight(1, 1); s.setLookAt(1, { x: 0, y: 0, z: 0 }); s.setSpeed(1, 3, 1)
  assert.deepEqual(s.data.subarray(0, 28), before.subarray(0, 28))
  assert.deepEqual(s.data.subarray(56), before.subarray(56))
})
test('setTransform changes only what it is given', () => {
  const s = new CrowdState(1)
  s.setTransform(0, { x: 1, y: 2, z: 3, rotation: 0.5, scale: 2 })
  s.setTransform(0, { x: 9 })
  assert.deepEqual(s.getTransform(0), { x: 9, y: 2, z: 3, rotation: 0.5, scale: 2 })
})
test('the picking capsule is lower and further back for someone seated', () => {
  const s = new CrowdState(1)
  s.setTransform(0, { x: 0, y: 0, z: 0, rotation: Math.PI / 2 })
  const up = s.capsule(0, ROBOT_RIG, 0)
  s.setAction(0, 'type', { duration: 0 })
  const down = s.capsule(0, ROBOT_RIG, 0)
  assert.ok(down.y1 < up.y1)
  near(down.x, ROBOT_RIG.seatZ)
  near(down.z, 0)
})
test('walkers cover the ground their feet push, at one shared pace', () => {
  const s = new CrowdState(3)
  const crowd = { state: s, reducedMotion: false, getTransform: (i) => s.getTransform(i), setTransform: (i, t) => s.setTransform(i, t), setSpeed: (i, v) => s.setSpeed(i, v, 0), walkingSpeed: (i) => walkingSpeed(0.34, s.getSpeed(i), s.getTransform(i).scale) }
  s.setTransform(0, { scale: 1 })
  const w = createWalkers(crowd, [0, 1, 2], [{ x: 0, z: 0 }, { x: 0, z: 30 }], { closed: false, spacing: 1 })
  for (let i = 0; i < 3; i++) near(crowd.walkingSpeed(i), w.pace)
  const z = s.getTransform(1).z
  w.update(0.1)
  near(s.getTransform(1).z - z, w.pace * 0.1)
  crowd.reducedMotion = true
  w.update(0.1)
  near(s.getTransform(1).z - z, w.pace * 0.1)
  assert.throws(() => createWalkers(crowd, [], [{ x: 0, z: 0 }, { x: 1, z: 0 }]), /at least one/)
})
