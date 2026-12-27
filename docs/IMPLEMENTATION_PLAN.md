# RIFT//RUNNER: FRACTURE CIRCUIT
## Technical Architecture and Implementation Plan

**Version:** 0.1 — 2026-11-05  
**Lead agent:** Astra High, functioning as senior lead game developer, technical director, and art/UX integrator  
**Input:** `GAME_DESIGN.md`  
**Output:** Browser-playable TypeScript/Three.js project in the active workspace, with working source, build, assets, and concise developer documentation.

## 1. Executive directive to the lead agent

Build a **real, visually ambitious racing game**, not a disconnected Three.js proof of concept. Act with enough autonomy to solve production details, author original procedural content, refactor poor design, and polish visual coherence. Own the integration between handling, AI, track, graphics, audio, UI, and game loop. Do not spend most effort writing architecture diagrams while leaving the game unplayable.

Work in **progressive vertical slices** with executable checkpoints. Each phase must leave the project runnable and must strengthen, rather than discard, the previous phase. You may change internal organization, adopt sensible third-party dependencies, and select original visual treatments, provided the scope and acceptance gates remain intact.

**Important:** These documents specify production requirements and acceptance gates, not mandatory detailed code instructions. Avoid needless abstraction and boilerplate. Prefer results that can be tested in the browser.

## 2. Stack and high-level decisions

| Layer | Preferred choice | Guidance |
|---|---|---|
| Language | TypeScript, `strict: true` | Explicit domain types, no broad `any`, strict null checks |
| Build | Vite | Desktop browser dev server and reproducible production build |
| Graphics | Three.js, WebGLRenderer to start | Reliable compatibility and rich GLSL/material ecosystem |
| Experimental graphics | WebGPURenderer/TSL only if proven | Treat as an optional evaluated upgrade, not a launch dependency |
| Physics | Custom arcade hover controller + Rapier 3D where useful | Do **not** force a raycast-wheel car controller onto a hovercraft |
| GUI | HTML/CSS overlay | Responsive HUD and menus; canvas remains gameplay viewport |
| Audio | Web Audio API and/or lean helper | Synthesis and licensed assets, user gesture activation |
| State | Lightweight typed state machine | Race, pause, finish, UI screens, deterministic resets |
| Tests | Vitest for logic; browser smoke tests | Test race rules, checkpoint progression, spline projections and utilities |
| Deployment | Static Vite `dist/` | GitHub Pages possible with configured base path |

**Why custom hover movement?** Rapier's vehicle controller is built for wheeled raycast suspension; use custom track-constrained/hover handling for arcade behavior. Rapier may supply obstacle collision, contact queries, and dynamic debris. Avoid fighting rigid-body physics if kinematic movement gives a superior racing feel. Own and document the collision/movement synchronization strategy.

### Simulation update contract
Use a stable fixed simulation tick (nominally 60 Hz) for movement, race states, AI, and collision; render with interpolation/real delta. Clamp accumulated time after background-tab pauses. The race timer advances only during the racing state, and user audio and animation respond predictably to pause/restart.

### Rendering strategy
- One scene/camera/renderer orchestration path. No duplicate rendering loops.
- Use sensible tone mapping, physically coherent lighting, ambient fill, high-quality composition, selective glow, shadow budgeting, and fog.
- Keep large environments batched/instanced; avoid per-frame geometry recreation and leaking GPU resources.
- Choose LOD or draw-distance trimming for set dressing; include adjustable quality presets or automatic pixel-ratio cap.
- Use original procedural shaders/materials, but preserve a compatible fallback if experimental GPU paths fail.

## 3. Recommended project layout (adapt as needed)

```text
/
├── docs/
│   ├── GAME_DESIGN.md
│   ├── IMPLEMENTATION_PLAN.md
│   ├── DEVELOPMENT_NOTES.md          # Added by agent: decisions, controls, verification
│   └── LICENSES.md                   # Third-party assets if any
├── public/
│   └── assets/                       # Optimized, original or licensed assets
├── src/
│   ├── main.ts                        # Bootstrap, DOM, renderer init
│   ├── app/GameApp.ts                  # Lifecycle and subsystem composition
│   ├── core/                           # Loop, events, state, seeded RNG, config
│   ├── input/                          # Keyboard and optional gamepad abstraction
│   ├── racing/                         # Rules, checkpoints, laps, placement, results
│   ├── vehicles/                       # Vehicle definition, physics, player, AI
│   ├── track/                          # Splines, surface mesh, frames, progress
│   ├── world/                          # Sectors, scenery, props, hazards
│   ├── graphics/                       # Camera, render, particles, materials, lighting
│   ├── audio/                          # Audio manager, engine/drift/boost/collision
│   ├── ui/                             # HUD, menus, settings, results
│   └── data/                           # Tunable configs, track definitions
├── tests/                              # Pure logic tests
├── index.html
├── vite.config.ts
├── tsconfig.json
└── package.json
```

This is a **logical reference**, not a demand for dozens of tiny classes. Keep files/cohesion pragmatic. The agent should own code organization.

## 4. Essential data contracts

These are examples of expected conceptual contracts, not mandatory exact types:

```ts
type GamePhase = 'boot' | 'menu' | 'countdown' | 'racing' | 'paused' | 'finished';

type VehicleId = string;

interface VehicleTuning {
  acceleration: number;
  topSpeed: number;
  brakeStrength: number;
  steeringResponse: number;
  driftGrip: number;
  boostAcceleration: number;
}

interface VehicleTelemetry {
  speed: number;
  normalizedLateralOffset: number;
  slipAngle: number;
  driftCharge: number;
  boostCharge: number;
  isBoosting: boolean;
}

interface RacerProgress {
  vehicleId: VehicleId;
  lap: number;
  nextCheckpoint: number;
  routeDistance: number;
  finishedAt?: number;
}

interface TrackSample {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  normal: THREE.Vector3;
  binormal: THREE.Vector3;
  width: number;
  bankRadians: number;
  distanceAlongTrack: number;
}
```

Track definitions must distinguish geometry from logical race progress. The same sampling data should drive surface generation, hover alignment, AI look-ahead, checkpoints, camera suggestions, and obstacle placement where practical.

## 5. Main engineering design

### 5.1 Track and orientation
Use a deliberately authored closed spline or compatible curve network, resampled by arc length for stable distances. Compute smooth, consistent local frames (e.g. parallel-transport-style frames) and apply controlled banking. Beware twists/flips at near-vertical segments; validate continuity across the loop seam. Generate the road surface as a swept ribbon with width, guard rails, support geometry, and material bands. Add curve-radius checks to avoid impossible corners at the intended speed.

**MVP design constraint:** Strong sweeping turns, banks, rises, and dramatic vertical transitions are welcome. Fully inverted or arbitrary wall-riding is a **stretch feature**, not a prerequisite for playable stability. If gravity changes are used, make them scripted and robust, not physically chaotic.

### 5.2 Vehicle physics
Arcade vehicle controller integrates longitudinal speed, lateral offset or world-space velocity, steering yaw, friction/drag, banking/gravity alignment, and hover-suspension smoothing. Use well-defined acceleration/steering profiles and tunable speed-dependent grip. Drift changes lateral grip and heading response; boost increases thrust with controlled speed cap and temporary visual/audio surge. Obstacles impose impulse/speed loss without deadlocks. Provide a safe reset to recent validated checkpoint.

**Critical design choice:** The agent must decide between (a) track-local coordinate driving with projected movement or (b) fully world-space motion with track-contact probes. Both are viable; prioritize enjoyable handling, predictable checkpointing, and AI compatibility. Do not blend the two indiscriminately.

### 5.3 Racing rules
Ordered checkpoints per lap, anti-skip logic, finish-line crossing direction, lap times, race state, placement ranking, and position change events. Ranking sort: finished order first; otherwise valid lap + next checkpoint + legal progress on current segment. For loops/shortcuts, compare topological path progress, not straight-line proximity. Reset must preserve race integrity.

### 5.4 AI racers
Start with spline-aware opponents using look-ahead, target speed from curvature, lane offset, rival avoidance, overtaking decisions, and stable control commands. Competitor skill profiles change preferred speed, braking points, error rates, and aggression. Simulate competitor collisions or speed penalties where visually appropriate. Avoid perfect follow-the-centerline trains; introduce human-like spacing and occasional believable errors.

### 5.5 Procedural environment
Single **The Spindle** authored macrotrack. Use seeded prop population rules based on per-sector descriptors and bounding volumes. Hero structures are intentionally composed, with large visual silhouettes and correct proportions. The procedural engine fills industrial repeaters, conduits, suspended debris, light arrays, background structures, and rings. Avoid spawning obstacles in the raceable corridor or occluding upcoming turns. The run should be reproducible from a seed for testing.

### 5.6 Art and audio
Build one recognizable original craft (VANTA-7) with detailed silhouette and animated thrusters before extending to rival liveries. Prefer physically readable shaders to indiscriminate full-screen effects. Create original audio cues through synthesis and/or licensed samples; wire them to actual vehicle telemetry and race events. Sound and VFX should be event-driven where possible rather than constantly spawning per-frame objects.

### 5.7 Interface/accessibility
Responsive menus with functional Play, Retry, Resume, Restart, Sound, Motion Effects, and Quality controls. Browser focus blur should automatically pause or prevent runaway input. Keep typography clear against a bright or dark scene. Respect reduced-motion preferences where feasible. Display control help at first launch and in pause menu.

## 6. Production sequence and executable gates

### P0 — Workspace foundation and runnable skeleton
**Build:** Vite + TS strict + Three.js; single canvas, responsive resize, proper disposal/lifecycle, simple test scene, main menu to enter a running state; baseline docs and scripts.

**Gate:** `npm install`, `npm run dev`, `npm run typecheck`, and `npm run build` succeed. Browser displays a scene without console errors. State change Menu → Racing → Pause/Resume works. No elaborate art necessary yet.

### P1 — The driving prototype (first non-negotiable milestone)
**Build:** VANTA-7 craft prototype; playable route with road/rails and two or more types of turns; camera; W/S/A/D controls, drift, boost, recover; vehicle speed and boost telemetry; collisions/edge logic.

**Gate:** An operator can drive a complete closed lap without falling through geometry or becoming permanently stuck. Boost and drift produce immediately discernible gameplay behavior. Frame-rate variations do not drastically change vehicle motion. Recovery is reliable. **Do not proceed to major scenery work if driving is not fun.**

### P2 — Real competitive racing
**Build:** Racer progress and checkpoints, start countdown, lap counting, timer, five rival racers, placements, finish/results, restart. AI includes target speed, braking, lateral variation, passing, and recovery. Validate edge cases.

**Gate:** Two-lap race completes with accurate rank/time and valid restart. AI visibly advances and overtakes. The player cannot skip checkpoints to win. Pausing freezes timers and AI; blur handling is safe. A clean retried race has no duplicated opponents or event listeners.

### P3 — Environment and visual leap
**Build:** Replace placeholder route with **The Spindle**, three sectors, colossal architecture, procedural prop system, sky/horizon, atmospheric depth, strong directional lighting; detailed VANTA-7; readable rival liveries. Add unique start line and sector set pieces.

**Gate:** First 30 seconds of driving look recognizably like a complete original sci-fi racing game. Every sector has its own landmark and palette variation. Turns and hazards remain readable at speed. Visual detail does not break collision and track logic. No plain prototype cubes dominate final footage.

### P4 — Racing feel, VFX and audio
**Build:** Thruster animation, adaptive FOV, camera follow smoothing, speed/dust particles, controlled glow, drifting sparks, boost trails, scrape impacts, ambient machinery, synthesized/license-cleared engine and race cues, hazard warning. Tune controls with actual gameplay.

**Gate:** The experience is enjoyable in motion and responds correctly to acceleration, drift, collisions and boosts; effects do not obscure the track. Sound begins correctly after user interaction. At least one overtaking moment and hero environment shot can be recorded in gameplay.

### P5 — UI, polish, resilience and shippable vertical slice
**Build:** Finished menus, racing HUD, results, settings, restart state hygiene, loading behavior, performance presets, keyboard guidance, deployment configuration, smoke tests, final optimization.

**Gate:** Fresh browser session → Play → 2-lap race versus 5 AI → Finish → Results → Retry → Finish, without page reload or blocking errors. Production build works locally and can be hosted as a static site. Controls/motion/volume/quality work; resources do not accumulate after retries.

### P6 — Stretch only after P5 passes
Evaluate, in this order:
1. One genuinely useful alternative route with correct checkpoint topology.
2. Time trial mode and best-lap persistence.
3. Phase Surge lateral maneuver and/or a memorable scripted track transition.
4. Controller support and an additional craft tuning class.
5. Performance ghost/replay, after correctness tests.

The agent should choose a small number of impactful stretch items rather than implementing all of them shallowly.

## 7. Quality gates and testing protocol

**Required scripts (equivalent commands allowed):** `dev`, `typecheck`, `test`, `build`, and optionally `lint` and `preview`.

**Automated logic tests:**
- Track spline arc-length sampling and nondegenerate frames.
- Seam continuity at the closed-loop boundary.
- Checkpoint ordering and invalid-lap rejection.
- Race ranking and finish order including ties/edge cases.
- Deterministic seeded environment generation.
- Boost charge/cost boundaries and vehicle parameter invariants.
- Pause/resume/restart and event listener state safety where practical.

**Manual or browser automation smoke tests:**
- Fresh load, visible menu and scene.
- Countdown begins correctly; no input lockups.
- Player can complete two laps, collide, recover, drift and boost.
- Five rivals move, follow the route, compete and finish.
- Visuals remain visible and UI remains legible on typical desktop viewports.
- No recurring console exceptions, black screen, runaway resources or broken audio.
- Restart and exit to main menu work repeatedly.
- Build can be previewed without dev server assumptions.

**Performance targets (targets, not fabricated guarantees):**
- Aim for 60 fps at 1080p on a typical desktop GPU at an appropriate quality preset.
- Provide a lower preset for weaker hardware; seek 30+ fps there.
- Avoid high object/draw-call counts, excessive real-time shadows, costly full-screen effects, and per-frame allocations.
- Record actual measured performance on the agent's test hardware if available; otherwise label performance unmeasured.
- Use renderer pixel ratio cap, geometry instancing, object pooling, and controlled particle budgets.

**Visual verification:** Use a browser screenshot/capture tool when available and inspect rendered results, not just code. If no browser inspection is available, state that limitation and provide the user a precise manual verification checklist. Never claim gameplay or visual verification that was not actually performed.

## 8. Risk register and resolutions

| Risk | Why it matters | Mitigation |
|---|---|---|
| Beautiful but unplayable demo | Polish masks weak core mechanics | P1/P2 gates precede full art pass |
| Hover physics instability | Rigid-body systems can produce uncontrollable motion | Arcade controller, stable tick, checkpoint recovery |
| Track twists and wrong orientation | Banking/closed splines can flip frames | Parallel transport or equivalent, seam tests, playtest |
| AI drives perfectly/teleports | Unconvincing racing and unfair placement | Curvature-based speed, lane strategy, bounded behavior |
| Procedural scenery obstructs gameplay | Spectacle conflicts with racing readability | Clearance volumes, sector composition and controlled seeds |
| Browser rendering compatibility | WebGPU/advanced post effects vary by device | Begin with WebGL-compatible renderer; evaluate WebGPU separately |
| Frame-rate drops | Instancing, materials, particle overuse | Quality profiles, profiling, LOD, pooled VFX |
| Project becomes overengineered | Excess patterns slow vertical slice | Only abstractions reused or truly needed |
| Race reset leaks state | Retries multiply listeners, meshes, or audio | Lifecycle/dispose strategy, repeat-restart smoke test |
| IP similarity | User references a licensed franchise | Original names, geometry, art, audio, lore, and presentation |

## 9. Agent autonomy and execution rules

Astra High should:
- Act as an empowered senior lead developer and make reasonable design choices without repeated micro-approvals.
- Maintain a functioning project; prefer one high-quality integrated implementation to many unfinished feature stubs.
- Inspect actual outputs, including browser visual results, and proactively fix obviously weak composition/handling.
- Reuse or create procedural geometry, shaders, and original sound to achieve a coherent polished look efficiently.
- Keep architecture modular enough for expansion while avoiding premature ECS/framework complexity.
- Revise the phase plan as needed when a real blocker appears, but document the deviation briefly.
- Do not spend large amounts of time on nonessential libraries, CI setup, or test infrastructure at the expense of gameplay.
- Deliver code, assets, reproducible commands, honest verification notes, and a concise project summary.
- Never silently substitute a decorative scene for a complete playable race.

## 10. Final deliverables

1. Complete project source code in the active workspace, including `package.json` and all locally referenced assets.
2. A working `npm run dev` experience and successful optimized `npm run build`.
3. `docs/DEVELOPMENT_NOTES.md` identifying major choices, implemented features, any deferred scope, and run/deploy commands.
4. `docs/LICENSES.md` if any third-party art/audio/fonts are used.
5. Clear instructions for local playback and optional GitHub Pages deployment.
6. A compact validation report: tests performed, manual browser checks actually executed, known limitations, and performance data if measured.
7. A playable vertical slice that meets the mandatory GDD definition of done.

## 11. Suggested initial handoff prompt for Astra High

> You are the senior lead game developer and technical/art director for RIFT//RUNNER: Fracture Circuit. Read `docs/GAME_DESIGN.md` and `docs/IMPLEMENTATION_PLAN.md` in full. Build the game in the active workspace using TypeScript (strict), Three.js and Vite. Own implementation, original procedural content, shaders, audio, UI, racing feel, and verification. Preserve the GDD's vision and vertical-slice acceptance criteria. Work autonomously, prioritizing a playable, satisfying race before decorative scale. Complete the plan progressively, keep the project runnable, and make meaningful artistic/technical decisions without asking for routine approvals. When you finish, provide build commands, verified features, limitations, and a brief summary of any deviations. Do not claim validation you have not executed.

---

### Technical reference links
- [Three.js manual: WebGPURenderer](https://threejs.org/manual/pages/webgpurenderer)
- [Rapier JavaScript: Controllers](https://rapier.rs/docs/user_guides/javascript/character_controller/)
- [Rapier JavaScript: Rigid Bodies](https://rapier.rs/docs/user_guides/javascript/rigid_bodies/)
- [Vite guide](https://vite.dev/guide/)
- [Vite static deployment](https://vite.dev/guide/static-deploy.html)
