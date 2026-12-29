# crowd-3d reference

Units are metres, seconds and radians. Rotation 0 faces +z. The built-in characters are about 1.1 m tall at scale 1.

`who` is an index, a list of indexes, a test `(index) => boolean`, or `'all'`.

## `new Crowd(options)`

A three.js `Group`. Add it to a scene; move, turn or scale it as usual.

| Option | Default | |
|---|---|---|
| `placements` | required | one `{ x, z, y?, rotation?, scale? }` per character, up to 4096 |
| `character` | `'robot'` | `'robot'`, `'person'`, or `{ rig, build(level) }` |
| `quality` | `'medium'` | tier name, or an object of tier fields to override |
| `colors` | white | a list to repeat, or `(index, placement) => colour` |
| `action` | `'idle'` | `'idle'`, `'walk'`, `'type'`, `'cheer'`, `'wave'`, or `(index, placement) => action` |
| `seed` | `1` | same seed, same crowd |
| `scale` | `1` | for placements without their own |
| `shadows` | `true` | cast and receive shadow maps |
| `contactShadows` | `true` | soft spots under the feet, one extra draw call |
| `contactColor`, `contactStrength` | dark, `0.5` | |
| `screenLight` | black | colour that lights the front of anyone typing |

| Method | |
|---|---|
| `update(time, camera)` | call before each render |
| `setAction(who, action, { duration = 0.6, delay = 0 })` | `delay` may be `(index) => seconds`. The change starts from whatever is on screen, also when it interrupts another change |
| `getAction(i)` | |
| `setLookAt(who, point or null, { duration, delay, strength })` | world space. Heads stop at about 65 degrees |
| `setColor(who, colour)`, `setHighlight(who, 0..1)` | |
| `setSpeed(who, speed)`, `setPhase(who, phase)` | no jump on a speed change. Equal phase and speed move in step |
| `setTransform(i, { x, y, z, rotation, scale })`, `getTransform(i)` | |
| `walkingSpeed(i)` | metres per second that match the feet |
| `pick(raycaster, { slop = 0.012 })` | `{ index, distance, exact }` or null. `slop` widens targets by that many metres per metre away. Characters outside the view are skipped |
| `setQuality(tier)`, `setReducedMotion(boolean)` | |
| `stats()` | characters, visible, per level, triangles, budget, overBudget, drawCalls (main pass) |
| `dispose()` | frees geometry, materials and textures, and leaves the scene |

## Layouts

All return `{ x, y, z, rotation }` with a few extras.

| Function | Options | Extras |
|---|---|---|
| `deskLayout` | `count, blocksAcross 3, desksPerBlock 4, rowsPerBlock 4, spacingX 0.95, spacingZ 1.15, aisleX 0.8, aisleZ 0.8, curve 0, rise 0` | `row, column, block` |
| `gridLayout` | `count, columns, spacingX 1, spacingZ 1, rotation, jitter, seed` | `row, column` |
| `ringLayout` | `count, radius 3, spacing 0.9, ringGap 1, facing 'in' / 'out' / 'around'` | `ring` |
| `scatterLayout` | `count, width, depth, shape 'rect' / 'circle', spacing 0.8, seed, avoid [{ x, z, radius }], facing { x, z }` | may return fewer than `count` when full |
| `pathLayout` | `count, points, closed, spacing, lanes 1, laneGap 0.6` | `distance, lane` |

`createPath(points, { closed })` gives `{ length, at(distance) }`. `smallestGap(placements)` checks a layout.

## Walkers

`createWalkers(crowd, who, points, { closed = true, spacing, lanes = 1, laneGap = 0 })` returns `{ update(delta), shift(metres), pace, path }`. Call `update(delta)` each frame before `crowd.update`. Everyone shares the slowest pace so nobody catches up. Walkers do not avoid each other or anything else. The characters also need the `walk` action.

## Desks

`createDesks(placements, { colors, detail 0 or 1, material 'standard' or 'lambert', wood, metal, seat, scale, shadows, contactStrength })` returns a `Group` with `setScreen(brightness)`, `trianglesPerDesk` and `dispose()`. Two draw calls. Desks are drawn all together, without detail levels.

## Loop

`createLoop({ element, frame(time, delta), tier, onQuality({ tier, scale }), onReducedMotion(isReduced) })` returns `{ time, isRunning, isReduced, invalidate(), stop(), start(), dispose() }`.

- Stops while the element is off screen or the tab is hidden. That time does not count.
- With reduced motion it draws one frame, then waits for `invalidate()`. Call that after any change or camera move.
- With `onQuality`, the median of 45 frames is compared with the tier's target. If it is more than 35% over, first the pixel ratio drops (1, 0.85, 0.7), then the tier. It never goes back up.

## Tiers

| | low | medium | high |
|---|---|---|---|
| Characters | 160 | 320 | 800 |
| Character triangles, main pass | 60,000 | 160,000 | 450,000 |
| Near / middle / far change at | 2.5 / 7 m | 4.5 / 13 m | 7 / 20 m |
| Pixel ratio at most | 1.5 | 1.75 | 2 |
| Shadow map | none | 1024 | 2048 |
| Material | Lambert | Standard | Standard |
| Frame target | 33.4 ms | 20 ms | 16.7 ms |

These are design targets. When a view would go over the triangle budget, the furthest characters lose detail first. `chooseTier(readDevice(window, gl))` guesses from memory, cores, touch, data saver and the renderer name; browsers hide or round some of these, so the loop corrects a wrong guess. `crowdSizeFor(wanted, tier)` caps a crowd.

## Your own character

`build(level)` returns geometry for level 0 (near), 1 and 2 (far). Use `PartBuilder`:

```js
import { PART, PartBuilder, ROBOT_RIG, ball, limb, roundedBox } from './crowd-3d/index.js'

function build(level) {
  const b = new PartBuilder(), steps = [3, 2, 1][level], sides = [10, 6, 4][level]
  b.add(PART.torso, ...roundedBox(0.25, 0.26, 0.2, 0.08, steps), { team: 1, at: [0, 0.14, 0] })
  b.add(PART.head, ...ball(0.17, sides + 4, sides), { color: 0xffffff, at: [0, 0.17, 0] })
  for (const side of [0, 1]) { // left, right
    b.add(PART.armL + side, ...limb(ROBOT_RIG.upperArm, 0.035, 0.035, sides, 2))
    b.add(PART.handL + side, ...limb(ROBOT_RIG.foreArm, 0.04, 0.045, sides, 2))
    b.add(PART.legL + side, ...limb(ROBOT_RIG.thigh, 0.045, 0.045, sides, 2))
    b.add(PART.shinL + side, ...limb(ROBOT_RIG.shin, 0.045, 0.05, sides, 2))
    b.add(PART.footL + side, ...roundedBox(0.1, 0.07, 0.16, 0.03, steps - 1), { at: [0, -0.03, 0.02] })
  }
  return b.build()
}
const crowd = new Crowd({ placements, character: { rig: ROBOT_RIG, build } })
```

Each part is modelled around its own joint, limbs hanging down -y, facing +z. Surface options: `color`, `team` (0 to 1, how much of the team colour), `glow`, `eye` (1 for shapes that blink and smile), `rough`, `at`, `shade(y)`. A rig holds the joint sizes; copy `ROBOT_RIG` and change numbers. Keep `thigh + shin + ankle` at least as large as `hipY`.
