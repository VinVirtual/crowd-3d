// Finding the character under a finger. Pure maths: no three.js.

/** Client pixels to normalised device coordinates (-1 to 1, y up). `rect` is element.getBoundingClientRect(). */
export function pointerToNdc(clientX, clientY, rect) {
  if (!(rect.width > 0) || !(rect.height > 0)) return null
  return { x: ((clientX - rect.left) / rect.width) * 2 - 1, y: 1 - ((clientY - rect.top) / rect.height) * 2 }
}

/** Distance along a ray to a sphere, or null. `direction` must have length 1. */
export function raySphere(origin, direction, centre, radius) {
  const x = origin.x - centre.x, y = origin.y - centre.y, z = origin.z - centre.z
  const b = x * direction.x + y * direction.y + z * direction.z
  const c = x * x + y * y + z * z - radius * radius
  const disc = b * b - c
  if (disc < 0) return null
  const root = Math.sqrt(disc)
  if (-b - root >= 0) return -b - root
  return -b + root >= 0 ? 0 : null
}

/** Distance along a ray to an upright capsule whose axis runs from y0 to y1 at (x, z), or null. */
export function rayCapsule(origin, direction, { x, z, y0, y1, radius }) {
  const ox = origin.x - x, oz = origin.z - z
  const a = direction.x ** 2 + direction.z ** 2
  const c = ox * ox + oz * oz - radius * radius
  let best = null
  if (c <= 0 && origin.y >= y0 && origin.y <= y1) return 0
  if (a > 1e-12) {
    const b = ox * direction.x + oz * direction.z, disc = b * b - a * c
    if (disc < 0) return null
    const t = (-b - Math.sqrt(disc)) / a, y = origin.y + t * direction.y
    if (t >= 0 && y >= y0 && y <= y1) best = t
  }
  for (const y of [y0, y1]) {
    const t = raySphere(origin, direction, { x, y, z }, radius)
    if (t !== null && (best === null || t < best)) best = t
  }
  return best
}

/**
 * The nearest hit among capsules. `slop` widens each target by that many metres per metre of distance,
 * so small far-away characters stay easy to tap. A direct hit always beats a near miss.
 */
export function pickNearest(origin, direction, capsules, { slop = 0 } = {}) {
  let hit = null
  for (let i = 0; i < capsules.length; i++) {
    const capsule = capsules[i]
    if (!capsule) continue
    let distance = rayCapsule(origin, direction, capsule), exact = true
    if (distance === null && slop > 0) {
      const away = Math.hypot(origin.x - capsule.x, origin.y - capsule.y0, origin.z - capsule.z)
      distance = rayCapsule(origin, direction, { ...capsule, radius: capsule.radius + slop * away })
      exact = false
    }
    if (distance === null) continue
    if (!hit || (exact && !hit.exact) || (exact === hit.exact && distance < hit.distance)) hit = { index: i, distance, exact }
  }
  return hit
}
