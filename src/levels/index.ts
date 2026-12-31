import type { LevelDef } from '../sim/types';
import { block, cliff, curb, hung, log, plank, rock, ruin, stone, swing } from './parts';

const RECALL = { text: 'Press [E] to call the lantern back.', touch: 'Tap [Lantern] to call it back.' };

/** Tutorial. One idea at a time, each one needed to go on. */
const firstLight: LevelDef = {
  name: 'First Light', theme: 'forest', intro: 'Learn to walk, and to leave your light behind.', killY: -7,
  ground: [{ x0: -14, x1: 22, top: 0 }, { x0: 26.8, x1: 38, top: 0 }, { x0: 45.6, x1: 60.5, top: 0 }, { x0: 60.5, x1: 78, top: 4 }, { x0: 89, x1: 105, top: 4 }, { x0: 105, x1: 128, top: 9.4 }],
  solids: [cliff(-8), log(8), rock(14), ruin(32.4, 0, 1.8, 2.6), stone(54), stone(74, 4), stone(96.6, 4)],
  lanternStart: { x: 2.4, y: 0 },
  walls: [{ x0: 48, x1: 66, top: 8 }, { x0: 66, x1: 92, top: 11.5 }, { x0: 92, x1: 110, top: 13.5 }],
  props: [
    { kind: 'footprints', x: 5, y: 0 }, { kind: 'pillar', x: -3.4, y: 0, z: -3 }, { kind: 'pillar', x: 19, y: 0, z: -4, s: 1.3 }, { kind: 'deadLantern', x: 28.6, y: 0 },
    { kind: 'carve-light', x: 50.6, y: 2 }, { kind: 'carve-climb', x: 63, y: 6 }, { kind: 'hook', x: 69.5, y: 6.4 }, { kind: 'carve-stone', x: 91, y: 6.6 }, { kind: 'hook', x: 93.4, y: 6.6 }, { kind: 'statue', x: 110.5, y: 9.4, z: -3 },
  ],
  embers: [{ x: 14, y: 2.6 }, { x: 41.8, y: 2.4 }, { x: 82, y: 9.2 }],
  checkpoints: [{ x: 0, y: 0 }, { x: 28, y: 0 }, { x: 47, y: 0 }, { x: 62, y: 4 }, { x: 91, y: 4 }, { x: 107, y: 9.4 }],
  marks: [{ x: 52.1, y: 0 }],
  hints: [
    { x0: -5, x1: 5, text: '[A] [D] to walk', touch: 'Use the arrows to walk' },
    { x0: 1.2, x1: 26, when: 'placed', text: 'Pick up the lantern with [E]', touch: 'Pick up the lantern: tap [Lantern]' },
    { x0: 5, x1: 16, when: 'held', text: '[Space] to jump. Hold it to jump higher.', touch: 'Tap [Jump]. Hold it to jump higher.' },
    { x0: 16, x1: 26, when: 'held', text: 'Hold [Shift] to run, then jump the gap', touch: 'Keep holding the arrow to run, then jump the gap' },
    { x0: 27, x1: 31.6, text: 'Too high to jump. Jump at it and keep moving toward it: he will catch the edge.' },
    { x0: 33.4, x1: 45, text: 'Too wide to jump. Run, jump, then press [Space] again to dash.', touch: 'Too wide to jump. Run, tap [Jump], then tap it again in the air.' },
    { x0: 45, x1: 50, when: 'held', text: 'Stones with an amber ring cast shadows you can stand on.' },
    { x0: 50, x1: 60.5, when: 'held', text: 'Stand on the glowing mark. The dotted line is where a ledge will form. Press [E].', touch: 'Stand on the glowing mark. The dotted line is where a ledge will form. Tap [Lantern].' },
    { x0: 45, x1: 60.4, when: 'placed', text: 'The shadow is solid. Climb the stone, then the shadow, then the terrace.' },
    { x0: 60.5, x1: 68, when: 'placed', ...RECALL },
    { x0: 62, x1: 69, when: 'held', text: 'Light far from the stone throws the shadow far. Light close by keeps it near.' },
    { x0: 69, x1: 78, when: 'held', text: 'No mark this time. Walk back and forth and watch the dotted line move.' },
    { x0: 69, x1: 78, when: 'held', delay: 16, text: 'Aim for the middle of the pit, then press [E].', touch: 'Aim for the middle of the pit, then tap [Lantern].' },
    { x0: 64, x1: 88, when: 'placed', text: 'Climb the stone, jump to the shadow, then leap across.' },
    { x0: 89, x1: 93, when: 'placed', ...RECALL },
    { x0: 92, x1: 105, when: 'held', text: 'The last step. Use everything: light, shadow, and your hands.' },
    { x0: 105, x1: 130, when: 'placed', ...RECALL },
  ],
  help: [
    { x0: -20, x1: 26, text: 'Go right. Hold [Shift] to run and [Space] to jump the gap.' },
    { x0: 26, x1: 45.6, text: 'Climb the ruin by jumping at it. Then hold [Shift], jump at the edge, and press [Space] again at the top of the jump.' },
    { x0: 45.6, x1: 60.5, text: 'Press [E] on the glowing mark. Then jump: stone, shadow, terrace.' },
    { x0: 60.5, x1: 88, text: 'Set the lantern about two and a half steps left of the stone. Then: stone, shadow, far side.' },
    { x0: 88, x1: 105, text: 'Light the stone from two and a half steps to its left. Climb stone and shadow, then jump at the high wall and hold toward it.' },
    { x0: 105, x1: 200, text: 'Call the lantern back with [E] and walk into the light.' },
  ],
  camera: [{ x0: 48, x1: 60.6, distance: 20, lift: 3.4, anchorY: 0 }, { x0: 68, x1: 90, distance: 21, lift: 3.4, anchorY: 4 }, { x0: 90, x1: 105.2, distance: 21, lift: 4, anchorY: 4.4 }],
  finishX: 116,
};

/** 1. Stones you can push, one light for two shadows, and a shadow thrown backwards. */
const HIGH = 5.2;
const ashWood: LevelDef = {
  name: 'The Ash Wood', theme: 'wood', intro: 'Some stones can be moved.', killY: -7,
  ground: [{ x0: -14, x1: 20, top: 0 }, { x0: 24.8, x1: 38, top: 0 }, { x0: 42.8, x1: 70.5, top: 0 }, { x0: 70.5, x1: 100, top: HIGH }, { x0: 117.3, x1: 176, top: HIGH }],
  solids: [
    cliff(-8), log(7), rock(13), curb(48), curb(61.85), log(77, HIGH), curb(86.5, HIGH), curb(97.65, HIGH), stone(98.8, HIGH, 6),
    plank(120, HIGH + 4.6, 4), curb(130.65, HIGH),
  ],
  movables: [block(51.5, 0, 'lantern'), block(90.5, HIGH, 'lantern'), block(141, HIGH, 'lantern')],
  levers: [{ id: 'wl', x: 119, y: HIGH + 4.6, gates: ['wg'] }],
  gates: [{ id: 'wg', x: 150, y: HIGH, w: 0.7, h: 4.6 }],
  walls: [{ x0: 47, x1: 74, top: 8.6 }, { x0: 86, x1: 147, top: 13.4 }],
  props: [
    { kind: 'fallenTree', x: 31.5, y: 0 }, { kind: 'cart', x: 16.5, y: 0, z: -2.6 }, { kind: 'carve-stone', x: 57, y: 4.6 }, { kind: 'coat', x: 81, y: HIGH, z: -1.8 },
    { kind: 'carve-two', x: 93, y: HIGH + 4.4 }, { kind: 'hook', x: 124.5, y: HIGH + 5.6 }, { kind: 'carve-light', x: 137, y: HIGH + 3.6, flip: true }, { kind: 'statue', x: 155, y: HIGH, z: -3 }, { kind: 'footprints', x: 44.6, y: 0 },
  ],
  embers: [{ x: 13, y: 2.7 }, { x: 66, y: 4.9 }, { x: 108.4, y: HIGH + 5.2 }],
  checkpoints: [{ x: 0, y: 0 }, { x: 26, y: 0 }, { x: 44.5, y: 0 }, { x: 73, y: HIGH }, { x: 84, y: HIGH }, { x: 124.5, y: HIGH }, { x: 152, y: HIGH }],
  hints: [
    { x0: 47, x1: 53, when: 'held', text: 'Walk into the block to push it' },
    { x0: 53, x1: 70, when: 'held', text: 'Push it to the curb, then light it from behind' },
    { x0: 70.5, x1: 82, when: 'placed', ...RECALL },
    { x0: 86, x1: 100, when: 'held', text: 'One light, two stones, two shadows' },
    { x0: 122.5, x1: 129, when: 'placed', ...RECALL },
    { x0: 133, x1: 150, when: 'held', delay: 6, text: 'The gate has no plate. Something above the path must open it.' },
    { x0: 117, x1: 122, text: '[E] to pull the lever', touch: 'Tap [Lantern] to pull the lever' },
  ],
  help: [
    { x0: -20, x1: 42, text: 'Run and jump the gaps with [Shift] and [Space].' },
    { x0: 42, x1: 70.5, text: 'Push the block right until it stops. Set the lantern two and a half steps left of it. Then: block, shadow, terrace.' },
    { x0: 70.5, x1: 117, text: 'Push the block to the curb by the stone. Set the lantern three steps left of the block. Climb the stone and cross both shadows.' },
    { x0: 117, x1: 150, text: 'Jump over the block and push it left to the curb. Set the lantern to its right, so the shadow falls left. Climb to the high plank and pull the lever.' },
    { x0: 150, x1: 200, text: 'Call the lantern back and go to the light.' },
  ],
  camera: [{ x0: 47, x1: 71.5, distance: 22, lift: 3.6, anchorY: 0 }, { x0: 86, x1: 147, distance: 23, lift: 3.7, anchorY: HIGH }],
  finishX: 160,
};

/** 2. Hanging stones: shadows that lift and carry. */
const quarry: LevelDef = {
  name: 'The Hanging Quarry', theme: 'quarry', intro: 'If the stone moves, so does its shadow.', killY: -8,
  ground: [{ x0: -14, x1: 14, top: 0 }, { x0: 18.8, x1: 37.5, top: 0 }, { x0: 37.5, x1: 58, top: 6 }, { x0: 73, x1: 90, top: 6 }, { x0: 107, x1: 128, top: 6 }, { x0: 143, x1: 149, top: 6 }, { x0: 149, x1: 154, top: 8.7 }, { x0: 154, x1: 159, top: 11.4 }, { x0: 159, x1: 184, top: 14.1 }],
  solids: [cliff(-8), rock(7), rock(46, 6, 2, 1.3)],
  movers: [swing(30, 1.1, 3.5, 2.4, 7), swing(63, 7.2, 7.2, 2.4, 10, { dx: 4.5, phase: 0.6 }), swing(92, 6.9, 8.4, 2.4, 6), swing(97, 6.9, 8.4, 2.4, 6, { phase: 0.5 }), swing(133.5, 7.2, 7.2, 2.4, 7, { dx: 5, phase: 0.25 })],
  stopped: ['swing133.5'],
  levers: [{ id: 'crane', x: 122.5, y: 6, movers: ['swing133.5'] }],
  walls: [{ x0: 22, x1: 44, top: 10 }, { x0: 53, x1: 112, top: 13.5 }, { x0: 118, x1: 150, top: 14.5 }],
  props: [
    { kind: 'cart', x: 3.5, y: 0, z: -2.8 }, { kind: 'cart', x: 49.5, y: 6, z: -2.6, flip: true }, { kind: 'carve-climb', x: 25, y: 3.4 }, { kind: 'coat', x: 43, y: 6, z: -1.8 }, { kind: 'carve-stone', x: 78, y: 9.6 },
    { kind: 'hook', x: 88.5, y: 8.8 }, { kind: 'statue', x: 114.5, y: 6, z: -2.9, s: 0.9 }, { kind: 'carve-two', x: 121, y: 9.8 }, { kind: 'deadLantern', x: 151.5, y: 8.7 }, { kind: 'deadLantern', x: 156.6, y: 11.4 },
  ],
  embers: [{ x: 7, y: 2.7 }, { x: 65.5, y: 9.4 }, { x: 98.6, y: 11 }],
  checkpoints: [{ x: 0, y: 0 }, { x: 20.5, y: 0 }, { x: 39.5, y: 6 }, { x: 53, y: 6 }, { x: 75, y: 6 }, { x: 109, y: 6 }, { x: 145, y: 6 }, { x: 161, y: 14.1 }],
  hints: [
    { x0: 20, x1: 37, when: 'held', text: 'Set the lantern down and ride the shadow up' },
    { x0: 20, x1: 37, when: 'placed', text: 'Step on when it is low, jump off when it is high' },
    { x0: 37.5, x1: 50, when: 'placed', ...RECALL },
    { x0: 53, x1: 58, when: 'held', text: 'This one travels. Set the light near the edge.' },
    { x0: 73, x1: 84, when: 'placed', ...RECALL },
    { x0: 107, x1: 114, when: 'placed', ...RECALL },
    { x0: 118, x1: 121.4, text: 'The lever starts the crane, and stops it' },
    { x0: 121.4, x1: 123.6, text: '[E] to pull the lever', touch: 'Tap [Lantern] to pull the lever' },
    { x0: 123.6, x1: 128, when: 'held', text: 'A stone can be stopped where you need it' },
    { x0: 143, x1: 149, when: 'placed', ...RECALL },
  ],
  help: [
    { x0: -20, x1: 19, text: 'Run right and jump the gap.' },
    { x0: 19, x1: 37.5, text: 'Set the lantern left of the hanging stone. Jump on its shadow when it is low, and jump to the terrace at the top.' },
    { x0: 37.5, x1: 73, text: 'Set the lantern one step from the edge. Wait for the shadow to come back, jump on, and ride it over.' },
    { x0: 73, x1: 107, text: 'Set the lantern just before the edge. Jump on the first shadow when it is low, then to the second one, then across.' },
    { x0: 107, x1: 143, text: 'Pull the lever, set the lantern near the edge, and go back. Pull it again when the shadow is over the middle of the pit. Then jump across.' },
    { x0: 143, x1: 200, text: 'Climb the three steps: jump, catch the edge, pull up.' },
  ],
  camera: [{ x0: 21, x1: 38, distance: 22, lift: 4, anchorY: 0.6 }, { x0: 53, x1: 112, distance: 23, lift: 3.4, anchorY: 6 }, { x0: 118, x1: 143, distance: 25, lift: 3.6, anchorY: 6 }],
  finishX: 171,
};

/** 3. Lamps you cannot reach, switched by weight. */
const lampHouse: LevelDef = {
  name: 'The Lamp House', theme: 'lamps', intro: 'Pale rings answer to other lights.', killY: -8,
  ground: [{ x0: -14, x1: 34, top: 0 }, { x0: 50, x1: 72, top: 0 }, { x0: 72, x1: 81, top: 6 }, { x0: 88.4, x1: 109.6, top: 6 }, { x0: 122, x1: 134, top: 6 }, { x0: 150, x1: 178, top: 6 }],
  solids: [cliff(-8), curb(8), curb(18.85), hung(39.05, 0.98, 2.2, 'lamp'), hung(43.28, 0.98, 2.2, 'lamp'), curb(61.85), stone(65), hung(68.28, 3.7, 2, 'lamp'), curb(97.6, 6), curb(103.85, 6), stone(108, 6), hung(142, 6.85, 2.2, 'lamp', -0.5)],
  movables: [block(12), block(55.5), block(99.6, 6)],
  lamps: [{ id: 'mid', x: 41, y: 0, z: 1.8 }, { id: 'high', x: 66, y: 2.2, z: 1.8 }, { id: 'flood', x: 114, y: 8.2, z: 1.8, wash: 4 }, { id: 'swing', x: 142, y: 6.05, z: 1.8, always: true, dx: 3.2, period: 8 }],
  plates: [{ id: 'p1', x: 18, y: 0, w: 1.4, gates: ['g1'] }, { id: 'p2', x: 30, y: 0, w: 1.4, lamps: ['mid'], hold: 4.6 }, { id: 'p3', x: 61, y: 0, w: 1.4, lamps: ['high'] }, { id: 'p4', x: 99.6, y: 6, w: 1.4, lamps: ['flood'] }],
  gates: [{ id: 'g1', x: 24, y: 0, w: 0.7, h: 3.6 }],
  walls: [{ x0: 27, x1: 53, top: 7 }, { x0: 58, x1: 85, top: 10.5 }, { x0: 102, x1: 154, top: 13.6 }],
  props: [
    { kind: 'pillar', x: -4, y: 0, z: -3, s: 1.4 }, { kind: 'hook', x: 4.6, y: 2.4 }, { kind: 'hook', x: 5.6, y: 2.4 }, { kind: 'coat', x: 6.6, y: 0, z: -1.8 }, { kind: 'bed', x: 14.4, y: 0, z: -2.4 },
    { kind: 'carve-lamp', x: 28.6, y: 2.8 }, { kind: 'bed', x: 54.2, y: 0, z: -3.6 }, { kind: 'hook', x: 60, y: 3 }, { kind: 'hook', x: 61, y: 3 }, { kind: 'hook', x: 62, y: 3 }, { kind: 'coat', x: 76.5, y: 6, z: -1.8 },
    { kind: 'bed', x: 92.4, y: 6, z: -2.4 }, { kind: 'hook', x: 95, y: 8.4 }, { kind: 'hook', x: 96, y: 8.4 }, { kind: 'carve-night', x: 105, y: 9.8 }, { kind: 'carve-lamp', x: 127, y: 9.4 }, { kind: 'deadLantern', x: 129.4, y: 6 }, { kind: 'statue', x: 157, y: 6, z: -2.9 },
  ],
  embers: [{ x: 3, y: 2.3 }, { x: 41.2, y: 3 }, { x: 84.7, y: 8.3 }],
  checkpoints: [{ x: 0, y: 0 }, { x: 26.5, y: 0 }, { x: 51.5, y: 0 }, { x: 74, y: 6 }, { x: 90, y: 6 }, { x: 124, y: 6 }, { x: 152, y: 6 }],
  hints: [
    { x0: 14, x1: 23.5, text: 'The plate opens the gate, but only while something heavy is on it' },
    { x0: 26, x1: 29, text: 'This plate lights the lamp for a few seconds. Then run.' },
    { x0: 51, x1: 60, when: 'held', text: 'Weigh the plate down with the block to keep the lamp lit' },
    { x0: 62, x1: 72, when: 'held', text: 'Your lantern makes the first step. The lamp makes the second.' },
    { x0: 72, x1: 81, when: 'placed', ...RECALL },
    { x0: 98, x1: 109.6, when: 'held', delay: 4, text: 'A stronger light washes your shadow away' },
    { x0: 104, x1: 109.6, when: 'placed', delay: 3, text: 'If no ledge forms, another light is too strong. What keeps it burning?' },
    { x0: 122, x1: 134, when: 'placed', ...RECALL },
    { x0: 126, x1: 134, when: 'held', text: 'When the light swings, the shadow swings the other way' },
  ],
  help: [
    { x0: -20, x1: 26, text: 'Push the block onto the plate. The gate stays open.' },
    { x0: 26, x1: 50, text: 'Step on the plate, then hold [Shift] and jump across both pale ledges before the lamp goes out.' },
    { x0: 50, x1: 72, text: 'Push the block onto the plate. Set the lantern between the curb and the ringed stone. Climb: stone, amber ledge, pale ledge, terrace.' },
    { x0: 72, x1: 88, text: 'Run, jump and dash across the gap.' },
    { x0: 88, x1: 122, text: 'The block holds the plate down and keeps the big lamp lit. Push it off. Then light the stone from its left and cross.' },
    { x0: 122, x1: 150, text: 'Wait until the ledge swings close, jump on, walk with it, and jump off on the other side.' },
    { x0: 150, x1: 200, text: 'Go to the light.' },
  ],
  camera: [{ x0: 27, x1: 52, distance: 21, lift: 3, anchorY: 0 }, { x0: 57, x1: 73, distance: 22, lift: 4, anchorY: 0.6 }, { x0: 98, x1: 122, distance: 23, lift: 3.6, anchorY: 6 }, { x0: 125, x1: 151, distance: 23, lift: 3.2, anchorY: 6 }],
  finishX: 164,
};

/** 4. Creatures that hunt in the dark, and one that follows the light. */
const hollow: LevelDef = {
  name: 'The Hollow', theme: 'hollow', intro: 'They only move where there is no light.', killY: -8,
  ground: [{ x0: -14, x1: 24, top: 0 }, { x0: 28.8, x1: 46, top: 0 }, { x0: 57, x1: 112.5, top: 0 }, { x0: 112.5, x1: 138, top: 5.2 }],
  solids: [cliff(-8), rock(6), stone(44.5), rock(60.9, 0, 1.6, 1.1), plank(69.5, 2.6, 13), curb(90), curb(103.85)],
  movables: [block(94, 0, 'lantern')],
  shades: [
    { id: 's1', x: 17, y: 0, x0: 11, x1: 23.4 },
    { id: 's2', x: 33, y: 0, x0: 29.4, x1: 42.6 },
    { id: 's3', x: 58.6, y: 0, x0: 57.6, x1: 59.2 },
    { id: 'm1', kind: 'mourner', x: 80, y: 0, x0: 64, x1: 82.6 },
    { id: 's5', x: 101, y: 0, x0: 87.4, x1: 111.8 }, { id: 's6', x: 108, y: 0, x0: 87.4, x1: 111.8 },
  ],
  plates: [{ id: 'weigh', x: 72.6, y: 0, w: 1.6, gates: ['hg'] }],
  gates: [{ id: 'hg', x: 84.4, y: 0, w: 0.7, h: 4.9 }],
  walls: [{ x0: 38, x1: 61, top: 7.5 }, { x0: 92, x1: 117, top: 9.2 }],
  props: [
    { kind: 'bones', x: 9, y: 0, z: -3 }, { kind: 'coat', x: 22, y: 0, z: -2 }, { kind: 'carve-lost', x: 41.4, y: 3.6 }, { kind: 'deadLantern', x: 31, y: 0 }, { kind: 'bones', x: 66, y: 0, z: -4.4, flip: true },
    { kind: 'deadLantern', x: 76.4, y: 2.6 }, { kind: 'hook', x: 95, y: 3 }, { kind: 'carve-night', x: 99, y: 5 }, { kind: 'statue', x: 118.5, y: 5.2, z: -3 }, { kind: 'footprints', x: 114, y: 5.2 },
  ],
  embers: [{ x: 26.4, y: 2.4 }, { x: 51, y: 5 }, { x: 107.6, y: 5 }],
  checkpoints: [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 58.4, y: 0 }, { x: 86, y: 0 }, { x: 115, y: 5.2 }],
  hints: [
    { x0: 7, x1: 24, text: 'They fear the light. Keep the lantern in your hand and walk on.' },
    { x0: 38, x1: 46, when: 'held', text: 'When you set it down, stay in its light or climb out of reach' },
    { x0: 46.2, x1: 62, when: 'placed', text: 'Call it back before you land. Press [E]!', touch: 'Call it back before you land. Tap [Lantern]!' },
    { x0: 62, x1: 84, when: 'held', text: 'This one does not fear the light. It follows it.' },
    { x0: 61, x1: 84, when: 'placed', delay: 5, text: 'It is heavy. The plate needs something heavy.' },
    { x0: 84.8, x1: 92, when: 'placed', text: 'Press [E]!', touch: 'Tap [Lantern]!' },
    { x0: 112.5, x1: 138, when: 'placed', ...RECALL },
  ],
  help: [
    { x0: -20, x1: 28, text: 'Hold the lantern and walk right. They back away.' },
    { x0: 28, x1: 57, text: 'Set the lantern two and a half steps left of the stone. Climb stone and shadow, jump across, and press [E] in the air.' },
    { x0: 57, x1: 84, text: 'Set the lantern just left of the plate. Go back, step on the rock and climb onto the long plank. When the mourner stands on the plate, cross above it and run through the gate.' },
    { x0: 84, x1: 112.5, text: 'Push the block to the curb while holding the lantern. Then light it and climb straight up.' },
    { x0: 112.5, x1: 200, text: 'Call the lantern back and go to the light.' },
  ],
  camera: [{ x0: 37, x1: 57, distance: 21, lift: 3, anchorY: 0 }, { x0: 61, x1: 85, distance: 21, lift: 3, anchorY: 0 }, { x0: 92, x1: 113, distance: 22, lift: 3.8, anchorY: 0 }],
  finishX: 124,
};

/** 5. A chase, then everything at once. */
const lastLight: LevelDef = {
  name: 'The Last Light', theme: 'ember', intro: 'Run.', killY: -8,
  ground: [
    { x0: -14, x1: 22, top: 0 }, { x0: 26.6, x1: 38, top: 0 }, { x0: 42.4, x1: 48.6, top: 1.2 }, { x0: 57.4, x1: 64, top: 0 },
    { x0: 80, x1: 86, top: 0 }, { x0: 98.2, x1: 127.5, top: 0 }, { x0: 127.5, x1: 166, top: 8 },
  ],
  solids: [cliff(-8), log(17), log(32), rock(46, 1.2, 1.4, 0.9), hung(68.85, 0.98, 2.2, 'lamp'), hung(73.28, 0.98, 2.2, 'lamp'), log(83.4), curb(106), curb(115.85)],
  movables: [block(109, 0, 'lantern')],
  movers: [swing(120, 2.3, 4.7, 2.2, 7)],
  crumbles: [
    { id: 'c1', x0: 48.8, x1: 50.7, top: 1.2, delay: 0.42 }, { id: 'c2', x0: 50.9, x1: 52.8, top: 1.2, delay: 0.42 },
    { id: 'c3', x0: 86.2, x1: 88.5, top: 0, delay: 0.42 }, { id: 'c4', x0: 88.7, x1: 91, top: 0, delay: 0.42 },
  ],
  ending: { ring: 149 },
  props: [
    { kind: 'footprints', x: 6, y: 0 }, { kind: 'statue', x: 9.6, y: 0, z: -3 }, { kind: 'pillar', x: 36, y: 0, z: -3.4, s: 1.3 }, { kind: 'fallenTree', x: 60.5, y: 0, s: 0.8 }, { kind: 'statue', x: 104, y: 0, z: -3 }, { kind: 'hook', x: 108, y: 3.4 },
    { kind: 'carve-lost', x: 112.5, y: 5.6 }, { kind: 'carve-ring', x: 130, y: 11 }, { kind: 'deadLantern', x: 134, y: 8 }, { kind: 'deadLantern', x: 136.4, y: 8 }, { kind: 'deadLantern', x: 138.2, y: 8 }, { kind: 'deadLantern', x: 139.6, y: 8 }, { kind: 'coat', x: 142.4, y: 8, z: -1.8 },
  ],
  lamps: [{ id: 'run', x: 71, y: 0, z: 1.8, at: 57.5 }, { id: 'rest', x: 101.5, y: 0.5, z: 1.8, at: 98.4 }],
  chase: { from: 12, to: 99.4, speed: 5.5, gap: 9.5 },
  walls: [{ x0: 61, x1: 83, top: 7 }, { x0: 106, x1: 132, top: 14 }],
  embers: [{ x: 32, y: 2.6 }, { x: 71, y: 3.4 }, { x: 124, y: 10.4 }],
  checkpoints: [{ x: 0, y: 0 }, { x: 43.2, y: 1.2 }, { x: 81, y: 0 }, { x: 100.4, y: 0 }, { x: 130, y: 8 }],
  hints: [
    { x0: 2, x1: 14, text: 'Something is behind you. Hold [Shift] and do not stop.', touch: 'Something is behind you. Keep holding the arrow and do not stop.' },
    { x0: 86, x1: 98, text: 'Jump, then [Space] again!', touch: 'Tap [Jump] twice!' },
    { x0: 104, x1: 127, when: 'held', text: 'Everything you know: push, light, climb, ride' },
    { x0: 127.5, x1: 154, when: 'placed', ...RECALL },
  ],
  help: [
    { x0: -20, x1: 98, text: 'Hold [Shift] the whole way. Jump late, at the very edge. Press [Space] twice to dash over the last gap.' },
    { x0: 98, x1: 127.5, text: 'Push the block to the curb. Set the lantern two steps left of it. Climb: block, its shadow, then the moving shadow. Ride it up and jump to the terrace.' },
    { x0: 127.5, x1: 200, text: 'Call the lantern back. Walk into the light.' },
  ],
  camera: [{ x0: 58, x1: 82, distance: 20, lift: 3.1, anchorY: 0 }, { x0: 12, x1: 98, distance: 19, lift: 3 }, { x0: 105, x1: 128, distance: 24, lift: 4.6, anchorY: 0.6 }, { x0: 139, x1: 170, distance: 15, lift: 2.2, anchorY: 8 }],
  finishX: 140,
};

export const LEVELS: LevelDef[] = [firstLight, ashWood, quarry, lampHouse, hollow, lastLight];
