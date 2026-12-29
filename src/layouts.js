// Where characters stand. Pure maths: no three.js, no browser.
// Every layout returns an array of { x, y, z, rotation }, in metres and radians.
// rotation 0 faces +z; a positive rotation turns towards +x.
import { createRandom } from './random.js'

const TAU = Math.PI * 2
const place = (x, y, z, rotation, extra) => ({ x, y, z, rotation, ...extra })

function needCount(count, name) {
  if (!Number.isInteger(count) || count < 0) throw new RangeError(`${name}: count must be a whole number of 0 or more, got ${count}`)
}
function needPositive(value, name) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${name} must be a number above 0, got ${value}`)
}

/** Rectangular grid, centred on the origin, filled row by row from the front (+z). */
export function gridLayout({ count, columns, spacingX = 1, spacingZ = 1, rotation = 0, jitter = 0, seed = 1 }) {
  needCount(count, 'gridLayout')
  needPositive(spacingX, 'gridLayout: spacingX')
  needPositive(spacingZ, 'gridLayout: spacingZ')
  const cols = columns ?? Math.max(1, Math.ceil(Math.sqrt(count)))
  if (!Number.isInteger(cols) || cols < 1) throw new RangeError(`gridLayout: columns must be a whole number of 1 or more, got ${columns}`)
  const rows = Math.ceil(count / cols)
  const random = createRandom(seed)
  return Array.from({ length: count }, (_, i) => {
    const column = i % cols, row = Math.floor(i / cols)
    const x = (column - (cols - 1) / 2) * spacingX + (random() - 0.5) * jitter
    const z = ((rows - 1) / 2 - row) * spacingZ + (random() - 0.5) * jitter
    return place(x, 0, z, rotation, { row, column })
  })
}

/**
 * Rows of desks in blocks with aisles between them. The front row is at z = 0 and rows go back towards -z.
 * `block` counts across, then back. `curve` (metres) bends the rows into arcs of that radius around a point in front
 * of them, so everyone faces it. `rise` lifts each row above the one in front.
 */
export function deskLayout({ count, blocksAcross = 3, desksPerBlock = 4, rowsPerBlock = 4, spacingX = 0.95, spacingZ = 1.15, aisleX = 0.8, aisleZ = 0.8, curve = 0, rise = 0 }) {
  needCount(count, 'deskLayout')
  for (const [name, value] of Object.entries({ blocksAcross, desksPerBlock, rowsPerBlock })) {
    if (!Number.isInteger(value) || value < 1) throw new RangeError(`deskLayout: ${name} must be a whole number of 1 or more, got ${value}`)
  }
  needPositive(spacingX, 'deskLayout: spacingX')
  needPositive(spacingZ, 'deskLayout: spacingZ')
  const perRow = blocksAcross * desksPerBlock
  const width = (perRow - 1) * spacingX + (blocksAcross - 1) * aisleX
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / perRow), column = i % perRow
    const across = Math.floor(column / desksPerBlock), back = Math.floor(row / rowsPerBlock)
    const x = column * spacingX + across * aisleX - width / 2
    const depth = row * spacingZ + back * aisleZ
    const extra = { row, column, block: back * blocksAcross + across }
    if (!curve) return place(x, row * rise, 0 - depth, 0, extra)
    const radius = curve + depth, angle = x / radius
    if (Math.abs(angle) > Math.PI) throw new RangeError('deskLayout: curve is too tight for this many desks across; raise curve')
    return place(Math.sin(angle) * radius, row * rise, curve - Math.cos(angle) * radius, -angle, extra)
  })
}

/** One or more rings around the origin. Outer rings hold more, so neighbours stay about `spacing` apart. */
export function ringLayout({ count, radius = 3, spacing = 0.9, ringGap = 1, facing = 'in' }) {
  needCount(count, 'ringLayout')
  needPositive(radius, 'ringLayout: radius')
  needPositive(spacing, 'ringLayout: spacing')
  needPositive(ringGap, 'ringLayout: ringGap')
  if (!['in', 'out', 'around'].includes(facing)) throw new RangeError(`ringLayout: facing must be in, out or around, got ${facing}`)
  const turn = { in: Math.PI, out: 0, around: Math.PI / 2 }[facing]
  const out = []
  for (let ring = 0; out.length < count; ring++) {
    const r = radius + ring * ringGap
    // chord length, not arc length, is the real distance between neighbours
    const capacity = spacing >= 2 * r ? 1 : Math.max(1, Math.floor(Math.PI / Math.asin(spacing / (2 * r))))
    const here = Math.min(capacity, count - out.length)
    for (let i = 0; i < here; i++) {
      const angle = (i / here) * TAU
      out.push(place(Math.sin(angle) * r, 0, Math.cos(angle) * r, angle + turn, { ring }))
    }
  }
  return out
}

/**
 * Random positions that are never closer than `spacing`, inside a rectangle or a circle.
 * May return fewer than `count` when the area is full: check the length. `avoid` keeps circles { x, z, radius } empty.
 */
export function scatterLayout({ count, width = 10, depth = 10, shape = 'rect', spacing = 0.8, seed = 1, avoid = [], attempts = 40, facing }) {
  needCount(count, 'scatterLayout')
  needPositive(width, 'scatterLayout: width')
  needPositive(depth, 'scatterLayout: depth')
  needPositive(spacing, 'scatterLayout: spacing')
  if (!['rect', 'circle'].includes(shape)) throw new RangeError(`scatterLayout: shape must be rect or circle, got ${shape}`)
  const random = createRandom(seed), out = []
  const cells = new Map(), cell = spacing, key = (cx, cz) => `${cx},${cz}`
  const isFree = (x, z) => {
    if (avoid.some((a) => Math.hypot(x - a.x, z - a.z) < a.radius)) return false
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell)
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
      for (const p of cells.get(key(i, j)) ?? []) if (Math.hypot(p.x - x, p.z - z) < spacing) return false
    }
    return true
  }
  let misses = 0
  while (out.length < count && misses < attempts * Math.max(count, 25)) {
    const u = random() * 2 - 1, v = random() * 2 - 1
    const x = (u * width) / 2, z = (v * depth) / 2
    if ((shape === 'circle' && u * u + v * v > 1) || !isFree(x, z)) { misses++; continue }
    const rotation = facing ? Math.atan2(facing.x - x, facing.z - z) : random() * TAU
    const p = place(x, 0, z, rotation)
    const k = key(Math.floor(x / cell), Math.floor(z / cell))
    cells.set(k, [...(cells.get(k) ?? []), p])
    out.push(p)
  }
  return out
}

/** Measures a list of { x, z } (and optional y) points so positions along it can be looked up by distance. */
export function createPath(points, { closed = false } = {}) {
  if (!Array.isArray(points) || points.length < 2) throw new RangeError('createPath: needs at least 2 points')
  if (points.some((p) => !Number.isFinite(p?.x) || !Number.isFinite(p?.z))) throw new TypeError('createPath: every point needs a number for x and z')
  const pts = (closed ? [...points, points[0]] : points).map((p) => ({ x: p.x, y: p.y ?? 0, z: p.z }))
  const starts = [0]
  for (let i = 1; i < pts.length; i++) starts.push(starts[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z))
  const length = starts[starts.length - 1]
  if (!(length > 0)) throw new RangeError('createPath: all points are in the same place')
  const locate = (distance) => {
    const d = closed ? ((distance % length) + length) % length : Math.min(length, Math.max(0, distance))
    let lo = 0, hi = starts.length - 2
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= d) lo = mid; else hi = mid - 1 }
    const a = pts[lo], b = pts[lo + 1], t = (d - starts[lo]) / (starts[lo + 1] - starts[lo] || 1)
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t }
  }
  /** Position and heading at a distance. `soften` (metres) rounds the turn at corners. */
  const at = (distance, soften = 0.25) => {
    const p = locate(distance), a = locate(distance - soften), b = locate(distance + soften)
    return { ...p, rotation: Math.atan2(b.x - a.x, b.z - a.z) }
  }
  return { length, closed, at }
}

/** Characters spaced along a path. `lanes` puts several side by side. */
export function pathLayout({ count, points, closed = false, spacing, lanes = 1, laneGap = 0.6 }) {
  needCount(count, 'pathLayout')
  if (!Number.isInteger(lanes) || lanes < 1) throw new RangeError(`pathLayout: lanes must be a whole number of 1 or more, got ${lanes}`)
  const path = createPath(points, { closed })
  const ranks = Math.ceil(count / lanes)
  const step = spacing ?? path.length / Math.max(1, closed ? ranks : ranks - 1)
  needPositive(step, 'pathLayout: spacing')
  return Array.from({ length: count }, (_, i) => {
    const lane = i % lanes, distance = Math.floor(i / lanes) * step
    const p = path.at(distance), side = (lane - (lanes - 1) / 2) * laneGap
    return place(p.x + Math.cos(p.rotation) * side, p.y, p.z - Math.sin(p.rotation) * side, p.rotation, { distance, lane })
  })
}

/** The smallest distance between any two placements (Infinity for fewer than two). */
export function smallestGap(placements) {
  let best = Infinity
  const sorted = [...placements].sort((a, b) => a.x - b.x)
  for (let i = 0; i < sorted.length; i++) for (let j = i + 1; j < sorted.length && sorted[j].x - sorted[i].x < best; j++) {
    best = Math.min(best, Math.hypot(sorted[i].x - sorted[j].x, (sorted[i].y ?? 0) - (sorted[j].y ?? 0), sorted[i].z - sorted[j].z))
  }
  return best
}
