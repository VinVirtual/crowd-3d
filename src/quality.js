// Quality tiers, the budget each one promises, and the maths that keeps a crowd inside it. Pure: no three.js.

/** Level given to a character that is outside the view and is not drawn. */
export const CULLED = 255

/**
 * triangles:   most character triangles in the main pass (a shadow pass draws them again)
 * characters:  the crowd size this tier is meant for
 * lodDistance: metres at which near turns to middle, and middle to far
 */
export const TIERS = Object.freeze({
  low: Object.freeze({ name: 'low', characters: 160, triangles: 60_000, lodDistance: [2.5, 7], pixelRatio: 1.5, shadowMap: 0, material: 'lambert', deskDetail: 0, frameMs: 33.4 }),
  medium: Object.freeze({ name: 'medium', characters: 320, triangles: 160_000, lodDistance: [4.5, 13], pixelRatio: 1.75, shadowMap: 1024, material: 'standard', deskDetail: 0, frameMs: 20 }),
  high: Object.freeze({ name: 'high', characters: 800, triangles: 450_000, lodDistance: [7, 20], pixelRatio: 2, shadowMap: 2048, material: 'standard', deskDetail: 1, frameMs: 16.7 }),
})
export const TIER_ORDER = Object.freeze(['low', 'medium', 'high'])

export function getTier(tier) {
  if (tier && typeof tier === 'object') return Object.freeze({ ...TIERS.medium, ...tier })
  if (!Object.hasOwn(TIERS, tier)) throw new RangeError(`Unknown quality tier "${tier}". Use ${TIER_ORDER.join(', ')}.`)
  return TIERS[tier]
}

/** Reads what the browser is willing to say about the device. Safe to call where a property is missing. */
export function readDevice(win = globalThis.window, gl = null) {
  if (!win) return {}
  const nav = win.navigator ?? {}
  const info = gl?.getExtension?.('WEBGL_debug_renderer_info')
  return {
    memory: nav.deviceMemory,
    cores: nav.hardwareConcurrency,
    touch: Boolean(win.matchMedia?.('(pointer: coarse)')?.matches),
    saveData: Boolean(nav.connection?.saveData),
    shortSide: Math.min(win.innerWidth ?? 0, win.innerHeight ?? 0) || undefined,
    maxTexture: gl?.getParameter?.(gl.MAX_TEXTURE_SIZE),
    renderer: info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '',
  }
}

/** Picks a starting tier. Unknown values count as neither good nor bad. The governor corrects a wrong guess. */
export function chooseTier(device = {}) {
  const { memory, cores, touch, saveData, shortSide, maxTexture, renderer = '' } = device
  if (/swiftshader|llvmpipe|software|basic render/i.test(renderer)) return 'low'
  if (saveData || memory <= 2 || cores <= 2 || maxTexture < 4096) return 'low'
  if (touch) return shortSide < 500 && (memory <= 4 || cores <= 4) ? 'low' : 'medium'
  if (memory <= 4 || cores <= 4) return 'medium'
  return 'high'
}

/** How many characters to create for a tier when you would like `wanted`. */
export function crowdSizeFor(wanted, tier) {
  if (!Number.isFinite(wanted) || wanted < 0) throw new RangeError(`crowdSizeFor: wanted must be 0 or more, got ${wanted}`)
  return Math.min(Math.floor(wanted), getTier(tier).characters)
}

/**
 * Gives each character a detail level (0 near, 1 middle, 2 far, or CULLED) and keeps the total inside `budget`
 * by lowering the furthest ones first. Pass the last result as `previous` so characters on a boundary do not flicker.
 */
export function assignLevels({ distances, visible, previous, lodDistance, triangles, budget = Infinity, hysteresis = 0.08, out }) {
  const n = distances.length, levels = out ?? new Uint8Array(n)
  let total = 0
  for (let i = 0; i < n; i++) {
    if (visible && !visible[i]) { levels[i] = CULLED; continue }
    const d = distances[i], before = previous ? previous[i] : CULLED
    let level = 0
    for (let k = 0; k < lodDistance.length; k++) {
      const wasBeyond = before !== CULLED && before > k, wasInside = before !== CULLED && before <= k
      const edge = lodDistance[k] * (wasBeyond ? 1 - hysteresis : wasInside ? 1 + hysteresis : 1)
      if (d > edge) level = k + 1
    }
    levels[i] = Math.min(level, triangles.length - 1)
    total += triangles[levels[i]]
  }
  if (total > budget) {
    const order = Array.from({ length: n }, (_, i) => i).filter((i) => levels[i] !== CULLED).sort((a, b) => distances[b] - distances[a])
    for (let level = 0; level < triangles.length - 1 && total > budget; level++) {
      for (const i of order) {
        if (total <= budget) break
        if (levels[i] !== level) continue
        total += triangles[level + 1] - triangles[level]
        levels[i] = level + 1
      }
    }
  }
  return { levels, triangles: total, overBudget: total > budget }
}

/**
 * Watches frame times and says when to spend less. It never steps back up, so quality cannot bounce.
 * push(ms) returns null, or { scale, tier } when something should change: first the pixel ratio, then the tier.
 */
export function createGovernor({ tier = 'medium', window: size = 45, warmup = 20, minScale = 0.7, tolerance = 1.35 } = {}) {
  let current = getTier(tier).name, scale = 1, samples = [], skip = warmup
  return {
    get tier() { return current },
    get scale() { return scale },
    push(ms) {
      // long gaps come from tab switches and loading, not from drawing
      if (!Number.isFinite(ms) || ms <= 0 || ms > 1000) return null
      if (skip > 0) { skip--; return null }
      samples.push(ms)
      if (samples.length < size) return null
      const median = [...samples].sort((a, b) => a - b)[Math.floor(size / 2)]
      samples = []
      const allowed = (TIERS[current]?.frameMs ?? 20) * tolerance
      if (median <= allowed) return null
      if (scale > minScale) scale = Math.max(minScale, Number((scale - 0.15).toFixed(2)))
      else {
        const lower = TIER_ORDER[TIER_ORDER.indexOf(current) - 1]
        if (!lower) return null
        current = lower
        scale = 1
      }
      skip = warmup
      return { tier: current, scale }
    },
  }
}
