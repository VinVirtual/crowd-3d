// Runs inside the page before anything else. Counts WebGL draw calls and triangles per animation frame by wrapping
// the browser's own functions, so it works on any page and with any three.js version. Must not use outside variables.
export function installCounter(scope = globalThis) {
  const frames = [], now = { calls: 0, triangles: 0, shaderErrors: 0 }
  const trianglesIn = (mode, count) => (mode === 4 ? Math.floor(count / 3) : mode === 5 || mode === 6 ? Math.max(0, count - 2) : 0)
  const wrap = (proto, name, countOf) => {
    const original = proto?.[name]
    if (!original) return
    proto[name] = function (...args) { now.calls++; now.triangles += countOf(...args); return original.apply(this, args) }
  }
  for (const proto of [scope.WebGLRenderingContext?.prototype, scope.WebGL2RenderingContext?.prototype]) {
    wrap(proto, 'drawArrays', (mode, first, count) => trianglesIn(mode, count))
    wrap(proto, 'drawElements', (mode, count) => trianglesIn(mode, count))
    wrap(proto, 'drawRangeElements', (mode, start, end, count) => trianglesIn(mode, count))
    wrap(proto, 'drawArraysInstanced', (mode, first, count, copies) => trianglesIn(mode, count) * copies)
    wrap(proto, 'drawElementsInstanced', (mode, count, type, offset, copies) => trianglesIn(mode, count) * copies)
  }
  const request = scope.requestAnimationFrame.bind(scope)
  let last = null
  const tick = (time) => {
    if (last !== null) frames.push({ ms: time - last, calls: now.calls, triangles: now.triangles })
    now.calls = now.triangles = 0
    last = time
    request(tick)
  }
  request(tick)
  scope.__frames = frames
}

const sortedBy = (list, key) => list.map((x) => x[key]).sort((a, b) => a - b)
const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))]

/** Middle and slow-end figures. The first frames are dropped: they compile shaders. */
export function summarise(frames, { skip = 5 } = {}) {
  const kept = frames.slice(skip), drawn = kept.filter((f) => f.calls > 0)
  if (drawn.length === 0) return null
  const ms = sortedBy(kept, 'ms')
  return {
    frames: kept.length,
    calls: quantile(sortedBy(drawn, 'calls'), 0.5), maxCalls: Math.max(...drawn.map((f) => f.calls)),
    triangles: quantile(sortedBy(drawn, 'triangles'), 0.5), maxTriangles: Math.max(...drawn.map((f) => f.triangles)),
    medianMs: Number(quantile(ms, 0.5).toFixed(1)), p95Ms: Number(quantile(ms, 0.95).toFixed(1)),
  }
}
