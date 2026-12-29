// Built-in three.js materials with the crowd movement added, so lights, shadows, fog and environment maps just work.
import { Color, MeshDepthMaterial, MeshLambertMaterial, MeshStandardMaterial, RGBADepthPacking, ShaderMaterial, UniformsLib, UniformsUtils } from 'three'
import { CROWD_VERTEX, PART_VERTEX, SURFACE_VERTEX, SURFACE_VERTEX_PARS, crowdDefines } from './shader.js'

const replaceOnce = (source, find, put) => {
  if (!source.includes(find)) throw new Error(`crowd-3d: this three.js version has no "${find}" in its shader. Check the supported versions in the README.`)
  return source.replace(find, () => put)
}

const HEAD = '#include <common>'

function addMovement(shader, rig, uniforms, pars = '', surface = '') {
  Object.assign(shader.uniforms, uniforms)
  let v = replaceOnce(shader.vertexShader, HEAD, `${HEAD}\n${crowdDefines(rig)}${CROWD_VERTEX}${PART_VERTEX}${pars}`)
  v = replaceOnce(v, 'void main() {', `void main() {\ncrowdSolve();\n${surface}`)
  if (surface) v = replaceOnce(v, '#include <beginnormal_vertex>', 'vec3 objectNormal = toWorld(gNormal);')
  shader.vertexShader = replaceOnce(v, '#include <begin_vertex>', 'vec3 transformed = gOrigin;')
}

export function createSurfaceMaterial(kind, rig, uniforms) {
  const material = kind === 'lambert' ? new MeshLambertMaterial() : new MeshStandardMaterial({ metalness: 0, roughness: 1 })
  material.onBeforeCompile = (shader) => {
    addMovement(shader, rig, uniforms, SURFACE_VERTEX_PARS, SURFACE_VERTEX)
    let s = replaceOnce(shader.fragmentShader, HEAD, `${HEAD}\nvarying vec3 vCrowdColor;\nvarying vec3 vCrowdGlow;\nvarying float vCrowdRough;`)
    s = replaceOnce(s, '#include <color_fragment>', 'diffuseColor.rgb *= vCrowdColor;')
    s = replaceOnce(s, '#include <emissivemap_fragment>', 'totalEmissiveRadiance += vCrowdGlow;')
    if (kind !== 'lambert') s = replaceOnce(s, '#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * vCrowdRough;')
    shader.fragmentShader = s
  }
  material.customProgramCacheKey = () => `crowd-3d:${kind}:${JSON.stringify(rig)}`
  return material
}

export function createDepthMaterial(rig, uniforms) {
  const material = new MeshDepthMaterial({ depthPacking: RGBADepthPacking })
  material.onBeforeCompile = (shader) => addMovement(shader, rig, uniforms)
  material.customProgramCacheKey = () => `crowd-3d:depth:${JSON.stringify(rig)}`
  return material
}

const SOFT_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uStrength;
varying vec2 vSpot;
varying float vFade;
#include <common>
#include <fog_pars_fragment>
void main() {
  #ifdef SOFT_BOX
    vec2 q = smoothstep(vec2(1.), vec2(.35), abs(vSpot));
    float a = q.x * q.y;
  #else
    float a = smoothstep(1., .05, length(vSpot));
    a *= a;
  #endif
  a *= uStrength * vFade;
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      a *= exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      a *= 1. - smoothstep(fogNear, fogFar, vFogDepth);
    #endif
  #endif
  gl_FragColor = vec4(uColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

const softMaterial = (vertexShader, uniforms, { color, strength, defines = {} }) => new ShaderMaterial({
  uniforms: { ...UniformsUtils.clone(UniformsLib.fog), ...uniforms, uColor: { value: new Color(color) }, uStrength: { value: strength } },
  vertexShader, fragmentShader: SOFT_FRAGMENT, defines, fog: true, transparent: true, depthWrite: false,
  polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
})

/** Soft dark spot under each character. It follows the hips and fades when the feet leave the ground. */
export function createContactMaterial(rig, uniforms, options) {
  return softMaterial(/* glsl */ `
    #include <common>
    #include <fog_pars_vertex>
    varying vec2 vSpot;
    varying float vFade;
    ${crowdDefines(rig)}${CROWD_VERTEX}
    void main() {
      Pose p = crowdPose();
      float lift = max(min(p.footL.y, p.footR.y) - ANKLE, 0.);
      vSpot = position.xz;
      vFade = 1. / (1. + lift * 14.);
      vec3 middle = vec3(p.hip.x, 0., (p.hip.z + (p.footL.z + p.footR.z) * .5) * .5);
      vec3 transformed = gRoot + toWorld(middle + position * vec3(SHW * 1.9, 0., SHW * 1.7) * (1. + lift * 2.)) * gScale + vec3(0., .004, 0.);
      vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`, uniforms, options)
}

/** The same soft spot for things that do not move, as a rounded box under an InstancedMesh. */
export function createPropShadowMaterial(options) {
  return softMaterial(/* glsl */ `
    #include <common>
    #include <fog_pars_vertex>
    varying vec2 vSpot;
    varying float vFade;
    void main() {
      vSpot = uv * 2. - 1.;
      vFade = 1.;
      vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`, {}, { ...options, defines: { SOFT_BOX: '' } })
}
