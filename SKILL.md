---
name: crowd-3d
description: Put hundreds of moving characters into a three.js scene in a handful of draw calls, with a triangle budget for phones. An ES module with a small rounded robot and a plain faceless person built in code, five actions done in the vertex shader (idle, walk, type at a desk, cheer, wave), smooth changes between them, team colours, heads that look at a point, layouts (desk rows, grid, ring, path, scatter with minimum spacing), detail levels, tap picking, a quality tier per device with a stated triangle budget, reduced motion, pausing when hidden and full clean-up, plus a script that measures draw calls, triangles and frame times. Use whenever the user wants a crowd, audience, office full of workers, fans in a stadium, people walking, an army of robots or many animated characters in three.js or WebGL, says instanced characters, instancing animation or "my scene with many characters is slow", or wants draw calls and triangles of a WebGL page measured.
---

# crowd-3d

One `Crowd` draws every character with instancing: one mesh per detail level (3) and one for contact shadows. The pose is worked out in the vertex shader from a few numbers per character, so the CPU only does work when something changes, plus a small detail-level pass each frame.

Skill folder: `$C` below. `$C/crowd-3d help` lists the commands. Every option of every function: `references/api.md`.

## Workflow

1. **Check**: `$C/check_env.sh`. First time: `npm install --prefix $C`.
2. **Decide with the user**: how many characters, where they stand, what they do, what changes (scroll, click, time), and whether phones matter. If the project has no three.js yet, start from a page: `$C/crowd-3d new <folder>`. If it has three.js 0.170 or newer: `$C/crowd-3d add <folder>` copies the module to `<folder>/crowd-3d`.
3. **Pick the tier before the layout**, because it sets the crowd size:
   ```js
   import { Crowd, chooseTier, createDesks, createLoop, crowdSizeFor, deskLayout, getTier, readDevice } from './crowd-3d/index.js'

   const tier = getTier(chooseTier(readDevice(window, renderer.getContext())))
   const placements = deskLayout({ count: crowdSizeFor(400, tier), blocksAcross: 4 })
   const teams = [0xff5d48, 0xffb020, 0x0fb5a2, 0x3d79ff]
   const colors = (i, p) => teams[p.block % teams.length]

   const crowd = new Crowd({ placements, colors, quality: tier, action: 'type', seed: 'office' })
   const desks = createDesks(placements, { colors, detail: tier.deskDetail, material: tier.material })
   scene.add(crowd, desks)
   ```
4. **Run it** with `createLoop`, which pauses off screen and in hidden tabs, handles reduced motion and lowers quality when frames are slow:
   ```js
   const loop = createLoop({
     element: canvas, tier: tier.name,
     onReducedMotion: (on) => crowd.setReducedMotion(on),
     onQuality: ({ tier, scale }) => { crowd.setQuality(tier); setPixelRatio(scale) },
     frame(time) { crowd.update(time, camera); renderer.render(scene, camera) },
   })
   ```
   In an existing loop, call `crowd.update(seconds, camera)` before each render. Time must not run backwards.
5. **Make things happen**:
   ```js
   crowd.setAction('all', 'cheer', { duration: 0.5, delay: (i) => distanceFromStage(i) * 0.08 }) // a wave through the room
   crowd.setLookAt([3, 4], { x: 0, y: 1, z: 5 })
   const hit = crowd.pick(raycaster)          // { index, distance, exact } or null
   ```
6. **Light it**: one directional light with shadows, a hemisphere light, a fog colour equal to the background. `examples/desk-party/scene.js` is a full example, with evening and party lighting.
7. **Look at it**: take screenshots at desktop (1440x900) and phone (390x844) size and Read them. Check that nobody stands inside furniture, faces are visible, colours separate from the floor, and the front row is not cut off. Fix and look again.
8. **Measure**: `$C/crowd-3d measure --url http://localhost:5173`. It counts draw calls and triangles in a real browser, shadows included, on any WebGL page.
9. **Clean up** when the page or component goes away: `loop.dispose(); crowd.dispose(); desks.dispose()`. In React, do this in the effect's return.

## Rules that keep it fast

- One crowd per character type, not per team. Colour is per character.
- Shadows draw every level again. On phones the low tier turns the shadow map off and keeps the contact shadows.
- `setAction` and `setLookAt` upload the state texture once per frame however many characters change. Calling them each frame for a pointer-follow effect is fine; doing it with a `duration` each frame is not, because the change restarts.
- The budget covers characters only. Desks add 580 triangles each (178 at detail 0). Count the whole scene with `measure`.
- `crowd.stats().overBudget` is true when even the lowest detail does not fit: use fewer characters.

## Reporting back

- Give draw calls and triangles from `measure`, and say which browser and renderer drew them.
- Never present frame times from a CPU renderer (SwiftShader, llvmpipe) as phone performance. `measure` prints a line when that is the case. Ask the user to open the page on a real phone.
- Tier limits are design targets, not measurements of particular phones. Say so if asked.

## Troubleshooting

- **Nothing is drawn**: `crowd.update(time, camera)` was not called, or was called without a camera.
- **Characters slide while walking**: move them with `createWalkers`, or at `crowd.walkingSpeed(i)` metres per second.
- **A tap picks someone behind a wall**: `pick` only knows characters. Compare `hit.distance` with your own raycast.
- **Seated characters float**: `type` sits on a stool. Use `createDesks` with the same placements, or your own seat 0.23 m high for scale 1.
- **`has no "#include ..."` error**: this three.js version changed its shaders. Tested with 0.170 and 0.188.
- **WebGPURenderer**: not supported. It needs WebGLRenderer.
- **A rigged GLB**: not supported. For your own character, build parts with `PartBuilder` (see `references/api.md`).
- **Bands or dots in the shadows**: raise `light.shadow.normalBias` to about 0.035.
