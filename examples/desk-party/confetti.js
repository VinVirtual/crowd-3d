// Paper confetti that falls once after each cheer. One draw call; all the movement is in the vertex shader.
import * as THREE from 'three'
import { createRandom } from 'crowd-3d'

export function createConfetti({ count = 700, colors, width = 26, depth = 24, centreZ = -8, top = 9, seed = 5 }) {
  const quad = new THREE.PlaneGeometry(0.085, 0.13), geometry = new THREE.InstancedBufferGeometry()
  geometry.index = quad.index
  geometry.attributes = { ...quad.attributes }
  const random = createRandom(seed), start = new Float32Array(count * 4), tint = new Float32Array(count * 3), c = new THREE.Color()
  for (let i = 0; i < count; i++) {
    start.set([(random() - 0.5) * width, top * (0.75 + random() * 0.6), centreZ + (random() - 0.5) * depth, random()], i * 4)
    c.set(colors[i % colors.length]).toArray(tint, i * 3)
  }
  geometry.setAttribute('aStart', new THREE.InstancedBufferAttribute(start, 4))
  geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3))
  geometry.instanceCount = count
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uAge: { value: -1 }, uLight: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec4 aStart; attribute vec3 aTint;
      uniform float uAge; varying vec3 vTint; varying float vTurn;
      void main() {
        float s = aStart.w, age = max(uAge - s * 1.4, 0.);
        float fall = age * (.95 + s * .8);
        float y = max(aStart.y - fall, .012), landed = step(aStart.y - fall, .012);
        float a = (age * (3. + s * 4.) + s * 40.) * (1. - landed) + landed * s * 40.;
        vec3 axis = normalize(vec3(s - .5, .6, fract(s * 7.) - .5));
        vec3 p = landed > .5 ? vec3(position.x, 0., position.y) : position;
        p = landed > .5 ? p : p * cos(a) + cross(axis, p) * sin(a) + axis * dot(axis, p) * (1. - cos(a));
        p *= smoothstep(0., .25, age) * (1. - smoothstep(11., 13., uAge));
        vec3 at = vec3(aStart.x + sin(min(age, 9.) * 1.6 + s * 30.) * .35, y, aStart.z + cos(min(age, 9.) * 1.2 + s * 20.) * .3);
        vTint = aTint; vTurn = .72 + .28 * abs(cos(a));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(at + p, 1.);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uLight; varying vec3 vTint; varying float vTurn;
      void main() {
        gl_FragColor = vec4(vTint * vTurn * uLight, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.visible = false
  return {
    mesh,
    update(age, light = 1) { mesh.visible = age > 0 && age < 13; material.uniforms.uAge.value = age; material.uniforms.uLight.value = light },
    dispose() { mesh.removeFromParent(); geometry.dispose(); quad.dispose(); material.dispose() },
  }
}
