// The room: floor, coloured rugs, lights, desks, robots. Everything is made in code.
import * as THREE from 'three'
import { Crowd, createDesks, crowdSizeFor, deskLayout, getTier } from 'crowd-3d'
import { createLamps, createSky } from './backdrop.js'
import { createConfetti } from './confetti.js'

export const TEAMS = [0xff5d48, 0xffb020, 0x0fb5a2, 0x3d79ff, 0x9166ff, 0xff74ad]
const CURVE = 17
const LAYOUTS = {
  low: { blocksAcross: 3, desksPerBlock: 3, rowsPerBlock: 4 },
  medium: { blocksAcross: 4, desksPerBlock: 4, rowsPerBlock: 4 },
  high: { blocksAcross: 6, desksPerBlock: 4, rowsPerBlock: 4 },
}
const WANTED = { low: 144, medium: 288, high: 480 }
// evening, then the lights come up for the party
const MOODS = {
  evening: { top: 0x15112f, sky: 0x54396f, floor: 0x6d5a92, sun: 0x9aa6ff, sunPower: 1.0, hemiTop: 0xe0958a, hemiLow: 0x4a3f86, hemiPower: 0.8, env: 0.28, screen: 1.3, glow: 0.85, lamps: 1.6, wire: 0x4a3566, confetti: 0.5 },
  party: { top: 0x4fa9ea, sky: 0xb5e0f2, floor: 0xf6e6d6, sun: 0xffe9c9, sunPower: 3.6, hemiTop: 0xdfeeff, hemiLow: 0xd8a48e, hemiPower: 0.95, env: 0.42, screen: 0.8, glow: 0.08, lamps: 1.6, wire: 0xe8f4f8, confetti: 1 },
}

const mixColor = (() => { const a = new THREE.Color(), b = new THREE.Color(); return (from, to, t) => a.set(from).lerp(b.set(to), t) })()

/** A few bright panels in a dark box, blurred into an environment map for soft reflections. */
function createRoomLight(renderer) {
  const room = new THREE.Scene(), made = []
  const panel = (color, power, size, at) => {
    const g = new THREE.BoxGeometry(...size), m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) })
    const mesh = new THREE.Mesh(g, m)
    mesh.position.set(...at)
    made.push(g, m)
    room.add(mesh)
  }
  room.background = new THREE.Color(0x55506b)
  panel(0xfff1dc, 9, [6, 0.2, 6], [-3, 8, 4])
  panel(0xbcd0ff, 4, [0.2, 5, 8], [9, 3, 0])
  panel(0xffc79a, 3, [8, 3, 0.2], [0, 2, -9])
  panel(0x4b3b55, 1, [30, 0.2, 30], [0, -4, 0])
  const maker = new THREE.PMREMGenerator(renderer), target = maker.fromScene(room, 0.03)
  maker.dispose()
  made.forEach((x) => x.dispose())
  return target
}

/** One curved rug under each block of desks, all in a single mesh. */
function createRugs(placements, colorOf) {
  const blocks = Map.groupBy ? Map.groupBy(placements, (p) => p.block) : placements.reduce((m, p) => m.set(p.block, [...(m.get(p.block) ?? []), p]), new Map())
  const position = [], normal = [], color = [], index = [], c = new THREE.Color(), steps = 14
  for (const [block, members] of blocks) {
    const polar = members.map((p) => ({ r: Math.hypot(p.x, p.z - CURVE), a: -p.rotation }))
    const near = Math.min(...polar.map((p) => p.r)) - 0.82, far = Math.max(...polar.map((p) => p.r)) + 0.52
    const arc = polar.map((p) => p.a * p.r), left = Math.min(...arc) - 0.52, right = Math.max(...arc) + 0.52
    const base = position.length / 3
    c.set(colorOf(block)).lerp(new THREE.Color(0xfff2ff), 0.36)
    for (let i = 0; i <= steps; i++) for (const r of [near, far]) {
      const a = (left + ((right - left) * i) / steps) / r
      position.push(Math.sin(a) * r, 0.002, CURVE - Math.cos(a) * r)
      normal.push(0, 1, 0)
      color.push(c.r, c.g, c.b)
      if (i < steps && r === near) { const o = base + i * 2; index.push(o, o + 2, o + 1, o + 1, o + 2, o + 3) }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  g.setIndex(index)
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }))
  mesh.receiveShadow = true
  return mesh
}

export function createDeskParty(renderer, quality, { count } = {}) {
  const tier = getTier(quality), shape = LAYOUTS[tier.name] ?? LAYOUTS.medium
  const seats = deskLayout({ count: count ?? crowdSizeFor(WANTED[tier.name] ?? 288, tier), ...shape, curve: CURVE, spacingX: 0.98, spacingZ: 1.22, aisleX: 0.75, aisleZ: 0.7 })
  const colorOf = (block) => TEAMS[(block + Math.floor(block / shape.blocksAcross) * 2) % TEAMS.length]
  const leader = { x: 0, y: 0.26, z: 3.1, rotation: Math.PI, scale: 1.45 }
  const depth = Math.max(...seats.map((p) => -p.z)), width = Math.max(...seats.map((p) => p.x)) * 2

  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(0xffffff, 14, 62)
  const roomLight = createRoomLight(renderer)
  scene.environment = roomLight.texture

  const floor = new THREE.Mesh(new THREE.CircleGeometry(90, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial())
  floor.receiveShadow = true
  const sky = createSky()
  const lamps = createLamps(Array.from({ length: Math.max(3, Math.round(depth / 5)) }, (_, k) => [[-width / 2 - 3, 3.9, -k * 5 - 5], [width / 2 + 3, 3.9, -k * 5 - 5]]))
  const rugs = createRugs(seats, colorOf)
  const podium = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.02, 0.26, 48), new THREE.MeshStandardMaterial({ color: 0xfff4e4, roughness: 0.6 }))
  podium.position.set(leader.x, 0.13, leader.z)
  podium.castShadow = podium.receiveShadow = true

  const crowd = new Crowd({
    placements: [...seats, leader], quality: tier, seed: 'desk party',
    colors: (i, p) => (p === leader ? 0xffc83d : colorOf(p.block)),
    action: (i, p) => (p === leader ? 'idle' : 'type'), screenLight: 0x9fdcff,
  })
  const desks = createDesks(seats, { colors: (i, p) => colorOf(p.block), detail: tier.deskDetail, material: tier.material, wood: 0xf0d3ab, contactStrength: 0.5 })
  const confetti = createConfetti({ colors: [...TEAMS, 0xffffff], width: width + 4, depth: depth + 8, centreZ: -depth / 2 + 1, count: tier.name === 'low' ? 260 : 900 })

  const hemi = new THREE.HemisphereLight()
  const sun = new THREE.DirectionalLight()
  sun.position.set(-13, 17, 9)
  sun.target.position.set(0, 0, -depth / 2 + 1)
  sun.castShadow = tier.shadowMap > 0
  if (sun.castShadow) {
    sun.shadow.mapSize.set(tier.shadowMap, tier.shadowMap)
    const half = Math.max(width, depth) * 0.62 + 2
    Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 60 })
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.035
    sun.shadow.radius = 2.5
  }
  scene.add(sky.mesh, lamps.group, floor, rugs, podium, crowd, desks, confetti.mesh, hemi, sun, sun.target)

  const LEADER = seats.length
  const fromFront = (i) => { const p = crowd.getTransform(i); return Math.hypot(p.x - leader.x, p.z - leader.z) }
  let mood = 0, cheerAt = -Infinity

  function setMood(t) {
    mood = t
    const a = MOODS.evening, b = MOODS.party, mix = (k) => a[k] + (b[k] - a[k]) * t
    scene.fog.color.copy(mixColor(a.sky, b.sky, t))
    sky.uniforms.uHorizon.value.copy(scene.fog.color)
    sky.uniforms.uTop.value.copy(mixColor(a.top, b.top, t))
    lamps.setPower(mix('lamps'), mixColor(a.wire, b.wire, t))
    floor.material.color.copy(mixColor(a.floor, b.floor, t))
    sun.color.copy(mixColor(a.sun, b.sun, t)); sun.intensity = mix('sunPower')
    hemi.color.copy(mixColor(a.hemiTop, b.hemiTop, t)); hemi.groundColor.copy(mixColor(a.hemiLow, b.hemiLow, t)); hemi.intensity = mix('hemiPower')
    scene.environmentIntensity = mix('env')
    desks.setScreen(mix('screen'))
    crowd.uniforms.uScreenLight.value.set(0x9fdcff).multiplyScalar(mix('glow'))
  }
  setMood(0)

  return {
    scene, crowd, desks, seats, leader: LEADER, depth, width,
    get mood() { return mood },
    get hasShadows() { return sun.castShadow },
    /** Turned off on the light, not the renderer: that way three.js rebuilds the materials without them. */
    dropShadows() { sun.castShadow = false },
    setMood,
    /** 'type', 'wave' or 'cheer', spreading from the front of the room. */
    everyone(action) {
      const pace = action === 'cheer' ? 0.085 : 0.05
      crowd.setAction((i) => i !== LEADER, action, { duration: action === 'type' ? 0.8 : 0.5, delay: (i) => (fromFront(i) - 3) * pace })
      crowd.setAction(LEADER, action === 'type' ? 'idle' : action, { duration: 0.45 })
      if (action === 'cheer') cheerAt = crowd.time
    },
    update(time, camera, { party = 0, drop = time - cheerAt } = {}) {
      setMood(party)
      confetti.update(crowd.reducedMotion ? -1 : drop - 0.4, MOODS.evening.confetti + (1 - MOODS.evening.confetti) * party)
      crowd.update(time, camera)
    },
    dispose() {
      crowd.dispose(); desks.dispose(); confetti.dispose(); sky.dispose(); lamps.dispose(); roomLight.dispose(); sun.dispose(); hemi.dispose()
      for (const m of [floor, rugs, podium]) { m.geometry.dispose(); m.material.dispose() }
      scene.clear()
    },
  }
}
