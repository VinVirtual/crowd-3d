// Moves characters along a path at the speed their feet are walking, so they do not slide.
import { createPath } from './layouts.js'

/**
 * @param crowd a Crowd (or anything with getTransform, setTransform and walkingSpeed)
 * @param who   indexes of the walkers
 * @param points path points; closed paths loop, open paths start again at the beginning
 */
export function createWalkers(crowd, who, points, { closed = true, spacing, laneGap = 0, lanes = 1 } = {}) {
  if (!Number.isInteger(lanes) || lanes < 1) throw new RangeError(`createWalkers: lanes must be a whole number of 1 or more, got ${lanes}`)
  const path = createPath(points, { closed }), members = [...who]
  if (members.length === 0) throw new RangeError('createWalkers: needs at least one character')
  const gap = spacing ?? path.length / Math.max(1, Math.ceil(members.length / lanes))
  const walked = members.map((_, k) => Math.floor(k / lanes) * gap)
  // everyone shares the slowest walker's pace, so nobody walks into the one in front
  const pace = Math.min(...members.map((i) => crowd.walkingSpeed(i)))
  const place = () => members.forEach((i, k) => {
    const distance = closed ? walked[k] : ((walked[k] % path.length) + path.length) % path.length
    const p = path.at(distance), side = ((k % lanes) - (lanes - 1) / 2) * laneGap
    crowd.setTransform(i, { x: p.x + Math.cos(p.rotation) * side, y: p.y, z: p.z - Math.sin(p.rotation) * side, rotation: p.rotation })
  })
  members.forEach((i) => crowd.setSpeed?.(i, (crowd.state?.getSpeed(i) ?? 1) * (pace / crowd.walkingSpeed(i))))
  place()
  return {
    path, pace,
    /** Moves everyone along by a distance in metres, for example to put two groups between each other. */
    shift(distance) { for (let k = 0; k < walked.length; k++) walked[k] += distance; place() },
    update(seconds) {
      if (crowd.reducedMotion || !(seconds > 0)) return
      for (let k = 0; k < walked.length; k++) walked[k] += pace * Math.min(seconds, 0.25)
      place()
    },
  }
}
