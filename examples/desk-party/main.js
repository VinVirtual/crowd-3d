// Page wiring: device tier, camera, buttons, tapping a robot. Add ?film to draw single frames from a script.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { TIERS, chooseTier, createLoop, pointerToNdc, readDevice } from 'crowd-3d'
import { createDeskParty } from './scene.js'
import { createFilm } from './film.js'

const params = new URLSearchParams(location.search)
const canvas = document.querySelector('#view'), $ = (id) => document.getElementById(id)
const isFilm = params.has('film')

function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: isFilm })
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.shadowMap.type = THREE.PCFShadowMap
  // ?tier=low|medium|high fixes the quality; otherwise it is chosen here and lowered when frames are slow
  const asked = Object.hasOwn(TIERS, params.get('tier') ?? '') ? params.get('tier') : null
  const tier = TIERS[asked ?? (isFilm ? 'high' : chooseTier(readDevice(window, renderer.getContext())))]
  renderer.shadowMap.enabled = tier.shadowMap > 0
  const party = createDeskParty(renderer, isFilm ? { ...tier, triangles: 900_000, shadowMap: 4096, lodDistance: [9, 26] } : tier)
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 120)
  let scale = 1
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas
    renderer.setPixelRatio(isFilm ? 1 : Math.min(devicePixelRatio, tier.pixelRatio) * scale)
    renderer.setSize(w, h, false)
    camera.aspect = w / Math.max(1, h)
    camera.fov = camera.aspect < 1 ? 50 : 34
    camera.updateProjectionMatrix()
  }
  resize()
  $('count').textContent = party.crowd.count.toLocaleString('en')
  if (isFilm) {
    document.body.classList.add('film')
    const film = createFilm(party, camera)
    window.demo = { ready: true, seconds: film.seconds, draw(t) { film.pose(t); renderer.render(party.scene, camera); return { ...party.crowd.stats(), allCalls: renderer.info.render.calls, allTriangles: renderer.info.render.triangles } } }
    return
  }
  run({ renderer, party, camera, tier, isFixed: Boolean(asked), resize, setScale: (s) => { scale = s; resize() } })
}

function run({ renderer, party, camera, tier, isFixed, resize, setScale }) {
  const { crowd, scene } = party
  const isTall = camera.aspect < 1
  camera.position.set(isTall ? -3.2 : -5.4, 5.4, isTall ? 11.5 : 10)
  const controls = new OrbitControls(camera, canvas)
  controls.target.set(0, isTall ? 1 : 0.3, isTall ? -2.6 : -Math.min(5.2, party.depth / 2))
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.07, minDistance: 2.2, maxDistance: 26, maxPolarAngle: 1.45, enablePan: false })
  let mood = 0, wanted = 0, lastNumbers = -1
  const loop = createLoop({
    element: canvas, tier: tier.name,
    onReducedMotion: (isReduced) => crowd.setReducedMotion(isReduced),
    onQuality: isFixed ? undefined : ({ tier: name, scale }) => { crowd.setQuality(name); if (TIERS[name].shadowMap === 0) party.dropShadows(); setScale(scale) },
    frame(time, delta) {
      controls.update()
      mood = crowd.reducedMotion ? wanted : mood + (wanted - mood) * (1 - Math.exp(-delta * 2.2))
      party.update(time, camera, { party: mood })
      document.body.classList.toggle('bright', mood > 0.5)
      renderer.render(scene, camera)
      if (time - lastNumbers > 0.5 || lastNumbers < 0 || crowd.reducedMotion) {
        lastNumbers = time
        const { calls, triangles } = renderer.info.render
        $('numbers').textContent = `${calls} draw calls, ${triangles.toLocaleString('en')} triangles${party.hasShadows ? ', shadows included' : ''}`
      }
    },
  })
  controls.addEventListener('change', loop.invalidate)
  const onResize = () => { resize(); loop.invalidate() }
  addEventListener('resize', onResize)

  const buttons = [...document.querySelectorAll('[data-do]')]
  for (const button of buttons) button.addEventListener('click', () => {
    const action = button.dataset.do
    party.everyone(action)
    crowd.setHighlight('all', 0)
    wanted = action === 'cheer' ? 1 : action === 'wave' ? 0.45 : 0
    for (const b of buttons) b.setAttribute('aria-pressed', String(b === button))
    loop.invalidate()
  })

  const ray = new THREE.Raycaster()
  let down = null
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY } })
  canvas.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) return
    const ndc = pointerToNdc(e.clientX, e.clientY, canvas.getBoundingClientRect())
    if (!ndc) return
    ray.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera)
    const hit = crowd.pick(ray)
    if (!hit) return
    const isGreeting = crowd.getAction(hit.index) === 'wave'
    crowd.setAction(hit.index, isGreeting ? 'type' : 'wave').setHighlight(hit.index, isGreeting ? 0 : 0.8)
    crowd.setLookAt(hit.index, isGreeting ? null : camera.position)
    loop.invalidate()
  })
  window.demo = { ready: true, party, renderer, camera, loop, dispose() { loop.dispose(); controls.dispose(); removeEventListener('resize', onResize); party.dispose(); renderer.dispose() } }
}

try { start() } catch (error) {
  console.error(error)
  const box = $('problem')
  box.hidden = false
  box.textContent = 'This page needs WebGL 2, which this browser did not provide.'
}
