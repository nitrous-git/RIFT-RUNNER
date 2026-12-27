# Validation — 6 November 2026

## Executed

| Check | Outcome |
| --- | --- |
| Dependency installation | Passed; exact versions recorded in lockfile |
| Strict TypeScript (`npm run typecheck`) | Passed |
| Logic and scene tests (`npm test`) | 18 passed across 2 test files |
| Production build (`npm run build`) | Passed; typecheck included |
| Production asset references | All local `index.html` references resolve |
| Local launcher syntax (`node --check tools/serve.mjs`) | Passed |
| Browser launch via preview | Page loaded; WebGL context creation failed in the available cloud browser |
| Rendered visuals / audio listening / human handling | **Not verified** because WebGL initialization failed |
| GPU performance at 1080p | **Unmeasured** |

## What automated checks establish

1. The spline is arc-length sampled within a 2% tolerance for 10 m steps; frames are orthonormal and nondegenerate, with continuous seam position/orientation.
2. Seeded procedural sampling is reproducible.
3. Ordered checkpoint validation rejects backwards progress and skipped checkpoints. Exactly 48 checkpoints are required for two laps; the initial grid crossing is not a completed lap.
4. Finished racers sort before unfinished racers, with deterministic equal-time ties.
5. Pause freezes countdown and race time/positions. Restart resets race progress, energy and all six racer records.
6. Steering, braking, drift charge and boost consumption work and energy remains within bounds. Boost release decelerates gradually.
7. Wall contact causes a speed penalty; exposed-edge departure triggers recovery. Recovery goes backwards to the last validated checkpoint and never gains distance on the grid.
8. Shutters move over time.
9. A test-only controller drives the player through **two complete two-lap races**, using the production controls and simulation with no teleports or checkpoint edits. Both produce the same 121.752-second finish over an approximately 6,226 m course. Five competitors advance under their own production AI during each run.
10. A separate slower-player race confirms all five rivals can finish first and the player is ranked sixth.
11. Four scene resets reuse the same craft objects and retain the same scene node count. Geometry, instance matrices and world transforms contain finite values. Canvas drawing is stubbed in this CPU-only scene test; it does **not** validate GPU rendering or texture appearance.

The test driver is confined to `tests/`; no autoplay control or test finish shortcut is shipped in the game UI.

## Remaining desktop acceptance checklist

1. Extract the entire archive and run `START_GAME.cmd`, or `node tools/serve.mjs --open`. Use a modern browser with WebGL 2 and hardware acceleration. Confirm the menu scene displays without errors.
2. Open Controls and Settings. Test mute/volume, Reduced Motion, and Low/High quality, then start a race.
3. Hold W through the countdown. Steer both directions, brake before a bend, drift while steering, and use Shift boost. Assess whether steering and camera are comfortable.
4. Check all six craft, rival overtakes, the three sector landmarks, road legibility, shutter warning and exposed-edge warning. Check that scenery does not occlude the racing corridor.
5. Scrape a wall, hit a shutter, recover with R, and fall from an exposed edge. Confirm each penalty is recoverable and no checkpoint is skipped.
6. Pause during the countdown and race; check the timer and opponents stop. Switch browser tabs; confirm automatic pause and no stuck throttle on return.
7. Complete two laps, inspect final position and lap times, retry without reloading and finish again. Return to the main menu.
8. Listen to engine pitch, drift, boost, collisions, warning, countdown and lap cues. Tune the audio mix if needed.
9. Measure desktop frame rate at 1920×1080 on both presets. No frame-rate target is asserted by this report.

## Scope limitations

This is the implemented first playable, with human visual/handling/audio polish still awaiting review. Physics is track-constrained. Results freeze at the player's finish and explicitly label unfinished rivals by remaining distance. Optional Phase Surge, shortcut, controller, ghost and career systems are not implemented. The Low preset lowers render resolution rather than changing environment detail. Touch controls are supplementary and have not been device-tested.
