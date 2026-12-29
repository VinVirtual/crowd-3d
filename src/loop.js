// A frame loop that stops when nobody can see it, respects reduced motion, and lowers quality when frames are slow.
import { TIERS, createGovernor } from './quality.js'

const MAX_STEP = 0.1

/**
 * @param {object} options
 * @param options.element the canvas (watched for being on screen)
 * @param options.frame (time, delta) => void: move things and render
 * @param options.onQuality ({ tier, scale }) => void: apply a lower pixel ratio or tier. Leave out for fixed quality.
 * @param options.onReducedMotion (isReduced) => void
 */
export function createLoop({ element, frame, tier = 'medium', onQuality, onReducedMotion, view = globalThis.window }) {
  if (typeof frame !== 'function') throw new TypeError('createLoop needs a frame(time, delta) function')
  const doc = view.document, motion = view.matchMedia?.('(prefers-reduced-motion: reduce)')
  const governor = onQuality && TIERS[tier] ? createGovernor({ tier }) : null
  let time = 0, last = null, request = 0, isOnScreen = true, isStopped = false, isReduced = Boolean(motion?.matches)

  const canRun = () => !isStopped && isOnScreen && !doc.hidden
  const tick = (now) => {
    request = 0
    if (!canRun()) return
    const gap = last === null ? 0 : now - last
    last = now
    if (!isReduced) time += Math.min(gap / 1000, MAX_STEP)
    frame(time, isReduced ? 0 : Math.min(gap / 1000, MAX_STEP))
    if (isReduced) { last = null; return } // drawn once; invalidate() asks for another
    const change = governor?.push(gap)
    if (change) onQuality(change)
    schedule()
  }
  const schedule = () => { if (!request && canRun()) request = view.requestAnimationFrame(tick) }
  const refresh = () => {
    if (canRun()) { schedule(); return }
    if (request) view.cancelAnimationFrame(request)
    request = 0
    last = null // the time away does not count
  }
  const onMotion = () => { isReduced = motion.matches; last = null; onReducedMotion?.(isReduced); schedule() }
  const observer = view.IntersectionObserver ? new view.IntersectionObserver((entries) => { isOnScreen = entries.at(-1).isIntersecting; refresh() }) : null

  observer?.observe(element)
  doc.addEventListener('visibilitychange', refresh)
  motion?.addEventListener?.('change', onMotion)
  if (isReduced) onReducedMotion?.(true)
  schedule()
  return {
    get time() { return time },
    get isRunning() { return request !== 0 },
    get isReduced() { return isReduced },
    /** Ask for one more frame. Needed after a change while reduced motion is on; harmless otherwise. */
    invalidate: schedule,
    stop() { isStopped = true; refresh() },
    start() { isStopped = false; refresh() },
    dispose() {
      isStopped = true
      refresh()
      observer?.disconnect()
      doc.removeEventListener('visibilitychange', refresh)
      motion?.removeEventListener?.('change', onMotion)
    },
  }
}
