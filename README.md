<p align="center"><img src="docs/desk-party.webp" width="640" height="360" alt="Hundreds of small robots in six team colours type at their desks in the evening, then the lights come up and a cheer spreads from the front row to the back"></p>

# crowd-3d

[![test](https://github.com/VinVirtual/crowd-3d/actions/workflows/test.yml/badge.svg)](https://github.com/VinVirtual/crowd-3d/actions/workflows/test.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Hundreds of moving characters in a [three.js](https://threejs.org) scene, in a handful of draw calls, with a budget for phones.

It is one ES module with three.js as its only dependency, packaged as a [Claude Code](https://claude.com/claude-code) skill (`SKILL.md` tells the assistant how to use it). It works by hand too.

The example: [film](examples/desk-party/desk-party.mp4) (13 seconds, silent), [still](examples/desk-party/still.jpg), [page source](examples/desk-party/). 481 robots work in the evening, then the lights come up and a cheer spreads through the room.

```js
import { Crowd, deskLayout, createDesks } from './crowd-3d/index.js'

const placements = deskLayout({ count: 300, blocksAcross: 4 })
const crowd = new Crowd({ placements, character: 'robot', action: 'type', colors: [0xff5d48, 0x3d79ff] })
scene.add(crowd, createDesks(placements))

// every frame
crowd.update(seconds, camera)

// any time
crowd.setAction('all', 'cheer', { delay: (i) => i * 0.01 })
```

## What you get

- **Two characters made in code**: a small rounded robot and a plain person with no face. You can build your own from the same parts.
- **Five actions**: idle, walk, type at a desk, cheer, wave. Each character has its own action, phase, speed, size and team colour, and can turn its head to a point.
- **Smooth changes**: a change starts from the pose on screen, also when it interrupts another one. A delay per character sends a wave through the crowd.
- **Layouts**: desk rows in blocks (straight or curved), grid, ring, along a path, and scattered with a minimum spacing. All seeded, so the same seed gives the same crowd.
- **Detail levels and a budget**: three levels by distance. When a view would go over the tier's triangle budget, the furthest characters lose detail first.
- **Picking**: find the character under a tap, with some help for small far ones.
- **Good manners**: it can pause off screen and in hidden tabs, hold still for people who ask for reduced motion, lower its quality when frames are slow, and free everything on `dispose()`.
- **Desks, contact shadows, walkers** that move at the speed of their feet.
- **A measuring script** for draw calls, triangles and frame times that works on any WebGL page.

<p align="center"><img src="docs/plaza.jpg" width="960" height="540" alt="Robots and people in five colours standing, typing, cheering and waving, while others walk round them"></p>

## How it works

1. **State**: every character is 8 small texels: position, action weights before and after, timing, colour, look-at point. They change only when you ask for something.
2. **Pose**: the vertex shader reads those texels and works out the pose: hips, back, head, hands and feet. Two-bone inverse kinematics finds the elbows and knees, so feet stay planted when a robot sits down or stands up. The body is twelve rigid parts; there is no skeleton and no animation file.
3. **Levels**: once a frame, plain JavaScript checks who is in view and how far away, and sorts characters into three instanced meshes.
4. **Light**: the movement is added to three.js's own Lambert or Standard material, and to its shadow pass, so your lights, shadow maps, fog and environment map work as usual.

## Measured

The desk party page, by `crowd-3d measure` in headless Chrome on 29 December 2026 ([full report](docs/measured.json)). Draw calls and triangles are for the whole page: characters, desks, floor, lamps, sky and the shadow pass.

| View | Size | Characters | Draw calls | Triangles | Character triangles / budget |
|---|---|---|---|---|---|
| Desktop, high tier | 1440x900 | 481 | 17 | 1,241,638 | 331,762 / 450,000 |
| Phone size, medium tier | 390x844 | 289 | 15 | 294,718 | 88,558 / 160,000 |
| Phone size, low tier | 390x844 | 145 | 11 | 92,020 | 57,814 / 60,000 |

The crowd itself is at most 4 of those draw calls, or 7 with a shadow map.

**Frame times: no useful figure yet.** The machine used has no graphics card, so Chrome drew on a CPU that was also busy with other work. The middle frame took 8,833 ms, 2,100 ms and 167 ms for the three rows. That says little about any phone or graphics card. Run `crowd-3d measure --gpu` on yours. The JavaScript side is small: `crowd.update` took 0.07 ms (middle of 600 frames, moving camera) for 480 characters in Node.js on the same machine.

## Limits

- **Not tested on a real phone.** The tier limits are design targets. The numbers above come from phone-sized windows in desktop Chrome. Open your page on real phones before you rely on it.
- **Rigid parts only.** Joints are balls and tubes, not skin. Close up, characters look like toys, which is the intent.
- **No GLB import.** Turning a rigged GLB clip into a baked animation texture was left out: it was not built or tested here. Characters are made with `PartBuilder`.
- **No fingers, no faces** beyond the robot's blinking and smiling eyes. Five actions; adding one means editing the shader.
- **No avoidance.** Walkers follow a path at one pace. They do not steer round each other or anything else.
- **Detail changes pop.** There is no cross-fade between levels. A small margin stops characters on a boundary from flickering.
- **Picking knows only characters**, as upright capsules. It ignores walls and furniture, and raised arms.
- **The budget covers characters**, not desks or the rest of your scene, and shadow maps draw characters a second time.
- **WebGL 2 with `WebGLRenderer` only.** Not `WebGPURenderer`. Shadows from point lights do not follow the poses.
- At most 4,096 characters per crowd.
- Tested on Linux with Chrome, with three.js 0.170 and 0.188. Not tested in Safari or Firefox.

## Install

```bash
git clone https://github.com/VinVirtual/crowd-3d ~/.claude/skills/crowd-3d
npm install --prefix ~/.claude/skills/crowd-3d
~/.claude/skills/crowd-3d/check_env.sh
```

| Needed | Why | Licence |
|---|---|---|
| Node.js 20 or newer | the scripts | MIT |
| three.js 0.170 or newer | your page and the examples | MIT |
| playwright-core and Chrome or Chromium | measuring, stills, film, browser checks | Apache-2.0; Chrome is freeware, Chromium BSD-3-Clause and others |
| ffmpeg | only for `film` | LGPL or GPL, depending on the build |

The module itself needs only three.js.

## Quick start

```bash
C=~/.claude/skills/crowd-3d
$C/crowd-3d serve                 # the examples: /examples/desk-party/ and /examples/plaza/
$C/crowd-3d new my-crowd          # the desk party as your own page, with three.js inside; any static host will do
$C/crowd-3d serve my-crowd
$C/crowd-3d add src/lib           # only the module, for a project that already has three.js
$C/crowd-3d measure --url http://localhost:5173
```

Every option of every function is in [`references/api.md`](references/api.md). The smallest complete page is [`examples/plaza/main.js`](examples/plaza/main.js).

## Commands

```
check                      look for three.js, Playwright, a browser and ffmpeg
new <folder>               a page that runs from any static server   [--example desk-party|plaza]
add <folder>               copy the module into <folder>/crowd-3d
serve [folder]             local web server on 127.0.0.1   [--port N]
measure                    draw calls, triangles, frame times   [--url URL] [--seconds 10] [--out FILE] [--gpu]
stills <seconds...>        single frames of an example film   [--out DIR] [--size 1280x720] [--example NAME]
film                       the example film as an MP4   [--out FILE] [--size 1280x720] [--fps 30] [--crf 20]
test                       unit tests, then browser checks   [--no-browser]
```

`new` and `add` never write over existing files. The local server answers only on 127.0.0.1 and only with files inside its folder.

`measure` and `film` use Chrome's CPU renderer, so they run the same way on any machine. `measure --gpu` lets Chrome use the graphics card.

## Tests

`npm test` runs 81 unit tests: layouts and spacing, seeded randomness, detail levels and budgets, the device guess, state changes, picking maths, character geometry, the loop, the scripts and their safety checks. `npm run test:browser` runs 23 checks in headless Chrome: both characters on both materials, every action, changes that must not jump, picking against the drawn pixels, draw calls, clean-up and pausing.

## Licence

MIT, see [`LICENSE`](LICENSE). Everything in the pictures is made by the code here; see [`ASSETS.md`](ASSETS.md).
