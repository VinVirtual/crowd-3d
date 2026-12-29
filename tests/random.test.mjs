import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRandom, hashSeed, randomRange, shuffled } from '../src/random.js'

test('the same seed gives the same numbers, another seed does not', () => {
  const take = (seed) => { const r = createRandom(seed); return [r(), r(), r(), r()] }
  assert.deepEqual(take('party'), take('party'))
  assert.notDeepEqual(take('party'), take('Party'))
  assert.notDeepEqual(take(1), take(2))
})
test('numbers stay in [0, 1) and are spread evenly', () => {
  const r = createRandom(7), bins = new Array(10).fill(0)
  for (let i = 0; i < 20000; i++) { const v = r(); assert.ok(v >= 0 && v < 1); bins[Math.floor(v * 10)]++ }
  for (const n of bins) assert.ok(Math.abs(n - 2000) < 200, `bin of ${n}`)
})
test('hashSeed gives an unsigned 32-bit whole number for anything', () => {
  for (const seed of ['', 'a', 0, -5, 1.5, null, undefined]) { const h = hashSeed(seed); assert.ok(Number.isInteger(h) && h >= 0 && h <= 0xffffffff) }
})
test('randomRange respects its ends', () => { assert.equal(randomRange(() => 0, 2, 5), 2); assert.equal(randomRange(() => 0.5, 2, 6), 4) })
test('shuffled keeps every item and leaves the input alone', () => {
  const list = Array.from({ length: 50 }, (_, i) => i), copy = [...list], out = shuffled(list, createRandom(3))
  assert.deepEqual(list, copy)
  assert.notDeepEqual(out, list)
  assert.deepEqual([...out].sort((a, b) => a - b), list)
})
