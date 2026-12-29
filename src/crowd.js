// The crowd itself: one group holding one instanced mesh per detail level, plus one for contact shadows.
import {
  BufferAttribute, BufferGeometry, Color, DataTexture, DynamicDrawUsage, FloatType, Frustum, Group, InstancedBufferAttribute,
  InstancedBufferGeometry, Matrix4, Mesh, NearestFilter, RGBAFormat, Sphere, Vector3,
} from 'three'
import { getCharacter } from './characters.js'
import { createContactMaterial, createDepthMaterial, createSurfaceMaterial } from './materials.js'
import { pickNearest } from './picking.js'
import { CULLED, assignLevels, getTier } from './quality.js'
import { CrowdState, STATE_TEXELS, walkingSpeed } from './state.js'

const LEVELS = 3
const triangleCount = (geometry) => geometry.index.count / 3

function dataTexture(array, width, height) {
  const t = new DataTexture(array, width, height, RGBAFormat, FloatType)
  t.minFilter = t.magFilter = NearestFilter
  t.generateMipmaps = false
  t.needsUpdate = true
  return t
}

function instanced(base, count) {
  const g = new InstancedBufferGeometry()
  g.setIndex(base.index)
  for (const [name, attribute] of Object.entries(base.attributes)) g.setAttribute(name, attribute)
  g.setAttribute('aId', new InstancedBufferAttribute(new Float32Array(count), 1).setUsage(DynamicDrawUsage))
  g.instanceCount = 0
  return g
}

function spotGeometry() {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1]), 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  return g
}

export class Crowd extends Group {
  /**
   * @param {object} options
   * @param {Array<{x:number,y?:number,z:number,rotation?:number,scale?:number}>} options.placements one per character (see layouts.js)
   * @param {'robot'|'person'|object} [options.character]
   * @param {'low'|'medium'|'high'|object} [options.quality]
   * @param {Array|Function} [options.colors] a list to cycle through, or (index, placement) => colour
   * @param {string|Function} [options.action] starting action, or (index, placement) => action
   */
  constructor({ placements, character = 'robot', quality = 'medium', colors = [0xffffff], action = 'idle', seed = 1, scale = 1, shadows = true, contactShadows = true, contactColor = 0x1a1420, contactStrength = 0.5, screenLight = 0x000000 } = {}) {
    super()
    if (!Array.isArray(placements) || placements.length === 0) throw new TypeError('Crowd needs placements: a list with one { x, z } per character')
    this.name = 'crowd-3d'
    this.character = getCharacter(character)
    this.tier = getTier(quality)
    this.count = placements.length
    this.state = new CrowdState(this.count, { seed })
    this.time = 0
    this.reducedMotion = false
    this.disposed = false
    this.lastPlan = { level: [0, 0, 0], triangles: 0, overBudget: false, visible: 0 }
    placements.forEach((p, i) => {
      this.state.setTransform(i, { x: p.x, y: p.y ?? 0, z: p.z, rotation: p.rotation ?? 0, scale: p.scale ?? scale })
      this.setColor(i, typeof colors === 'function' ? colors(i, p) : colors[i % colors.length])
      this.state.setAction(i, typeof action === 'function' ? action(i, p) : action, { duration: 0 })
    })

    this.positionTexture = dataTexture(this.state.positions, 1, this.count)
    this.stateTexture = dataTexture(this.state.data, STATE_TEXELS, this.count)
    this.uniforms = {
      uPositions: { value: this.positionTexture }, uState: { value: this.stateTexture },
      uTime: { value: 0 }, uMotion: { value: 1 }, uScreenLight: { value: new Color(screenLight) },
    }
    this.materials = {}
    this.depthMaterial = createDepthMaterial(this.character.rig, this.uniforms)
    this.meshes = Array.from({ length: LEVELS }, (_, level) => {
      const mesh = new Mesh(instanced(this.character.build(level), this.count), this.surface(this.tier.material))
      mesh.name = `crowd-3d level ${level}`
      mesh.customDepthMaterial = this.depthMaterial
      mesh.castShadow = mesh.receiveShadow = shadows
      mesh.frustumCulled = false // done per character below
      return mesh
    })
    this.trianglesPerLevel = this.meshes.map((m) => triangleCount(m.geometry))
    this.add(...this.meshes)
    if (contactShadows) {
      this.contact = new Mesh(instanced(spotGeometry(), this.count), createContactMaterial(this.character.rig, this.uniforms, { color: contactColor, strength: contactStrength }))
      this.contact.name = 'crowd-3d contact shadows'
      this.contact.frustumCulled = false
      this.contact.renderOrder = -1
      this.add(this.contact)
    }
    this.levels = new Uint8Array(this.count).fill(CULLED)
    this.nextLevels = new Uint8Array(this.count)
    this.distances = new Float32Array(this.count)
    this.visibleFlags = new Uint8Array(this.count)
    this.scratch = { frustum: new Frustum(), matrix: new Matrix4(), sphere: new Sphere(), eye: new Vector3() }
  }

  surface(kind) {
    this.materials[kind] ??= createSurfaceMaterial(kind, this.character.rig, this.uniforms)
    return this.materials[kind]
  }

  /** Call once per frame before rendering. `time` is in seconds and must not go backwards while changes are running. */
  update(time, camera) {
    if (this.disposed) return
    this.time = time
    this.uniforms.uTime.value = time
    if (this.state.positionsChanged) { this.positionTexture.needsUpdate = true; this.state.positionsChanged = false }
    if (this.state.dataChanged) { this.stateTexture.needsUpdate = true; this.state.dataChanged = false }
    if (camera) this.plan(camera)
  }

  /** Decides who is drawn and in how much detail. */
  plan(camera) {
    const { frustum, matrix, sphere, eye } = this.scratch, { rig } = this.character
    camera.updateMatrixWorld()
    this.updateWorldMatrix(true, false)
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.matrixWorld)
    frustum.setFromProjectionMatrix(matrix, camera.coordinateSystem, camera.reversedDepth ?? false)
    eye.setFromMatrixPosition(camera.matrixWorld)
    this.worldToLocal(eye)
    const p = this.state.positions, d = this.state.data
    for (let i = 0; i < this.count; i++) {
      const o = i * 4, scale = d[i * STATE_TEXELS * 4 + 15]
      sphere.center.set(p[o], p[o + 1] + rig.height * 0.5 * scale, p[o + 2])
      sphere.radius = rig.height * 1.4 * scale // room for raised arms, jumps and shadows that reach into view
      this.visibleFlags[i] = frustum.intersectsSphere(sphere) ? 1 : 0
      this.distances[i] = sphere.center.distanceTo(eye) / scale
    }
    const plan = assignLevels({
      distances: this.distances, visible: this.visibleFlags, previous: this.levels, out: this.nextLevels,
      lodDistance: this.tier.lodDistance, triangles: this.trianglesPerLevel, budget: this.tier.triangles,
    })
    const isSame = this.levels.every((level, i) => level === this.nextLevels[i]);
    [this.levels, this.nextLevels] = [this.nextLevels, this.levels]
    if (isSame) return
    const counts = [0, 0, 0]
    let seen = 0
    for (let i = 0; i < this.count; i++) {
      const level = this.levels[i]
      if (level === CULLED) continue
      this.meshes[level].geometry.attributes.aId.array[counts[level]++] = i
      if (this.contact) this.contact.geometry.attributes.aId.array[seen] = i
      seen++
    }
    this.meshes.forEach((mesh, level) => this.commit(mesh, counts[level]))
    if (this.contact) this.commit(this.contact, seen)
    this.lastPlan = { level: counts, triangles: plan.triangles, overBudget: plan.overBudget, visible: seen }
  }

  commit(mesh, count) {
    mesh.geometry.instanceCount = count
    mesh.geometry.attributes.aId.needsUpdate = true
    mesh.visible = count > 0
  }

  /**
   * Changes what characters do. `who` is an index, a list, a test (index) => boolean, or 'all'.
   * `delay` is seconds, or (index) => seconds: use it to send a wave of movement through the crowd.
   */
  setAction(who, action, { duration = 0.6, delay = 0 } = {}) {
    for (const i of this.state.resolve(who)) {
      this.state.setAction(i, action, this.reducedMotion ? { now: this.time, duration: 0 } : { now: this.time, duration, delay: typeof delay === 'function' ? delay(i) : delay })
    }
    return this
  }
  getAction(i) { return this.state.getAction(this.state.resolve(i)[0]) }

  /** Turns heads towards a point in world space (null lets go). Heads stop at a natural angle. */
  setLookAt(who, point, { duration = 0.5, delay = 0, strength = 1 } = {}) {
    const local = point ? this.worldToLocal(new Vector3(point.x, point.y, point.z)) : null
    for (const i of this.state.resolve(who)) {
      this.state.setLookAt(i, local, this.reducedMotion ? { now: this.time, duration: 0, strength } : { now: this.time, duration, strength, delay: typeof delay === 'function' ? delay(i) : delay })
    }
    return this
  }

  setColor(who, color) {
    const c = new Color(color)
    for (const i of this.state.resolve(who)) this.state.setColor(i, c.r, c.g, c.b)
    return this
  }
  setTransform(i, transform) { this.state.setTransform(this.state.resolve(i)[0], transform); return this }
  getTransform(i) { return this.state.getTransform(this.state.resolve(i)[0]) }
  setSpeed(who, speed) { for (const i of this.state.resolve(who)) this.state.setSpeed(i, speed, this.time); return this }
  setPhase(who, phase) { for (const i of this.state.resolve(who)) this.state.setPhase(i, phase, this.time); return this }
  setHighlight(who, amount = 1) { for (const i of this.state.resolve(who)) this.state.setHighlight(i, amount); return this }

  /** Metres per second at which character `i` walks without its feet sliding. */
  walkingSpeed(i) { return walkingSpeed(this.character.rig.stride, this.state.getSpeed(i), this.getTransform(i).scale) }

  /**
   * The character under a raycaster, or null. Returns { index, distance, exact }.
   * Other objects are not checked: compare `distance` with your own raycast if walls can be in the way.
   */
  pick(raycaster, { slop = 0.012 } = {}) {
    this.updateWorldMatrix(true, false)
    const toLocal = this.matrixWorld.clone().invert()
    const origin = raycaster.ray.origin.clone().applyMatrix4(toLocal)
    const direction = raycaster.ray.direction.clone().transformDirection(toLocal)
    const capsules = Array.from({ length: this.count }, (_, i) => (this.levels[i] === CULLED ? null : this.state.capsule(i, this.character.rig, this.time)))
    const hit = pickNearest(origin, direction, capsules, { slop })
    if (!hit) return null
    const point = origin.addScaledVector(direction, hit.distance).applyMatrix4(this.matrixWorld)
    return { ...hit, distance: point.distanceTo(raycaster.ray.origin) }
  }

  setQuality(quality) {
    this.tier = getTier(quality)
    const material = this.surface(this.tier.material)
    for (const mesh of this.meshes) mesh.material = material
    return this
  }

  /** Still poses that keep their meaning: arms stay up in a cheer, but nothing bounces. Changes happen at once. */
  setReducedMotion(isReduced) {
    this.reducedMotion = Boolean(isReduced)
    this.uniforms.uMotion.value = this.reducedMotion ? 0 : 1
    return this
  }

  /** What the last frame held. `drawCalls` covers the main pass; a shadow light draws the levels once more. */
  stats() {
    const drawn = this.lastPlan.level.filter((n) => n > 0).length
    return {
      characters: this.count, visible: this.lastPlan.visible, perLevel: [...this.lastPlan.level], trianglesPerLevel: [...this.trianglesPerLevel],
      triangles: this.lastPlan.triangles, budget: this.tier.triangles, overBudget: this.lastPlan.overBudget,
      drawCalls: drawn + (this.contact && this.lastPlan.visible > 0 ? 1 : 0), tier: this.tier.name,
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.removeFromParent()
    for (const mesh of [...this.meshes, this.contact].filter(Boolean)) mesh.geometry.dispose()
    for (const material of Object.values(this.materials)) material.dispose()
    this.contact?.material.dispose()
    this.depthMaterial.dispose()
    this.positionTexture.dispose()
    this.stateTexture.dispose()
    this.clear()
  }
}
