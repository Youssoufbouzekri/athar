# Athar

A 2.5D puzzle-platformer for the browser. Set the lantern down and the shadows it casts become solid.

```
npm install
npm run dev      # play locally
npm test         # plays all six levels without a browser
npm run build    # type-checks and writes dist/
```

## Controls
A/D or arrows walk, Shift run, Space jump, Space again in the air (or F or Q) to dash, E lantern and levers, H help, R retry, Esc or P pause.

On touch screens, hold an arrow to run (a short tap walks) and tap Jump twice to dash. Slide between the arrows to turn. Phones and tablets are played sideways.

A new player starts with a short quick start (`src/levels/practice.ts`, steps in `src/ui/coach.ts`), which can be skipped or replayed from the title screen.

## Traps
Jaws snap when trodden on, so jump them. Saws rise and sink, so jump them or wait. A rock drops as you come close, so run under it or wait. Each is one `trap()` line in a level.

## Chapters
| | Place | Idea |
|---|---|---|
| Tutorial | First Light | Walk, jump, dash, climb, then three shadow lessons |
| 1 | The Ash Wood | Push stones; one light, two shadows; a shadow thrown backwards |
| 2 | The Hanging Quarry | Moving shadows, and a crane you can stop |
| 3 | The Lamp House | Lamps on plates, light that erases shadow, a lamp that swings |
| 4 | The Hollow | Creatures that fear the light, and one that follows it |
| 5 | The Last Light | A chase over breaking ground, everything together, the ending |

See `docs/UPGRADE_REPORT.md` for puzzle tables, missing assets and known limits.

## Structure
- `src/sim` is the whole game with no rendering. It reads input and exposes `state` and `events`.
- `src/render`, `src/audio` and `src/ui` only read that state.
- `src/levels/index.ts` holds the levels as data, built with the helpers in `parts.ts`.
- `src/render/themes.ts` holds each place's colours, backdrop, weather and sound.
- `src/sim/tuning.ts` holds every gameplay number, such as walk and run speed.

## Athar's body
- `src/render/character/athar.ts` is the rig: poses, contacts and the state machine. `ik.ts` solves limbs, `cape.ts` and `ribbon.ts` simulate cloth.
- `src/sim/gait.ts` is shared by footsteps and foot placement.
- To use a GLB instead, put it in `public/models` and set `CHARACTER_MODEL` in `src/render/view.ts`.

## Adding a level
Add a `LevelDef` to `LEVELS` in `src/levels/index.ts`, then a playthrough in `tests/playthrough.ts`. `casts: 'lantern'` or `'lamp'` decides which light makes a stone's shadow solid.

## Debugging
Open with `#debug` to get `window.athar`, or `#debug-webgl` to force the WebGL 2 fallback.
