// The movement. One block of GLSL is shared by the coloured pass, the shadow pass and the contact shadows,
// so all three always agree on the pose.
import { WALK_CADENCE, WALK_STANCE } from './state.js'

const f = (v) => { const s = String(Number(v.toFixed(5))); return /[.e]/.test(s) ? s : `${s}.0` }
const v3 = (a) => `vec3(${a.map(f).join(', ')})`

/** Part numbers written into the `aPart` attribute. */
export const PART = Object.freeze({ torso: 0, head: 1, armL: 2, armR: 3, handL: 4, handR: 5, legL: 6, legR: 7, shinL: 8, shinR: 9, footL: 10, footR: 11 })

/** How far the hips sink while walking, as a part of their height, so that a full stride stays in reach. */
export const WALK_DROP = 0.065

export function crowdDefines(rig) {
  return /* glsl */ `
#define HIP ${f(rig.hipY)}
#define HIPW ${f(rig.hipW)}
#define SHY ${f(rig.shoulderY)}
#define SHW ${f(rig.shoulderW)}
#define NECK ${f(rig.neckY)}
#define UPARM ${f(rig.upperArm)}
#define FOREARM ${f(rig.foreArm)}
#define THIGH ${f(rig.thigh)}
#define SHIN ${f(rig.shin)}
#define ANKLE ${f(rig.ankle)}
#define STRIDE ${f(rig.stride)}
#define SEATY ${f(rig.seatY)}
#define SEATZ ${f(rig.seatZ)}
#define SEATFOOT ${f(rig.seatFootZ)}
#define KEYS ${v3(rig.keys)}
#define CHEER ${v3(rig.cheer)}
#define WAVE ${v3(rig.wave)}
#define EYEY ${f(rig.eyeY)}
#define EYEX ${f(rig.eyeX)}
#define CADENCE ${f(WALK_CADENCE)}
#define STANCE ${f(WALK_STANCE)}
#define DROP ${f(WALK_DROP)}
`
}

export const CROWD_VERTEX = /* glsl */ `
uniform highp sampler2D uPositions;
uniform highp sampler2D uState;
uniform float uTime;
uniform float uMotion; // 1 moving, 0 still (reduced motion)
attribute float aId;

struct Pose { vec3 hip, torso, head, handL, handR, footL, footR; vec2 toe; };

mat3 turn(vec3 e) { // yaw, then pitch, then roll
  float cx = cos(e.x), sx = sin(e.x), cy = cos(e.y), sy = sin(e.y), cz = cos(e.z), sz = sin(e.z);
  return mat3(cy, 0., -sy, 0., 1., 0., sy, 0., cy) * mat3(1., 0., 0., 0., cx, sx, 0., -sx, cx) * mat3(cz, sz, 0., -sz, cz, 0., 0., 0., 1.);
}

// elbow or knee position; pulls the target back into reach when it is too far away
vec3 bend(vec3 root, inout vec3 tip, float a, float b, vec3 pole) {
  vec3 d = tip - root;
  float len = max(length(d), 1e-4);
  vec3 n = d / len;
  len = clamp(len, abs(a - b) + .02, (a + b) * .998);
  tip = root + n * len;
  float along = (a * a - b * b + len * len) / (2. * len);
  float off = sqrt(max(a * a - along * along, 0.));
  vec3 q = pole - n * dot(pole, n);
  return root + n * along + q / max(length(q), 1e-4) * off;
}
mat3 bone(vec3 top, vec3 end, vec3 pole) {
  vec3 y = normalize(top - end);
  vec3 z = pole - y * dot(pole, y);
  z /= max(length(z), 1e-4);
  return mat3(cross(y, z), y, z);
}

vec3 stepFoot(float u, float side) { // foot path over one walk cycle
  u = fract(u);
  float on = clamp(u / STANCE, 0., 1.), off = clamp((u - STANCE) / (1. - STANCE), 0., 1.);
  float z = u < STANCE ? mix(.5, -.5, on) : mix(-.5, .5, off * off * (3. - 2. * off));
  return vec3(side * HIPW * .8, ANKLE + sin(off * 3.14159) * STRIDE * .3 * uMotion, z * STRIDE * uMotion);
}

Pose standing() {
  Pose p;
  p.hip = vec3(0., HIP, 0.);
  p.torso = p.head = vec3(0.);
  float y = HIP + SHY - (UPARM + FOREARM) * .93;
  p.handL = vec3(SHW * 1.42, y, .05);
  p.handR = vec3(-SHW * 1.42, y, .05);
  p.footL = vec3(HIPW, ANKLE, 0.);
  p.footR = vec3(-HIPW, ANKLE, 0.);
  p.toe = vec2(0.);
  return p;
}

Pose idlePose(float c, float seed) {
  Pose p = standing();
  float breath = sin(c * 1.9) * uMotion, sway = sin(c * .7 + seed * 6.3) * uMotion;
  p.hip += vec3(sway * .012, breath * .003 - .004, 0.);
  p.torso = vec3(.02 + breath * .012, sway * .07, -sway * .025);
  p.head = vec3(breath * .02, sin(c * .43 + seed * 9.) * .3 * uMotion, sway * .05);
  p.handL += vec3(sway * .012 + .004, breath * .005, 0.);
  p.handR += vec3(sway * .012 - .004, breath * .005, 0.);
  return p;
}

Pose walkPose(float c) {
  Pose p = standing();
  float u = c * CADENCE, s = sin(u * 6.28318), bob = cos(u * 12.56637);
  p.footL = stepFoot(u + STANCE * .5, 1.);
  p.footR = stepFoot(u + STANCE * .5 + .5, -1.);
  p.toe = vec2(max(-p.footL.z, 0.), max(-p.footR.z, 0.)) * 1.6 / STRIDE * .5;
  p.hip += vec3(cos(u * 6.28318) * .012, -HIP * DROP + bob * .008, 0.) * uMotion;
  p.torso = vec3(.07, s * .1, cos(u * 6.28318) * -.03) * uMotion;
  p.head = vec3(-.02, -s * .05, 0.) * uMotion;
  float swing = s * (UPARM + FOREARM) * .5 * uMotion;
  p.handL += vec3(-.01, abs(swing) * .3 + .02, swing);
  p.handR += vec3(.01, abs(swing) * .3 + .02, -swing);
  return p;
}

Pose typePose(float c, float seed) {
  Pose p = standing();
  float busy = smoothstep(-.55, .1, sin(c * .8 + seed * 6.3)) * uMotion; // bursts of typing with short rests
  float l = sin(c * 15. + seed * 3.), r = sin(c * 13.3 + 1.7);
  p.hip = vec3(0., SEATY, SEATZ);
  p.torso = vec3(.2 + sin(c * 1.3) * .012 * uMotion, sin(c * .5 + seed * 5.) * .05 * uMotion, 0.);
  p.head = vec3(.13 + l * .012 * busy, sin(c * .37 + seed * 20.) * .16 * uMotion, sin(c * .6 + seed * 4.) * .04 * uMotion);
  p.handL = KEYS + vec3(sin(c * 2.9) * .02 * busy, max(l, 0.) * .022 * busy, r * .008 * busy);
  p.handR = KEYS * vec3(-1., 1., 1.) + vec3(sin(c * 2.3 + 2.) * .02 * busy, max(r, 0.) * .022 * busy, l * .008 * busy);
  p.footL = vec3(HIPW, ANKLE, SEATFOOT);
  p.footR = vec3(-HIPW, ANKLE, SEATFOOT);
  return p;
}

Pose cheerPose(float c, float seed) {
  Pose p = standing();
  float beat = c * 1.55, jump = abs(sin(beat * 3.14159)) * uMotion;
  float power = .07 + seed * .07, hop = jump * power, land = pow(1. - jump, 3.) * .035 * uMotion;
  float swing = sin(beat * 3.14159) * uMotion;
  p.hip += vec3(0., hop - land, 0.);
  p.footL.y += hop * .92;
  p.footR.y += hop * .92;
  p.toe = vec2(jump * .45);
  p.torso = vec3(-.06 + land, swing * .16, swing * .07);
  p.head = vec3(-.16, swing * -.1, swing * .1);
  vec3 up = vec3(0., p.hip.y + SHY, 0.);
  float pump = sin(beat * 6.28318 + seed * 2.) * .035 * uMotion;
  float fist = step(.6, seed); // some pump one arm, the rest throw up both
  p.handL = up + CHEER + vec3(swing * .05, pump, 0.);
  p.handR = up + CHEER * vec3(-1., 1., 1.) + vec3(swing * .05, mix(pump, -pump * 1.5 - .035, fist), 0.);
  return p;
}

Pose wavePose(float c, float seed) {
  Pose p = idlePose(c, seed);
  float s = sin(c * 7.5) * uMotion;
  p.handR = vec3(0., p.hip.y + SHY, 0.) + WAVE * vec3(-1., 1., 1.) + vec3(s * .075, -abs(s) * .02, 0.);
  p.torso += vec3(-.02, -.06, .05);
  p.head = vec3(-.05, -.08, -.1 + s * .02);
  return p;
}

void mixIn(inout Pose p, Pose q, float w) {
  p.hip += q.hip * w; p.torso += q.torso * w; p.head += q.head * w;
  p.handL += q.handL * w; p.handR += q.handR * w; p.footL += q.footL * w; p.footR += q.footR * w; p.toe += q.toe * w;
}

float gScale, gRotation, gHighlight, gSeed, gCycle;
vec3 gRoot, gTeam;
vec4 gWeights;

vec4 stateTexel(int k) { return texelFetch(uState, ivec2(k, int(aId + .5)), 0); }
float ease(float start, float len) { return len <= 0. ? step(start, uTime) : smoothstep(0., 1., clamp((uTime - start) / len, 0., 1.)); }

Pose crowdPose() {
  vec4 place = texelFetch(uPositions, ivec2(0, int(aId + .5)), 0), clock = stateTexel(2), colour = stateTexel(3), look = stateTexel(6);
  gRoot = place.xyz; gRotation = place.w; gTeam = colour.rgb; gScale = colour.a; gHighlight = look.a; gSeed = look.z;
  gWeights = mix(stateTexel(0), stateTexel(1), ease(clock.x, clock.y));
  gCycle = clock.z + uTime * clock.w;
  Pose p;
  p.hip = p.torso = p.head = p.handL = p.handR = p.footL = p.footR = vec3(0.);
  p.toe = vec2(0.);
  float idle = 1. - dot(gWeights, vec4(1.));
  if (idle > .001) mixIn(p, idlePose(gCycle, gSeed), idle);
  if (gWeights.x > .001) mixIn(p, walkPose(gCycle), gWeights.x);
  if (gWeights.y > .001) mixIn(p, typePose(gCycle, gSeed), gWeights.y);
  if (gWeights.z > .001) mixIn(p, cheerPose(gCycle, gSeed), gWeights.z);
  if (gWeights.w > .001) mixIn(p, wavePose(gCycle, gSeed), gWeights.w);

  vec4 target = mix(stateTexel(4), stateTexel(5), ease(look.x, look.y));
  if (target.w > .001) {
    vec3 d = (target.xyz - gRoot) / gScale;
    float c = cos(gRotation), s = sin(gRotation);
    d = vec3(d.x * c - d.z * s, d.y, d.x * s + d.z * c) - p.hip - vec3(0., NECK + .12, 0.);
    float yaw = atan(d.x, d.z), pitch = -atan(d.y, length(d.xz) + 1e-4);
    float w = target.w * (1. - smoothstep(1.9, 2.8, abs(yaw))); // nobody turns their head right round
    p.head = mix(p.head, vec3(clamp(pitch, -.6, .45), clamp(yaw, -1.15, 1.15), p.head.z * .5), w);
    p.torso.y += clamp(yaw, -1., 1.) * .22 * w;
  }
  return p;
}
vec3 toWorld(vec3 v) { float c = cos(gRotation), s = sin(gRotation); return vec3(v.x * c + v.z * s, v.y, v.z * c - v.x * s); }
`

export const PART_VERTEX = /* glsl */ `
attribute float aPart;
attribute vec4 aSurface; // team colour amount, glow, eye, roughness
mat3 gBasis; vec3 gOrigin, gLocal, gNormal;

void crowdSolve() {
  Pose p = crowdPose();
  int part = int(aPart + .5);
  float side = (part & 1) == 0 ? 1. : -1.; // even parts are on the left
  vec3 v = position;
  mat3 body = turn(p.torso), m = body;
  vec3 at = p.hip;
  if (part == 1) {
    at = p.hip + body * vec3(0., NECK, 0.);
    m = turn(p.head + vec3(p.torso.x * .25, 0., p.torso.z * .4));
    if (aSurface.z > .5) { // eyes: blink, and curve into a smile when cheering or waving
      float blink = 1. - smoothstep(.0, .06, abs(fract(gCycle * .21 + gSeed) - .5));
      float x = (abs(v.x) - EYEX);
      float happy = clamp(gWeights.z + gWeights.w, 0., 1.);
      v.y = mix(v.y, EYEY, blink * .9 * uMotion * (1. - happy));
      v.y = mix(v.y, EYEY + .022 + (v.y - EYEY) * .34 - x * x * 26., happy);
    }
  } else if (part >= 2 && part <= 5) {
    vec3 root = p.hip + body * vec3(side * SHW, SHY, 0.), tip = (part & 1) == 0 ? p.handL : p.handR;
    vec3 pole = vec3(side * .9, -.55, -.6);
    vec3 elbow = bend(root, tip, UPARM, FOREARM, pole);
    if (part < 4) { at = root; m = bone(root, elbow, pole); } else { at = elbow; m = bone(elbow, tip, pole); }
  } else if (part >= 6) {
    vec3 root = p.hip + vec3(side * HIPW, 0., 0.), tip = (part & 1) == 0 ? p.footL : p.footR;
    vec3 pole = vec3(side * .15, .1, 1.);
    vec3 knee = bend(root, tip, THIGH, SHIN, pole);
    if (part < 8) { at = root; m = bone(root, knee, pole); }
    else if (part < 10) { at = knee; m = bone(knee, tip, pole); }
    else { at = tip; m = turn(vec3((part & 1) == 0 ? p.toe.x : p.toe.y, side * .12, 0.)); }
  }
  gLocal = at + m * v;
  gNormal = m * normal;
  gOrigin = gRoot + toWorld(gLocal) * gScale;
}
`

export const SURFACE_VERTEX_PARS = /* glsl */ `
attribute vec3 aColor;
uniform vec3 uScreenLight;
varying vec3 vCrowdColor;
varying vec3 vCrowdGlow;
varying float vCrowdRough;
`

export const SURFACE_VERTEX = /* glsl */ `
vCrowdColor = mix(aColor, aColor * gTeam, aSurface.x);
vCrowdRough = aSurface.w;
vCrowdGlow = vCrowdColor * aSurface.y + gTeam * gHighlight * (.06 + .4 * smoothstep(-.1, 1., gNormal.y));
// light from the screen on whoever sits in front of it
float facing = max(dot(gNormal, normalize(vec3(0., -.35, 1.))), 0.);
vCrowdGlow += uScreenLight * vCrowdColor * facing * gWeights.y * smoothstep(.2, .45, gLocal.y);
`
