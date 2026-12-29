// The numbers behind each character, laid out as texels that the vertex shader reads. Pure: no three.js.
//
// positions, 1 texel each:  x, y, z, rotation
// state, 7 texels each:     0 action weights before   (walk, type, cheer, wave; idle is what is left)
//                           1 action weights after
//                           2 change start, change length, phase, speed
//                           3 team colour r, g, b (linear), scale
//                           4 look-at point before    (x, y, z, strength)
//                           5 look-at point after
//                           6 look start, look length, seed, highlight
import { createRandom } from './random.js'

export const ACTIONS = Object.freeze(['idle', 'walk', 'type', 'cheer', 'wave'])
export const STATE_TEXELS = 7
/** Full walk cycles (two steps) per second at speed 1. The shader uses the same number. */
export const WALK_CADENCE = 1.15
/** Part of a walk cycle that each foot spends on the ground. The shader uses the same number. */
export const WALK_STANCE = 0.6

const ROW = STATE_TEXELS * 4
const [FROM, TO, CLOCK, COLOR, LOOK_FROM, LOOK_TO, LOOK_CLOCK] = [0, 4, 8, 12, 16, 20, 24]
const clamp01 = (v) => Math.min(1, Math.max(0, v))

/** Same curve as GLSL smoothstep, starting at `start` and lasting `length`. */
export function blendAt(now, start, length) {
  if (length <= 0) return now >= start ? 1 : 0
  const t = clamp01((now - start) / length)
  return t * t * (3 - 2 * t)
}

/** Metres per second that keep the feet from sliding, for a rig stride, a speed and a scale. */
export const walkingSpeed = (stride, speed = 1, scale = 1) => (stride * scale * WALK_CADENCE * speed) / WALK_STANCE

export class CrowdState {
  constructor(count, { seed = 1 } = {}) {
    if (!Number.isInteger(count) || count < 1) throw new RangeError(`A crowd needs a whole number of 1 or more characters, got ${count}`)
    if (count > 4096) throw new RangeError(`A crowd holds at most 4096 characters, got ${count}. Use two crowds.`)
    this.count = count
    this.positions = new Float32Array(count * 4)
    this.data = new Float32Array(count * ROW)
    this.positionsChanged = this.dataChanged = true
    const random = createRandom(seed)
    for (let i = 0; i < count; i++) {
      const o = i * ROW
      this.data[o + CLOCK + 2] = random() * 20
      this.data[o + CLOCK + 3] = 0.92 + random() * 0.16
      this.data.set([1, 1, 1, 1], o + COLOR)
      this.data[o + LOOK_CLOCK + 2] = random()
    }
  }

  /** Turns 'all', one index, an array of indexes or (index) => boolean into a list of valid indexes. */
  resolve(who) {
    if (who === 'all' || who === undefined) return Array.from({ length: this.count }, (_, i) => i)
    if (typeof who === 'function') return this.resolve('all').filter((i) => who(i))
    const list = Array.isArray(who) || ArrayBuffer.isView(who) ? [...who] : [who]
    for (const i of list) if (!Number.isInteger(i) || i < 0 || i >= this.count) throw new RangeError(`No character ${i}; this crowd has 0 to ${this.count - 1}`)
    return list
  }

  setTransform(i, { x, y, z, rotation, scale }) {
    const o = i * 4, p = this.positions
    if (x !== undefined) p[o] = x
    if (y !== undefined) p[o + 1] = y
    if (z !== undefined) p[o + 2] = z
    if (rotation !== undefined) p[o + 3] = rotation
    this.positionsChanged = true
    if (scale !== undefined) { this.data[i * ROW + COLOR + 3] = scale; this.dataChanged = true }
  }

  getTransform(i) {
    const [x, y, z, rotation] = this.positions.subarray(i * 4, i * 4 + 4)
    return { x, y, z, rotation, scale: this.data[i * ROW + COLOR + 3] }
  }

  setColor(i, r, g, b) { this.data.set([r, g, b], i * ROW + COLOR); this.dataChanged = true }

  setHighlight(i, amount) { this.data[i * ROW + LOOK_CLOCK + 3] = clamp01(amount); this.dataChanged = true }

  /** Action weights as drawn at `now`: [walk, type, cheer, wave]. */
  weightsAt(i, now) {
    const o = i * ROW, d = this.data, t = blendAt(now, d[o + CLOCK], d[o + CLOCK + 1])
    return [0, 1, 2, 3].map((k) => d[o + FROM + k] + (d[o + TO + k] - d[o + FROM + k]) * t)
  }

  /** Starts a change from whatever is on screen now, so interrupting a change never jumps. */
  setAction(i, action, { now = 0, duration = 0.6, delay = 0 } = {}) {
    const index = ACTIONS.indexOf(action)
    if (index < 0) throw new RangeError(`Unknown action "${action}". Use ${ACTIONS.join(', ')}.`)
    const o = i * ROW
    this.data.set(this.weightsAt(i, now), o + FROM)
    this.data.set([1, 2, 3, 4].map((k) => (k === index ? 1 : 0)), o + TO)
    this.data[o + CLOCK] = now + Math.max(0, delay)
    this.data[o + CLOCK + 1] = Math.max(0, duration)
    this.dataChanged = true
  }

  getAction(i) {
    const o = i * ROW + TO, k = [0, 1, 2, 3].find((n) => this.data[o + n] > 0.5)
    return ACTIONS[k === undefined ? 0 : k + 1]
  }

  getSpeed(i) { return this.data[i * ROW + CLOCK + 3] }

  /** Changes speed without a jump: the phase is moved so the cycle carries on from the same point. */
  setSpeed(i, speed, now = 0) {
    if (!Number.isFinite(speed) || speed < 0) throw new RangeError(`speed must be 0 or more, got ${speed}`)
    const o = i * ROW + CLOCK
    this.data[o + 2] += now * (this.data[o + 3] - speed)
    this.data[o + 3] = speed
    this.dataChanged = true
  }

  /** Sets where the cycle is at `now`. Give neighbours the same phase to move together. */
  setPhase(i, phase, now = 0) {
    const o = i * ROW + CLOCK
    this.data[o + 2] = phase - now * this.data[o + 3]
    this.dataChanged = true
  }

  cycleAt(i, now) { const o = i * ROW + CLOCK; return this.data[o + 2] + now * this.data[o + 3] }

  lookAtNow(i, now) {
    const o = i * ROW, d = this.data, t = blendAt(now, d[o + LOOK_CLOCK], d[o + LOOK_CLOCK + 1])
    return [0, 1, 2, 3].map((k) => d[o + LOOK_FROM + k] + (d[o + LOOK_TO + k] - d[o + LOOK_FROM + k]) * t)
  }

  /** Turns the head to a point, or back to normal with null. */
  setLookAt(i, point, { now = 0, duration = 0.5, delay = 0, strength = 1 } = {}) {
    const o = i * ROW, from = this.lookAtNow(i, now)
    const to = point ? [point.x, point.y, point.z, clamp01(strength)] : [from[0], from[1], from[2], 0]
    // when the head was not looking at anything there is no old point to move from
    if (from[3] < 1e-3 && point) from.splice(0, 3, point.x, point.y, point.z)
    this.data.set(from, o + LOOK_FROM)
    this.data.set(to, o + LOOK_TO)
    this.data[o + LOOK_CLOCK] = now + Math.max(0, delay)
    this.data[o + LOOK_CLOCK + 1] = Math.max(0, duration)
    this.dataChanged = true
  }

  /** An upright capsule around a character, for picking. `rig` comes from characters.js. */
  capsule(i, rig, now) {
    const { x, y, z, rotation, scale } = this.getTransform(i), seated = this.weightsAt(i, now)[1]
    const back = rig.seatZ * seated, radius = rig.pickRadius * scale
    const top = (rig.pickHeight - (rig.hipY - rig.seatY) * seated) * scale
    return { x: x + Math.sin(rotation) * back * scale, z: z + Math.cos(rotation) * back * scale, y0: y + radius, y1: y + Math.max(radius, top - radius), radius }
  }
}
