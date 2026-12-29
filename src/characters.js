// Two characters built in code. Each part is modelled around its own joint, limbs hanging down -y, facing +z.
// Sizes are in metres for a character about 1.1 m tall; use `scale` for other heights.
import { BufferAttribute, BufferGeometry, Color } from 'three'
import { PART } from './shader.js'

/** Joint sizes. `keys`, `cheer` and `wave` are left-hand targets; the right hand mirrors them. */
export const ROBOT_RIG = Object.freeze({
  height: 1.12, pickHeight: 1.0, pickRadius: 0.2,
  hipY: 0.395, hipW: 0.078, shoulderY: 0.215, shoulderW: 0.155, neckY: 0.29,
  upperArm: 0.155, foreArm: 0.165, thigh: 0.17, shin: 0.17, ankle: 0.07, stride: 0.31,
  seatY: 0.29, seatZ: -0.12, seatFootZ: 0.06, keys: [0.085, 0.455, 0.215],
  cheer: [0.275, 0.29, 0.05], wave: [0.325, 0.23, 0.06], eyeY: 0.17, eyeX: 0.068,
})
export const PERSON_RIG = Object.freeze({
  height: 1.09, pickHeight: 1.08, pickRadius: 0.16,
  hipY: 0.505, hipW: 0.058, shoulderY: 0.285, shoulderW: 0.128, neckY: 0.325,
  upperArm: 0.175, foreArm: 0.185, thigh: 0.225, shin: 0.225, ankle: 0.06, stride: 0.36,
  seatY: 0.305, seatZ: -0.15, seatFootZ: 0.07, keys: [0.075, 0.455, 0.2],
  cheer: [0.21, 0.3, 0.05], wave: [0.33, 0.255, 0.06], eyeY: 0.1, eyeX: 0.03,
})

const INK = 0x1b2230, SHELL = 0xf4efe6, JOINT = 0x4a5263, GLOW = 0xaef4ff

/** Collects coloured shapes into one geometry. */
export class PartBuilder {
  constructor() { this.position = []; this.normal = []; this.color = []; this.surface = []; this.part = []; this.index = [] }

  /** `points` is [{ p: [x,y,z], n: [x,y,z] }], `faces` a flat index list. `shade(y)` darkens hidden areas. */
  add(part, points, faces, { color = 0xffffff, team = 0, glow = 0, eye = 0, rough = 0.6, at = [0, 0, 0], shade = () => 1 } = {}) {
    if (!Number.isInteger(part) || part < 0 || part > 11) throw new RangeError(`Unknown part ${part}`)
    const base = this.position.length / 3, c = new Color(color)
    for (const { p, n } of points) {
      const q = [p[0] + at[0], p[1] + at[1], p[2] + at[2]], k = shade(q[1])
      this.position.push(...q)
      this.normal.push(...n)
      this.color.push(c.r * k, c.g * k, c.b * k)
      this.surface.push(team, glow, eye, rough)
      this.part.push(part)
    }
    for (const i of faces) this.index.push(base + i)
    return this
  }

  build() {
    const g = new BufferGeometry(), set = (name, data, size) => g.setAttribute(name, new BufferAttribute(new Float32Array(data), size))
    set('position', this.position, 3)
    set('normal', this.normal, 3)
    set('aColor', this.color, 3)
    set('aSurface', this.surface, 4)
    set('aPart', this.part, 1)
    g.setIndex(this.index)
    return g
  }
}

const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l) }

/** Box with rounded edges. `k` is the number of steps round each edge; 0 gives a plain 12-triangle box. */
export function roundedBox(w, h, d, r, k = 2) {
  const n = 2 * k + 1, half = [w / 2, h / 2, d / 2], radius = k === 0 ? 0 : Math.min(r, ...half)
  const inner = half.map((x) => x - radius), points = [], faces = []
  // steps 0..k bend round the first edge, k+1..n round the second; the flat part lies between them
  const lane = (i) => k === 0 ? { side: i * 2 - 1, lean: 0 } : (i <= k ? { side: -1, lean: -Math.tan((Math.PI / 4) * (1 - i / k)) } : { side: 1, lean: Math.tan((Math.PI / 4) * ((i - k - 1) / k)) })
  for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3, base = points.length
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const a = lane(i), b = lane(j), dir = [0, 0, 0], p = [0, 0, 0]
      dir[axis] = sign; dir[u] = a.lean; dir[v] = b.lean
      const normal = unit(dir)
      p[axis] = sign * inner[axis]; p[u] = a.side * inner[u]; p[v] = b.side * inner[v]
      points.push({ p: p.map((x, q) => x + normal[q] * radius), n: normal })
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const o = base + j * (n + 1) + i, quad = [o, o + 1, o + n + 2, o, o + n + 2, o + n + 1]
      faces.push(...(sign > 0 ? quad : [quad[0], quad[2], quad[1], quad[3], quad[5], quad[4]]))
    }
  }
  return [points, faces]
}

/** Turns a profile of [radius, y] pairs (top to bottom) round the y axis. Repeat a pair for a hard edge there. */
export function lathe(profile, sides) {
  const points = [], faces = [], m = sides + 1
  profile.forEach(([radius, y], j) => {
    const a = profile[Math.max(0, j - 1)], b = profile[Math.min(profile.length - 1, j + 1)]
    const n = unit([a[1] - b[1], b[0] - a[0]])
    for (let i = 0; i <= sides; i++) {
      const t = (i / sides) * Math.PI * 2, s = Math.sin(t), c = Math.cos(t)
      points.push({ p: [s * radius, y, c * radius], n: [s * n[0], n[1], c * n[0]] })
    }
  })
  for (let j = 0; j < profile.length - 1; j++) for (let i = 0; i < sides; i++) {
    if (profile[j][0] === profile[j + 1][0] && profile[j][1] === profile[j + 1][1]) break
    const o = j * m + i
    // rings with no radius are poles: skip the triangle that would have no area
    if (profile[j][0] > 1e-6) faces.push(o, o + m, o + 1)
    if (profile[j + 1][0] > 1e-6) faces.push(o + 1, o + m, o + m + 1)
  }
  return [points, faces]
}

/** Capsule hanging from y = 0 to y = -length, with different end radii. */
export function limb(length, top, bottom, sides, caps) {
  const profile = []
  for (let i = 0; i <= caps; i++) { const a = (i / caps) * (Math.PI / 2); profile.push([Math.sin(a) * top, Math.cos(a) * top]) }
  for (let i = 0; i <= caps; i++) { const a = (i / caps) * (Math.PI / 2); profile.push([Math.cos(a) * bottom, -length - Math.sin(a) * bottom]) }
  return lathe(profile, sides)
}

export function ball(radius, sides, rings, squash = 1) {
  return lathe(Array.from({ length: rings + 1 }, (_, i) => { const a = (i / rings) * Math.PI; return [Math.sin(a) * radius, Math.cos(a) * radius * squash] }), sides)
}

/** Swaps axes so a shape turned round y points along x (`axis` 0) or z (`axis` 2). */
export function along([points, faces], axis) {
  const swap = axis === 0 ? ([x, y, z]) => [y, z, x] : ([x, y, z]) => [z, x, y]
  return [points.map(({ p, n }) => ({ p: swap(p), n: swap(n) })), faces]
}

/** Flat rounded eye, cut into upright strips so the shader can bend it into a smile. `blunt` keeps the ends that tall. */
function eye(w, h, strips, blunt = 0) {
  const points = [], faces = []
  for (let i = 0; i <= strips; i++) {
    const t = (i / strips) * 2 - 1, y = (h / 2) * Math.max(blunt, Math.sqrt(Math.max(0, 1 - Math.abs(t) ** 2.6))), x = (t * w) / 2
    points.push({ p: [x, y, 0], n: [0, 0, 1] }, { p: [x, -y, 0], n: [0, 0, 1] })
    if (i < strips) { const o = i * 2; faces.push(o, o + 1, o + 2, o + 2, o + 1, o + 3) }
  }
  return [points, faces]
}

const EAR = [[0, 0.024], [0.04, 0.024], [0.04, 0.024], [0.056, 0.01], [0.056, 0.01], [0.056, -0.03]]

/** Small rounded robot. `level` 0 near, 1 middle, 2 far. */
export function buildRobot(level = 0) {
  const b = new PartBuilder(), R = ROBOT_RIG
  const k = [3, 2, 1][level], small = [2, 1, 0][level], sides = [10, 6, 4][level], caps = [3, 2, 1][level], fine = level === 0
  const round = [12, 8, 5][level], rings = [7, 5, 3][level]
  const low = (from, to) => (y) => 0.72 + 0.28 * Math.min(1, Math.max(0, (y - from) / (to - from)))

  b.add(PART.torso, ...roundedBox(0.265, 0.255, 0.215, 0.095, k), { team: 1, at: [0, 0.135, 0], rough: 0.42, shade: low(0, 0.14) })
  b.add(PART.torso, ...roundedBox(0.17, 0.08, 0.15, 0.04, small && small - 1), { color: JOINT, at: [0, 0.01, 0], shade: () => 0.8 })
  if (level < 2) {
    b.add(PART.torso, ...roundedBox(0.15, 0.115, 0.05, 0.03, small), { color: SHELL, at: [0, 0.135, 0.095], rough: 0.4 })
    b.add(PART.torso, ...roundedBox(0.16, 0.15, 0.075, 0.032, small), { color: SHELL, at: [0, 0.14, -0.115], rough: 0.5 })
    b.add(PART.torso, ...lathe([[0.058, 0.31], [0.058, 0.24]], sides), { color: JOINT, shade: () => 0.6 })
  }
  if (fine) for (const [i, x] of [-0.036, 0, 0.036].entries()) b.add(PART.torso, ...ball(0.0115, 8, 5), { color: i === 0 ? GLOW : 0xffffff, team: i === 0 ? 0 : 1, glow: i === 0 ? 1.2 : 0.25, at: [x, 0.15, 0.118] })

  b.add(PART.head, ...roundedBox(0.375, 0.305, 0.3, 0.125, k), { color: SHELL, at: [0, 0.165, 0], rough: 0.36, shade: low(0.0, 0.1) })
  // far away the dark face plate is a flat shape of eight triangles
  const face = level === 2 ? eye(0.28, 0.18, 4, 0.72) : roundedBox(0.295, 0.195, 0.05, 0.085, small + 1)
  b.add(PART.head, ...face, { color: INK, at: [0, 0.165, level === 2 ? 0.153 : 0.131], rough: 0.14 })
  for (const s of [1, -1]) {
    b.add(PART.head, ...eye(level === 2 ? 0.055 : 0.05, level === 2 ? 0.08 : 0.076, [10, 4, 2][level], level === 2 ? 0.45 : 0), { color: GLOW, glow: 1.5, eye: 1, at: [s * R.eyeX, R.eyeY, 0.1575] })
    if (level < 2) b.add(PART.head, ...along(lathe(s > 0 ? EAR : EAR.map(([r, y]) => [r, -y]).reverse(), round), 0), { team: 1, at: [s * 0.19, 0.165, 0], rough: 0.45 })
  }
  if (level < 2) b.add(PART.head, ...lathe([[0.009, 0.4], [0.012, 0.3]], 5), { color: JOINT })
  b.add(PART.head, ...ball(level === 2 ? 0.036 : 0.03, round, rings), { team: 1, glow: 0.55, at: [0, 0.415, 0], rough: 0.4 })

  for (const s of [0, 1]) {
    if (level < 2) b.add(PART.armL + s, ...ball(0.052, round, rings), { team: 1, rough: 0.45 })
    b.add(PART.armL + s, ...limb(R.upperArm, 0.034, 0.034, sides, 1), { color: JOINT })
    b.add(PART.handL + s, ...limb(R.foreArm - 0.035, 0.042, 0.047, sides, caps), { color: SHELL, rough: 0.45 })
    if (level < 2) b.add(PART.handL + s, ...ball(0.05, round, rings, 1.08), { color: JOINT, at: [0, -R.foreArm - 0.012, 0] })
    if (fine) b.add(PART.handL + s, ...ball(0.02, 8, 6, 1.5), { color: JOINT, at: [0, -R.foreArm + 0.01, 0.046] })
    b.add(PART.legL + s, ...limb(R.thigh, 0.044, 0.042, sides, 1), { color: JOINT, shade: () => 0.85 })
    b.add(PART.shinL + s, ...limb(R.shin - 0.03, 0.05, 0.056, sides, caps), { color: SHELL, rough: 0.45, shade: low(-0.2, 0) })
    b.add(PART.footL + s, ...roundedBox(0.112, 0.075, 0.165, 0.036, small), { team: 1, at: [0, -0.0325, 0.022], rough: 0.5, shade: low(-0.07, 0) })
  }
  return b.build()
}

/** Plain person with no face: team-coloured top, dark trousers. */
export function buildPerson(level = 0) {
  const b = new PartBuilder(), P = PERSON_RIG
  const k = [3, 2, 1][level], small = [2, 1, 0][level], sides = [10, 6, 4][level], caps = [3, 2, 1][level]
  const round = [14, 9, 6][level], rings = [9, 6, 4][level]
  const SKIN = 0xe9cdb4, HAIR = 0x3a2f33, TROUSERS = 0x39435a
  const soft = (y) => 0.75 + 0.25 * Math.min(1, Math.max(0, y / 0.15))
  b.add(PART.torso, ...roundedBox(0.25, 0.33, 0.155, 0.075, k), { team: 1, at: [0, 0.165, 0], rough: 0.8, shade: soft })
  b.add(PART.torso, ...roundedBox(0.2, 0.11, 0.145, 0.055, small), { color: TROUSERS, at: [0, 0.0, 0], rough: 0.85 })
  if (level < 2) b.add(PART.torso, ...lathe([[0.034, 0.38], [0.04, 0.3]], sides), { color: SKIN, shade: () => 0.78 })
  b.add(PART.head, ...ball(0.105, round, rings, 1.16), { color: SKIN, at: [0, 0.125, 0.004], rough: 0.65, shade: (y) => 0.82 + 0.18 * Math.min(1, Math.max(0, y / 0.1)) })
  b.add(PART.head, ...ball(0.112, round, rings, 1.0), { color: HAIR, at: [0, 0.17, -0.02], rough: 0.8 })
  for (const s of [0, 1]) {
    b.add(PART.armL + s, ...limb(P.upperArm, 0.046, 0.038, sides, caps), { team: 1, rough: 0.8 })
    b.add(PART.handL + s, ...limb(P.foreArm - 0.03, 0.036, 0.029, sides, caps), { team: 1, rough: 0.8, shade: () => 0.94 })
    if (level < 2) b.add(PART.handL + s, ...ball(0.035, sides, rings, 1.25), { color: SKIN, at: [0, -P.foreArm - 0.012, 0], rough: 0.65 })
    b.add(PART.legL + s, ...limb(P.thigh, 0.062, 0.049, sides, caps), { color: TROUSERS, rough: 0.85 })
    b.add(PART.shinL + s, ...limb(P.shin - 0.01, 0.048, 0.038, sides, caps), { color: TROUSERS, rough: 0.85, shade: () => 0.92 })
    b.add(PART.footL + s, ...roundedBox(0.075, 0.06, 0.165, 0.028, small), { color: 0xf2ede4, at: [0, -0.03, 0.033], rough: 0.7 })
  }
  return b.build()
}

export const CHARACTERS = Object.freeze({
  robot: Object.freeze({ rig: ROBOT_RIG, build: buildRobot }),
  person: Object.freeze({ rig: PERSON_RIG, build: buildPerson }),
})

export function getCharacter(character) {
  if (character && typeof character === 'object') {
    if (!character.rig || typeof character.build !== 'function') throw new TypeError('A custom character needs { rig, build(level) }')
    return character
  }
  if (!Object.hasOwn(CHARACTERS, character)) throw new RangeError(`Unknown character "${character}". Use ${Object.keys(CHARACTERS).join(', ')}, or { rig, build }.`)
  return CHARACTERS[character]
}
