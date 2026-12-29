// A desk, laptop and stool for every seat, sized for the built-in characters. One draw call, plus one for soft shadows.
import { BufferAttribute, BufferGeometry, Color, Euler, Group, InstancedMesh, Matrix4, MeshLambertMaterial, MeshStandardMaterial, Quaternion, Vector3 } from 'three'
import { PartBuilder, lathe, limb, roundedBox } from './characters.js'
import { createPropShadowMaterial } from './materials.js'

/** Turns points about the x axis, then moves them. Used for the laptop lid. */
function tilt([points, faces], angle, [x, y, z]) {
  const c = Math.cos(angle), s = Math.sin(angle)
  const spin = ([px, py, pz]) => [px, py * c - pz * s, py * s + pz * c]
  return [points.map(({ p, n }) => { const q = spin(p); return { p: [q[0] + x, q[1] + y, q[2] + z], n: spin(n) } }), faces]
}

function deskGeometry(detail, { wood, metal, seat }) {
  const b = new PartBuilder(), k = detail ? 1 : 0, sides = detail ? 12 : 6
  const add = (shape, options) => b.add(0, ...shape, options)
  add(roundedBox(0.78, 0.028, 0.4, 0.013, k), { color: wood, at: [0, 0.396, 0.335] })
  for (const x of [-0.34, 0.34]) for (const z of [0.17, 0.5]) add(limb(0.37, 0.012, 0.009, detail ? 6 : 3, 1), { color: metal, at: [x, 0.38, z], shade: (y) => 0.65 + y * 0.8 })
  // laptop: base, keys, lid and glowing screen, with a small team-coloured badge on the back
  add(roundedBox(0.3, 0.013, 0.19, 0.006, 0), { color: 0xcfd3da, at: [0, 0.417, 0.255] })
  add(roundedBox(0.262, 0.004, 0.09, 0.002, 0), { color: 0x2b303c, at: [0, 0.4245, 0.275] })
  const hinge = [0, 0.424, 0.35], lean = 0.3
  add(tilt(roundedBox(0.3, 0.19, 0.009, 0.004, k).map((v, i) => (i ? v : v.map(({ p, n }) => ({ p: [p[0], p[1] + 0.095, p[2]], n })))), lean, hinge), { color: 0xcfd3da })
  const quad = (w, h, z, face) => [[[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([x, y]) => ({ p: [(x * w) / 2, y * h, z], n: [0, 0, face] })), face > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]]
  const raise = ([points, faces], y) => [points.map(({ p, n }) => ({ p: [p[0], p[1] + y, p[2]], n })), faces]
  add(tilt(raise(quad(0.276, 0.162, -0.0052, -1), 0.016), lean, hinge), { color: 0xbfe9ff, glow: 1 })
  add(tilt(raise(quad(0.045, 0.045, 0.0052, 1), 0.08), lean, hinge), { color: 0xffffff, team: 1, glow: 0.9 })
  // mug and stool
  if (detail) add(lathe([[0, 0.05], [0.021, 0.05], [0.021, 0.05], [0.024, 0.068], [0.024, 0.068], [0.028, 0.068], [0.028, 0.068], [0.026, 0]], 12), { color: 0xffffff, team: 1, at: [0.26, 0.41, 0.24] })
  add(lathe([[0, 0.226], [0.088, 0.222], [0.1, 0.21], [0.098, 0.19], [0, 0.186]], sides), { color: seat, at: [0, 0, -0.14] })
  add(limb(0.17, 0.013, 0.013, detail ? 6 : 3, 1), { color: metal, at: [0, 0.19, -0.14] })
  add(lathe([[0, 0.02], [0.03, 0.02], [0.085, 0.01], [0.085, 0.01], [0.088, 0]], sides), { color: metal, at: [0, 0, -0.14] })
  return b.build()
}

function deskMaterial(kind, screen) {
  const material = kind === 'lambert' ? new MeshLambertMaterial() : new MeshStandardMaterial({ roughness: 0.6 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uScreen = screen
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aColor;\nattribute vec4 aSurface;\nvarying vec4 vDesk;\nvarying float vDeskTeam;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDesk = vec4(aColor, aSurface.y);\nvDeskTeam = aSurface.x;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uScreen;\nvarying vec4 vDesk;\nvarying float vDeskTeam;')
      .replace('#include <color_fragment>', 'vec3 team = vec3(1.);\n#ifdef USE_COLOR\nteam = vColor.rgb;\n#endif\nvec3 desk = vDesk.rgb * mix(vec3(1.), team, vDeskTeam);\ndiffuseColor.rgb *= desk;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += desk * vDesk.a * uScreen;')
  }
  material.customProgramCacheKey = () => `crowd-3d:desk:${kind}`
  return material
}

/** @param placements the same list you gave the Crowd */
export function createDesks(placements, { colors = [0xffffff], scale = 1, detail = 1, material = 'standard', shadows = true, wood = 0xe6c9a0, metal = 0x5a6275, seat = 0x8d93a3, contactColor = 0x1a1420, contactStrength = 0.42 } = {}) {
  if (!Array.isArray(placements) || placements.length === 0) throw new TypeError('createDesks needs the list of placements')
  const group = new Group(), screen = { value: 1 }
  group.name = 'crowd-3d desks'
  const mesh = new InstancedMesh(deskGeometry(detail, { wood, metal, seat }), deskMaterial(material, screen), placements.length)
  mesh.castShadow = mesh.receiveShadow = shadows
  const spot = new BufferGeometry()
  spot.setAttribute('position', new BufferAttribute(new Float32Array([-0.6, 0.003, 0.72, 0.6, 0.003, 0.72, 0.6, 0.003, -0.36, -0.6, 0.003, -0.36]), 3))
  spot.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2))
  spot.setIndex([0, 1, 2, 0, 2, 3])
  const contact = new InstancedMesh(spot, createPropShadowMaterial({ color: contactColor, strength: contactStrength }), placements.length)
  contact.renderOrder = -2
  const matrix = new Matrix4(), turn = new Quaternion(), euler = new Euler(), color = new Color()
  placements.forEach((p, i) => {
    const s = p.scale ?? scale
    matrix.compose(new Vector3(p.x, p.y ?? 0, p.z), turn.setFromEuler(euler.set(0, p.rotation ?? 0, 0)), new Vector3(s, s, s))
    mesh.setMatrixAt(i, matrix)
    contact.setMatrixAt(i, matrix)
    mesh.setColorAt(i, color.set(typeof colors === 'function' ? colors(i, p) : colors[i % colors.length]))
  })
  mesh.computeBoundingSphere()
  contact.computeBoundingSphere()
  group.add(contact, mesh)
  return Object.assign(group, {
    trianglesPerDesk: mesh.geometry.index.count / 3,
    /** Screen brightness: 0 off, 1 normal. */
    setScreen(value) { screen.value = Math.max(0, value) },
    dispose() {
      group.removeFromParent()
      for (const m of [mesh, contact]) { m.geometry.dispose(); m.material.dispose(); m.dispose() }
      group.clear()
    },
  })
}
