// The sky behind the room and the strings of small lamps above it. Two draw calls for the lamps, one for the sky.
import * as THREE from 'three'

/** A dome that fades from the fog colour at the horizon to `top` overhead. */
export function createSky() {
  const uniforms = { uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() } }
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms,
    vertexShader: 'varying float vUp; void main() { vUp = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */ `
      uniform vec3 uTop, uHorizon; varying float vUp;
      #include <common>
      void main() {
        gl_FragColor = vec4(mix(uHorizon, uTop, smoothstep(.0, .42, vUp)), 1.);
        // no tone mapping: three.js adds fog after it, and the two must meet at the horizon
        #include <colorspace_fragment>
        gl_FragColor.rgb += (rand(gl_FragCoord.xy) - .5) / 255.;
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 16), material)
  mesh.renderOrder = -10
  mesh.frustumCulled = false
  return { mesh, uniforms, dispose() { mesh.geometry.dispose(); material.dispose() } }
}

/** Lamp strings that sag between two ends. `lines` is [[from, to], ...] in [x, y, z]. */
export function createLamps(lines, { gap = 0.75, sag = 0.55, radius = 0.036 } = {}) {
  const bulbs = [], wire = []
  for (const [from, to] of lines) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), steps = Math.max(8, Math.round(a.distanceTo(b) / gap))
    const at = (i) => { const t = i / steps, p = a.clone().lerp(b, t); p.y -= Math.sin(Math.PI * ((t * 3) % 1)) * sag; return p } // three sags per string
    for (let i = 0; i <= steps; i++) { bulbs.push(at(i)); if (i < steps) wire.push(at(i), at(i + 1)) }
  }
  const bulb = new THREE.InstancedMesh(new THREE.SphereGeometry(radius, 8, 6), new THREE.MeshBasicMaterial(), bulbs.length)
  bulbs.forEach((p, i) => bulb.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y - radius * 1.4, p.z)))
  bulb.computeBoundingSphere()
  const line = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(wire), new THREE.LineBasicMaterial())
  const group = new THREE.Group().add(bulb, line)
  return {
    group,
    setPower(power, wire) { bulb.material.color.set(0xffd9a0).multiplyScalar(power); line.material.color.copy(wire) },
    dispose() { for (const m of [bulb, line]) { m.geometry.dispose(); m.material.dispose() } bulb.dispose(); group.removeFromParent() },
  }
}
