// The short film: everything is worked out from the time, so any frame can be drawn on its own.
import * as THREE from 'three'

export const FILM_SECONDS = 13
const CHEER = 6.6
const smooth = (a, b, t) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * x * (x * (x * 6 - 15) + 10) }

/** Camera stops: time, position, target, lens. */
const SHOTS = [
  { t: 0, at: [-1.0, 0.92, 1.75], look: [0.28, 0.66, -0.3], fov: 30 },
  { t: 2.8, at: [-0.55, 0.98, 2.0], look: [0.35, 0.66, -0.4], fov: 30 },
  { t: 6.6, at: [-5.4, 5.6, 9.4], look: [0.3, 0.1, -5.6], fov: 34 },
  { t: 9.6, at: [-3.0, 5.0, 9.6], look: [0.3, 0.3, -5.2], fov: 34 },
  { t: 13, at: [1.7, 2.25, 6.3], look: [0.35, 0.72, -3.2], fov: 32 },
]

/** Smooth path through the stops (Catmull-Rom on uneven times). */
function through(t, read) {
  const last = SHOTS.length - 1
  let i = 0
  while (i < last - 1 && t > SHOTS[i + 1].t) i++
  const a = SHOTS[i], b = SHOTS[i + 1], p = SHOTS[Math.max(0, i - 1)], n = SHOTS[Math.min(last, i + 2)]
  const span = b.t - a.t, u = Math.min(1, Math.max(0, (t - a.t) / span))
  const m0 = i === 0 ? 0 : ((read(b) - read(p)) / (b.t - p.t)) * span, m1 = i + 1 === last ? 0 : ((read(n) - read(a)) / (n.t - a.t)) * span
  const u2 = u * u, u3 = u2 * u
  return (2 * u3 - 3 * u2 + 1) * read(a) + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * read(b) + (u3 - u2) * m1
}

export function createFilm(party, camera) {
  let started = false
  const look = new THREE.Vector3()
  return {
    seconds: FILM_SECONDS,
    /** Draw times in order: the cheer is set off the first time its moment has passed. */
    pose(t) {
      if (!started) { party.crowd.setAction(party.leader, 'wave', { delay: 4.6, duration: 0.5 }); started = true }
      if (t >= CHEER && party.crowd.getAction(0) !== 'cheer') { party.crowd.time = CHEER; party.everyone('cheer') }
      camera.position.set(...[0, 1, 2].map((k) => through(t, (s) => s.at[k])))
      look.set(...[0, 1, 2].map((k) => through(t, (s) => s.look[k])))
      camera.fov = through(t, (s) => s.fov) * (camera.aspect < 1 ? 1.55 : 1)
      camera.updateProjectionMatrix()
      camera.lookAt(look)
      party.update(t, camera, { party: smooth(CHEER, CHEER + 1.9, t), drop: t - CHEER })
    },
  }
}
