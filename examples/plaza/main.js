// The smallest complete page: two crowds, one ring of walkers, a loop and a clean end.
import * as THREE from 'three'
import { Crowd, createLoop, createWalkers, pathLayout, readDevice, chooseTier, TIERS } from 'crowd-3d'

const params = new URLSearchParams(location.search), isFilm = params.has('film')
const canvas = document.getElementById('view')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: isFilm })
const tier = TIERS[isFilm ? 'high' : chooseTier(readDevice(window, renderer.getContext()))]
renderer.toneMapping = THREE.NeutralToneMapping
renderer.shadowMap.enabled = tier.shadowMap > 0

const scene = new THREE.Scene()
scene.background = new THREE.Color(0xdfeaf0)
scene.fog = new THREE.Fog(0xdfeaf0, 14, 34)
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60)
const sun = new THREE.DirectionalLight(0xfff0d8, 3.2)
sun.position.set(-5, 8, 6)
sun.castShadow = renderer.shadowMap.enabled
sun.shadow.mapSize.set(tier.shadowMap || 512, tier.shadowMap || 512)
Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 })
sun.shadow.normalBias = 0.03
const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xf3ede4 }))
floor.receiveShadow = true
scene.add(sun, new THREE.HemisphereLight(0xeaf3ff, 0xc9a48e, 1.3), floor)

const actions = ['idle', 'type', 'cheer', 'wave'], colors = [0xff5d48, 0xffb020, 0x0fb5a2, 0x3d79ff, 0x9166ff]
const row = (z) => actions.map((action, i) => ({ x: (i - 1.5) * 1.3, z, action }))
const oval = Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * Math.PI * 2; return { x: Math.sin(a) * 4.4, z: Math.cos(a) * 2.9 - 0.5 } })
const make = (character, z, start) => {
  const placements = [...row(z), ...pathLayout({ count: 12, points: oval, closed: true })]
  const crowd = new Crowd({ placements, character, colors, quality: tier, action: (i, p) => p.action ?? 'walk' })
  const walkers = createWalkers(crowd, Array.from({ length: 12 }, (_, i) => i + 4), oval)
  walkers.shift(start * walkers.path.length)
  scene.add(crowd)
  return { crowd, walkers }
}
const groups = [make('robot', 0.55, 0), make('person', -1.25, 1 / 24)]

function draw(time, delta) {
  const { clientWidth: w, clientHeight: h } = canvas
  renderer.setPixelRatio(isFilm ? 1 : Math.min(devicePixelRatio, tier.pixelRatio))
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  camera.position.set(0, 4.4, camera.aspect < 1 ? 17 : 8.2)
  camera.lookAt(0, 0.3, -0.35)
  camera.updateProjectionMatrix()
  for (const { crowd, walkers } of groups) { walkers.update(delta); crowd.update(time, camera) }
  renderer.render(scene, camera)
}
if (isFilm) {
  let last = 0
  window.demo = { ready: true, seconds: 6, draw(t) { draw(t, t - last); last = t; return groups[0].crowd.stats() } }
} else {
  createLoop({ element: canvas, frame: draw, onReducedMotion: (isReduced) => groups.forEach(({ crowd }) => crowd.setReducedMotion(isReduced)) })
}
