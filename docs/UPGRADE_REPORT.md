# Athar: upgrade report

Everything here was built on the existing game. The architecture, chapters, checkpoints and saves were kept.

## Phase 1: movement and animation

**Changed**
- Athar's body is now an articulated rig with two-bone IK for arms and legs. The design is the same: hood, eyes, scarf, lantern, proportions.
- A state machine drives twelve states: idle, move, jump, fall, dash, push, hang, climb, mantle, place, pick up, lever. Each has its own blend time and can be interrupted.
- Footstep sounds and planted feet use the same stride data (`src/sim/gait.ts`).
- Jumping at an edge catches it: reach, hang, pull, knee up, stand. Press away to let go.
- The lantern leaves his hand at the moment it touches the ground. While both hands are busy it hangs from his belt.
- The cloak is simulated cloth. The scarf trails separately.

**Measured in the browser**

| Check | Result |
|---|---|
| Palm to block while pushing | 2.2 cm at most |
| Palm to edge while hanging | 5 cm at most |
| Planted foot drift per frame, running | 0.3 mm (body moves 11 cm) |
| Largest movement in one frame while climbing | 9.5 cm |
| Hand to lantern at release | on the handle |

**Limits**
- The takeoff crouch is visual only. A real delay before the jump would make the controls feel late.
- There is no pulling, only pushing.

## Phase 2: shadow construction

Order, over 0.5 seconds: flame pulse, light runs over the stone, the edge is drawn, dust gathers, the ledge is laid in pieces, it locks. The last piece and the collision finish on the same simulation step.

Sound has five layers: low resonance, reversed air, grains, a rising tone and a final impact. Wider shadows sound heavier. Moving shadows grind quietly. Lost shadows fall apart with the reverse.

## Phases 3 and 4: puzzle progression

Difficulty is from 1 to 5. Every puzzle recovers the same way: falling returns you to the last checkpoint, blocks stay where they are, creatures and broken ground reset, and **R** retries at once.

### Tutorial: First Light
| Puzzle | Weakness before | Now | Mechanics | Solution | Difficulty |
|---|---|---|---|---|---|
| Lantern | He started with it | It waits on the ground | Pick up | Stand by it, press E | 1 |
| Ruin | Did not exist | Teaches the ledge grab | Climb | Jump at it and hold toward it | 1 |
| First shadow | Text only | Carving on the wall shows it | Lantern | Use the glowing mark | 1 |
| Shadow pit | Was the last puzzle | Now the middle step | Light distance | Light the stone 2.5 steps away | 2 |
| High wall | Did not exist | Final exam | Lantern, shadow, climb | Stone, shadow, then grab the wall | 2 |

### 1. The Ash Wood
| Puzzle | Weakness before | Now | Mechanics | Solution | Difficulty |
|---|---|---|---|---|---|
| First block | Climbing would have skipped it | Higher terrace, block starts farther back | Push, lantern | Push to the curb, light from behind | 2 |
| Two shadows | Possible to dash past | Wider pit | Two casters, one light | Light three steps behind the block | 3 |
| Backward shadow | Did not exist | Gate opened by a lever above | Push left, reversed light, climb, lever | Push the block left, light it from the right | 4 |

### 2. The Hanging Quarry
| Puzzle | Weakness before | Now | Mechanics | Solution | Difficulty |
|---|---|---|---|---|---|
| Lift, ferry, crossing | None serious | Kept, with chain sounds in time | Moving shadows | Ride and jump | 2 to 3 |
| Crane bridge | Did not exist | You choose where a stone stops | Lever, timing, lantern | Start it, light it, stop it over the pit | 4 |
| Three steps | Did not exist | Vertical climb | Ledge grab | Jump and hold, three times | 2 |

### 3. The Lamp House
| Puzzle | Weakness before | Now | Mechanics | Solution | Difficulty |
|---|---|---|---|---|---|
| Gate, timed lamp, two lights | None serious | Kept | Plates, lamps | As before | 2 to 3 |
| Flood lamp | Every light helped you | A stronger light erases your shadow | Interference, push | Push the block off its plate to darken the lamp | 4 |
| Swinging lamp | Did not exist | The light moves, so the ledge swings | Moving light, timing | Ride the ledge as it swings across | 4 |

### 4. The Hollow
| Puzzle | Weakness before | Now | Mechanics | Solution | Difficulty |
|---|---|---|---|---|---|
| First pit | Repeated twice | Used once | Recall in the air | Press E before landing | 3 |
| The mourner | Did not exist, replaces the second pit | A heavy creature that follows the light | Lure, plate, climb, timing | Lure it onto the plate, cross above it | 5 |
| Block among shades | Terrace too low for climbing | Higher terrace | Push under threat | Push with the lantern in hand, then climb | 4 |

### 5. The Last Light
| Puzzle | Weakness before | Now | Mechanics | Solution | Difficulty |
|---|---|---|---|---|---|
| Chase | Solid ground only | Ground breaks in two places | Run, jump, dash | Do not stop | 3 |
| Last climb | Kept | Two shadows from one light, one moving | Push, light, ride, climb | Block, its shadow, the moving shadow | 5 |
| Ending | A normal end screen | A closing scene | None | Watch | |

**Bypass checks:** automated players also try to skip puzzles, and fail. With dashes: the shadow pit, the high wall, the first block, the crane bridge and the mourner's gate. Without dashes: the plank, the high terrace, the flood lamp and the last lift. The two-shadow bridge and the swinging lamp are tested for solving only.

## Phase 5: visuals

- Each chapter has its own wall: brick, field stone, cut rock, plaster, roots, burnt masonry.
- More tree shapes, stumps, foreground plants, birds, swinging quarry loads, falling leaves.
- Wet ground, light streaks and lightning in the Lamp House. Lightning is softer if your system asks for reduced motion.
- The camera moves closer for hands and climbing, and wider for long jumps and the chase.

## Phase 6: sound and story

- Each chapter has its own scale, tempo, instrument, ambience and footstep sound.
- The story is told with carvings, empty lantern hooks, coats, beds, dead lanterns, statues and footprints. Only the ending has spoken-style lines, three in total.

## Phase 7: menu

- A road of six rings. The world behind changes to the chapter you choose.
- Chapters unlock in order. "Open every chapter" removes the locks. Older saves keep working.
- Arrow keys choose, Enter plays. The pause menu also works from the keyboard.

## Missing assets

| Asset | Used now | Needed for final quality |
|---|---|---|
| All sound and music | **Temporary**, generated in code | Recorded footsteps for six grounds, stone scrape, chain, lever, cloth, rain, thunder, creature voices, shadow build, lock and collapse, and six pieces of music |
| Athar's model | The improved built-in rig | A sculpted, rigged GLB, if you want finer detail |
| Textures | Painted in code | Optional hand-painted stone, bark and cloth |

**What a GLB of Athar must contain:** hips, spine, chest, neck, head, two-joint arms and legs, hands and feet; finger curl; 4 to 6 bones for each scarf tail; 8 to 12 cloak bones; no lantern in the mesh; a wide A-pose. Clips: Idle, Walk, Run, Jump, Fall, Push, Hang, Climb, Mantle, Place, Pick, Lever. The GLB loader blends clips, but it has not been run with a real model, and the hand and foot IK would have to be connected to its bones.

## Not verified

- Frame rate on a real graphics card. The test machine has none.
- How the sound feels. It runs without errors, but nobody has listened to it.
- Difficulty for a person. Automated players know the answers.

## Requested but not done

- A second creature chase and a hiding scene in the Hollow.
- A second route through the final chase.
- Walk-in rooms in the Lamp House. Its beds, coats and hooks stand along the path instead.
