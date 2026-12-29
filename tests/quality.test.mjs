import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CULLED, TIERS, TIER_ORDER, assignLevels, chooseTier, createGovernor, crowdSizeFor, getTier, readDevice } from '../src/quality.js'

const base = { lodDistance: [5, 15], triangles: [4000, 1500, 400] }

test('tiers grow in every way that costs', () => {
  for (let i = 1; i < TIER_ORDER.length; i++) {
    const a = TIERS[TIER_ORDER[i - 1]], b = TIERS[TIER_ORDER[i]]
    assert.ok(b.triangles > a.triangles && b.characters > a.characters && b.pixelRatio >= a.pixelRatio && b.shadowMap > a.shadowMap)
  }
})
test('unknown tiers are refused, including names every object has', () => {
  assert.throws(() => getTier('ultra'), /low, medium, high/)
  assert.throws(() => getTier('constructor'), RangeError)
  assert.throws(() => getTier(undefined), RangeError)
  assert.equal(getTier({ triangles: 5 }).triangles, 5)
})
test('device guesses', () => {
  assert.equal(chooseTier({ memory: 16, cores: 12 }), 'high')
  assert.equal(chooseTier({ memory: 8, cores: 8, touch: true, shortSide: 390 }), 'medium')
  assert.equal(chooseTier({ cores: 6, touch: true, shortSide: 390 }), 'medium', 'phones that hide their memory are not punished')
  assert.equal(chooseTier({ memory: 3, cores: 8, touch: true, shortSide: 360 }), 'low')
  assert.equal(chooseTier({ memory: 4, cores: 4 }), 'medium')
  assert.equal(chooseTier({ memory: 32, cores: 32, saveData: true }), 'low')
  assert.equal(chooseTier({ memory: 32, cores: 32, renderer: 'ANGLE (Google, Vulkan 1.3 SwiftShader)' }), 'low')
  assert.equal(chooseTier({}), 'high')
})
test('readDevice copes with missing properties', () => {
  assert.deepEqual(readDevice(null), {})
  const d = readDevice({ navigator: {}, innerWidth: 400, innerHeight: 800 })
  assert.equal(d.shortSide, 400)
  assert.equal(d.touch, false)
})
test('crowdSizeFor caps at the tier', () => {
  assert.equal(crowdSizeFor(1000, 'low'), TIERS.low.characters)
  assert.equal(crowdSizeFor(50.9, 'low'), 50)
  assert.throws(() => crowdSizeFor(-1, 'low'), RangeError)
})
test('levels follow distance and culled characters cost nothing', () => {
  const r = assignLevels({ ...base, distances: [1, 10, 30, 2], visible: [1, 1, 1, 0] })
  assert.deepEqual([...r.levels], [0, 1, 2, CULLED])
  assert.equal(r.triangles, 5900)
})
test('the budget holds, and the furthest lose detail first', () => {
  const distances = [1, 2, 3, 4], r = assignLevels({ ...base, distances, budget: 11000 })
  assert.deepEqual([...r.levels], [0, 0, 1, 1])
  assert.ok(r.triangles <= 11000 && !r.overBudget)
})
test('a budget nobody can meet is reported, not hidden', () => {
  const r = assignLevels({ ...base, distances: [1, 2, 3], budget: 1000 })
  assert.deepEqual([...r.levels], [2, 2, 2])
  assert.equal(r.overBudget, true)
})
test('a character on a boundary does not flicker', () => {
  const at = (d, previous) => assignLevels({ ...base, distances: [d], previous }).levels
  let levels = at(4.9)
  for (const d of [5.1, 4.9, 5.2, 4.8]) { levels = at(d, levels); assert.equal(levels[0], 0) }
  levels = at(5.6, levels)
  assert.equal(levels[0], 1)
  for (const d of [4.9, 5.1, 4.7]) { levels = at(d, levels); assert.equal(levels[0], 1) }
  assert.equal(at(4.4, levels)[0], 0)
})
test('every tier can hold its own crowd at the lowest detail of the robot', () => {
  for (const t of Object.values(TIERS)) assert.ok(t.characters * 416 <= t.triangles * 1.2, t.name)
})
test('governor: leaves a fast page alone and ignores gaps', () => {
  const g = createGovernor({ tier: 'high', window: 10, warmup: 0 })
  for (let i = 0; i < 100; i++) assert.equal(g.push(i % 7 ? 16.7 : 5000), null)
  for (const bad of [NaN, -1, 0, Infinity]) assert.equal(g.push(bad), null)
})
test('governor: first fewer pixels, then a lower tier, then it stops', () => {
  const g = createGovernor({ tier: 'medium', window: 5, warmup: 0 }), changes = []
  for (let i = 0; i < 200; i++) { const c = g.push(90); if (c) changes.push(`${c.tier} ${c.scale}`) }
  assert.deepEqual(changes, ['medium 0.85', 'medium 0.7', 'low 1', 'low 0.85', 'low 0.7'])
})
test('governor: one slow frame changes nothing', () => {
  const g = createGovernor({ tier: 'high', window: 9, warmup: 0 })
  for (let i = 0; i < 9; i++) assert.equal(g.push(i === 4 ? 400 : 15), null)
})
