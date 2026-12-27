# Development notes — V0.1

## Implementation

A self-contained TypeScript/Three.js racing vertical slice. Geometry, color graphics, UI and sound are authored procedurally. There is no third-party art, downloaded music, runtime CDN, physics engine or backend.

The implementation follows P0–P5's feature scope. **P1 handling acceptance, P3/P4 visual/audio acceptance and P5 rendered browser acceptance remain open**, because the preview browser cannot initialize WebGL. Treat this as an implemented, logic-tested first playable awaiting a desktop playtest, not as a verified final polish pass. P6 stretch content is deliberately deferred.

### Files and ownership

| File | Responsibility |
| --- | --- |
| `src/main.ts` | App lifecycle, 60 Hz fixed-step loop, camera, HTML interface, settings, event presentation |
| `src/track.ts` | Authored spline, arc-length sampling, consistent banked frames, track width and sector sampling |
| `src/race.ts` | All simulation, AI controls, energy economy, collisions, checkpoints, placement and finish state |
| `src/world.ts` | Procedural road, batched scenery, craft models, shutters, original texture generation and particles |
| `src/input.ts` | Keyboard/touch controls, blur and visibility handling, listener disposal |
| `src/audio.ts` | Web Audio engine, score, event cues, gain settings and disposal |
| `src/style.css` | Responsive menus, telemetry, results and control panels |

### Simulation choices

- One 60 Hz simulation loop, clamped frame accumulation, render interpolation for craft position and damped chase camera. No independent subsystem animation loops.
- Track-local distance and lateral offset define motion. The craft follows track direction while the pilot steers lateral position against curvature-induced outward drift. This is an accessible arcade model, not free-flight or a rigid-body simulation.
- Physical distance never increases without simulated motion. Ordered checkpoints validate each boundary; large forward jumps and backwards progress requests are rejected. Ranking uses legal unwrapped progress; completed racers are sorted by interpolated finish times and deterministic ties.
- There are 24 ordered checkpoints per lap and two laps. Initial grid crossing does not award a lap. Recovery returns to at most the last passed checkpoint, freezes the craft for 1.3 seconds and costs boost. Race time continues during recovery.
- All racers use the same movement, boost, checkpoint, collision and shutter logic. Rival controls choose curvature-sensitive speeds and passing lanes, compensate lateral forces and avoid moving shutters. Profiles vary top speed, cornering caution, preferred passing side, lane variation and gap tolerance. No teleporting or rubber-banding.
- Results freeze at the player's finish. Already-finished rivals show actual times; remaining rivals show remaining distance and are ordered by their progress at that instant. The UI does not fabricate times for unfinished opponents.
- Vehicle collision is a track-local overlap approximation with speed loss and lateral separation. There is no Rapier dependency, breakable geometry or physical debris.

### Initial tuning

| Parameter | Value |
| --- | --- |
| Circuit length | Approximately 6,226 m |
| Player cruise cap | 112 m/s (403 km/h) |
| Boost cap multiplier | 1.38 |
| Normal thrust | 35 m/s² before drag |
| Brake strength | 78 m/s² |
| Starting boost | 65 / 100 |
| Boost consumption | 24 units/s |
| Drift charge | 12 units/s |
| Passive recharge | 1.2 units/s |
| Clean overtake reward | 9 units; 4 s cooldown |
| Track width | 32 m; narrows smoothly to 22 m at exposed bridge |

Tune controls and rival profiles in `race.ts`, spline and banking in `track.ts`, and camera in `main.ts` after human playtesting.

### Rendering and assets

WebGLRenderer, ACES tone mapping, procedural sky, atmospheric fog, directional/hemisphere lighting and physically shaded craft/materials. Roads are swept mesh ribbons; repetitive structures use InstancedMesh. Crafted hero structures provide scale; the player craft has three animated ring thrusters, fins, vents, a canopy and markings. Particles are pooled. Static shared geometries and materials are reused where appropriate. Retry resets data while retaining the scene, input listeners and audio graph.

This build uses emissive-colored materials/additive exhaust rather than a full post-processing bloom stack. It has no WebGPU path, full inversion, alternate shortcut, Phase Surge, ghost, controller support or persistent best-lap leaderboard. Those remain stretch work. Reduced motion suppresses camera banking, shake and speed/boost FOV changes; it does not stop all world animation.

The High preset caps device pixel ratio at 1.6; Low caps it at 1.0. The geometric scene is the same. Frame-rate targets have not been measured on a desktop GPU.

### Audio

Web Audio begins only from a user gesture. Two sustained oscillators supply engine harmonics, a looping synthesized noise buffer supplies wind/drift, and short automatically disconnected tones supply the original rhythmic underscore and event cues. Pause fades driving audio; muted settings apply to the master gain. Audio is synthesized, so asset downloads and licensing dependencies are unnecessary. Human listening/balance verification remains pending.

### Lifecycle and persistence

Pause freezes race time, AI and countdown. Blur/hidden tabs clear held inputs and pause the game. Recovery cannot increase position even on the starting grid. Restart resets all six racer records, race timing, energy, checkpoints and notifications; it does not create extra models or an extra render loop. Settings use guarded localStorage; blocked storage is nonfatal. HMR calls subsystem disposal.

### Delivery

`dist/` is the production output. `tools/serve.mjs` uses only Node built-ins and hosts it on loopback for convenient playback. `START_GAME.cmd` launches it on Windows. The ZIP includes source, tests, lockfile, production output and documents; dependencies are installed using `npm ci` when editing.
