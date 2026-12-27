# RIFT//RUNNER: FRACTURE CIRCUIT
## Game Design Document (GDD)

**Version:** 0.1 — Creative and gameplay foundation  
**Date:** 2026-11-05  
**Genre:** Single-player, arcade anti-gravity racing with physical rivalry  
**Platform:** Desktop web browser; static build compatible with GitHub Pages  
**Engine/stack:** TypeScript + Three.js (implementation detail specified separately)  
**Production lead:** Astra High acting as senior lead developer and creative technical director  
**Status:** Approved direction for initial production; implementation may improve details while preserving core pillars.

> **One-line pitch:** Race exotic anti-gravity machines through colossal, unstable megastructures, mastering high-speed drifting, boost management, gravity-bending track sections, and ruthless physical overtakes.

## 1. Vision and inspirational boundary

**Inspirational reference:** *Star Wars: Galactic Racer* for kinetic vehicle racing, vivid environments, dangerous routes, and competitive rivals. The reference is about *experience*, not content. RIFT//RUNNER must be **original IP**: no Star Wars characters, planets, logos, ship silhouettes, exact track layouts, soundtrack, branded terminology, or copied UI.

**Player promise:** Within the first 15 seconds of gameplay, the player should understand the fantasy of piloting an extremely fast machine through a gigantic sci-fi landscape. Within a minute, they should encounter a meaningful overtake, at least one visually striking set piece, and a boost/drift decision.

**Genre clarity:** A race first, not an endless runner, combat arena, or tech demo. It has a track, competition, timing, placement, finishing order, restartability, and readable race rules. The `RIFT//RUNNER` name does not imply autorun movement: the player controls throttle, braking, steering, drift, and boost.

### Five design pillars
1. **Handling is king.** Steering and drift feedback must feel immediately responsive, skillful, and recoverable.
2. **Scale at speed.** A memorable giant-world aesthetic that makes racing feel perilous and cinematic.
3. **Rivalry.** Visible AI competitors that take lines, overtake, pressure the player, and react to collisions.
4. **Integrated audiovisual impact.** Speed, camera, engine, traction, collision, boost, particles, lighting, and HUD work together.
5. **A real game loop.** Start, race, finish, results, retry; no empty sandbox masquerading as a finished game.

## 2. Original setting and artistic identity

The **Riftline Circuit** is an outlaw racing league inside the ruins of an interstellar energy-transfer network. Ancient gravitational machinery once connected artificial worlds. The surviving structures now form dangerous courses where racers challenge each other for prestige and salvage rights. Exposition is minimal: convey the world through architecture, crowds of maintenance drones, industrial signals, and a strong start-line presentation.

**Visual identity: “industrial monumentality meets impossible physics.”**
- **Architecture:** charcoal monoliths, immense interlocking rings, suspension pylons, turbine galleries, exposed conduits, scaffold bridges, relief-cut metallic walls.
- **Color:** graphite and titanium base; bright **cyan/ice-blue** navigation lighting; **burnished amber** racing markers and exhaust; restrained **magenta/violet** rift anomalies. Make environments legible in daylight as well as darkness. Avoid uniform neon strips everywhere.
- **Materials:** worn metal, ceramic race barriers, translucent force membranes, weathered stone, illuminated tracks, sparking power lines.
- **Atmosphere:** distant planetary horizon, suspended debris, directional sunlight, immense haze-filled voids, moving clouds and subtle volumetric-like fog effects.
- **Silhouettes:** original craft, not podracers. Compact hovering hulls with an angular wing/chassis and **three magnetic ring-rotor thrusters** integrated into the frame; no long dangling twin engine pods or cockpit-connected cables.
- **Audio:** layered synthetic turbine howl, granular wind, magnetic resonance, boost ignition, metallic impacts, synthesized race-start motifs. Entirely original or properly licensed audio.

### Initial racetrack: THE SPINDLE
A curated **closed circuit** circling a derelict gravity refinery. Three seamless visual sectors in **one track**, not three separate environments:
1. **Ignition Docks** — start gantry, massive power cores, dense pipes, industrial shafts, close racing walls.
2. **Skybreak Causeway** — open sweeping curves suspended over a distant planet, gigantic moving rings and exposed edges; strong horizon and sense of scale.
3. **Fracture Vault** — gravity anomaly chamber, spectacular banking, illuminated gates, compressing corridor and final high-speed sprint back to docks.

**Important:** Create a coherent route from intentional spline/control-point layout. Seeded procedural assembly should populate secondary architecture, billboards, cables, rings, props, debris, and distant scenery. Pure random tracks are not a requirement for v0.1 and must not undermine racing quality.

## 3. First playable experience (V0 vertical slice)

**Mandatory playable scope:**
- One polished, closed-loop racetrack, visually different in three sectors.
- One original playable craft: **VANTA-7**.
- Player versus **five AI rival vehicles** using shared visual architecture with distinct liveries and handling profiles.
- One race mode: **Circuit Race** (default **two laps**, tuned to approximately **2–4 minutes** total; actual time set by playtesting).
- Functional countdown, placement (1st–6th), lap/checkpoints, timer, finish line, results, restart, pause and settings.
- Arcade handling: throttle, brake, steer, drift, boost, collisions, respawn/track recovery.
- Boost obtained through clean performance (drifting, close passing, and optional energy strips). No upgrade progression is required initially.
- Obstacles: at least one telegraphed moving gate and one dangerous track-edge or hazard zone.
- Ambient racing soundtrack or original rhythmic underscore and cohesive responsive SFX (asset-licensed or synthesized).
- Camera, effects, lighting, scene composition, and UI that look intentionally designed rather than developer primitives.

**Stretch only if core experience is already polished:** single alternate shortcut, dynamic event mid-race, time trial, one additional vehicle, gamepad support, photo mode, simple performance ghost, one original rival signature move.

**Explicitly not V0:** multiplayer, online accounts, open world, persistent shops, detailed career campaign, full procedural infinite tracks, complex destructible architecture, dozens of craft, licensed assets, backend leaderboards, or a weapon-based shooter combat layer.

## 4. Core player experience

### A. Game loop
Launch screen → Play → cinematic start-line framing → 3-2-1 countdown → two-lap race → finish/results panel → Retry / Main Menu. Retry should require no page refresh. Pausing should freeze gameplay and present Resume / Restart / Settings / Quit.

### B. Vehicle handling
Model must be **arcade-first**, not realistic rigid-body fidelity for its own sake.
- **Throttle:** deliberate buildup from standstill; top speed makes environments rush by.
- **Steering:** precise at low speed, stable at high speed; readable turn response.
- **Brake:** allows controlled tighter turns and avoids chaotic accidental spins.
- **Drift:** a deliberate cornering mode with yaw-slip control; skilled drift charges boost energy.
- **Boost:** short intense acceleration and strong audiovisual response; consumes a renewable meter.
- **Hover:** the vehicle gently follows track height, tilt, and banking. Hover bounce is controlled, not floaty.
- **Collisions:** scraping the side barrier gives sparks, camera response, and speed penalty; hard hits are stronger but recoverable.
- **Recovery:** if off-route or stuck, reset to the last safe checkpoint with a modest time penalty and no race-position exploit.

**Prototype control mapping (rebindable later):** W/Up throttle; S/Down brake; A/D or Left/Right steer; Space drift; Shift boost; R recover; Escape pause; Enter select. Protect against browser key scrolling and focus loss.

**Steering/power meter feedback:** More boost is earned from good driving than from passive waiting. Never create a runaway loop where the fastest player becomes arbitrarily faster due to unlimited boost.

### C. One signature mechanic: PHASE SURGE (stretch for V0)
A short, charged **phase-shear maneuver** in which the craft rapidly shifts laterally along the track tangent, leaving refractive trails. This provides a distinctive racing identity and allows daring lane changes. Keep it out of the initial gate until drift/boost/AI are working. Do not use phasing to clip through collision and checkpoints; implementation should be deterministic and fair.

### D. Race rules
- Fixed lap count and explicit start/finish line.
- Ordered checkpoint validation prevents cutting track, backtracking exploitation, and incorrect lap increments.
- Position derived from lap progress + path/circuit progress, not distance to start line alone.
- Finishing state stops timer, determines placement, and produces accurate results.
- AI and player share the same course/path progress and race rules.
- Optional shortcut (later) must rejoin a valid checkpoint graph.

### E. Rivals
Five visibly competing AI racers with differentiated **speed, cornering, aggression, consistency, and preferred passing side**, not merely fixed-speed vehicles on rails. They should:
- choose a target lane, approach corners appropriately, and avoid obstacles where practical;
- visibly pass one another and the player, with context-sensitive defensive maneuvering;
- react to scrapes and impacts with fair speed consequences;
- have bounded, subtle rubber-banding only if needed for race drama;
- never teleport while visible, cut checkpoints, or behave as infinite perfect-speed pursuers.

### F. Hazards and stakes
- **Shutter gates:** visible warning light/sound before movement; pass timing matters.
- **Unstable edge:** lane narrows or track edge becomes dangerous; off-track triggers recoverable fall/respawn.
- **Rift turbulence:** mainly visual/environmental in V0; optional modest handling modulation only if fair and telegraphed.

## 5. Camera, UI, effects, audio

### Camera
Third-person chase camera with spring/damping, speed-based distance and FOV, slight anticipatory corner look-ahead, boost punch, subtle impact shake. Avoid unpleasant steering oscillation, horizon jitter, and camera clipping. Offer reduced camera shake/motion effects settings. Typical reference FOV can move from ~65° to ~82° but must be tuned in playtests.

### HUD
- Speed prominently visible; boost meter with clear available/charging state.
- Race position (1/6), lap (1/2), current time, last/best lap if relevant.
- Small **directional racing guidance** through ribbons/track arrows rather than a complex minimap.
- Start countdown, overtaking indicators, hazard alerts, finish panel.
- Pause and results screens with strong typography and cohesive visual hierarchy.

### VFX priorities
1. Distinctive thruster plumes and engine rotor motion.
2. Speed streaks, atmospheric particles, controlled camera FOV response.
3. Drift sparks/dust and tireless magnetic skid trails.
4. Boost flare, distortion, heat bloom, chromatic accent used sparingly.
5. Collision sparks, brief screen-space impact feedback and debris.
6. Far-field animated architecture, rift anomaly motion, sky and fog parallax.

Use instanced geometry, GPU-suitable particles, and procedural materials rather than thousands of independent draw calls. Keep performance and visual legibility in view.

### Audio priorities
Engine RPM/pitch follows speed and throttle; drift has a magnetic-grit signature; boost has ignition and sustained high-frequency pressure; collision and checkpoint cues remain distinguishable. Audio starts after first user gesture and obeys mute/volume settings. No copyrighted soundtrack replication.

## 6. Difficulty and feel targets

The opening lap teaches acceleration, sweeping turns, and boost. A first-time player should be able to complete a race without perfect driving. Winning should require at least competent steering, drifting, and a few good overtakes. Difficulty adjustments can change AI profile and boost economy rather than disabling collision.

**Feel evaluation (subjective acceptance):**
- 10 seconds driving is enjoyable even without opponents.
- Straightaways feel very fast; curved sections remain navigable.
- Boost produces a noticeable, controllable surge.
- Overtakes are visible and satisfying.
- Collisions communicate severity rather than arbitrarily stopping the vehicle.
- Environment reveals at least two memorable hero shots during one lap.

## 7. Visual asset strategy

**Procedural-first with selective authored assets:**
- Generate primary track mesh from splines and longitudinal sample frames.
- Generate modular race barriers, structural ribs, bulkheads, arches, shafts, suspension beams, and debris placements.
- Model vehicle body with detailed parametric geometry or create original authored glTF as beneficial; no plain cubes posing as final art.
- Use a small number of reusable textures/materials and emissive maps; prioritize well-composed lighting.
- Imported sounds/fonts/models must have a documented license and attribution if required.
- Avoid intellectual-property-confusing visual references.

## 8. Expansion roadmap (post-V0, not a commitment)

**V1: Championship build** — two additional circuits with distinct environments; three craft classes; vehicle customization; structured events; replay/ghost system; accessibility settings and controller support.

**V2: Spectacle systems** — one scripted environmental transformation race, reactive weather, shortcut route networks, signature rivals, more complex spectator drones, improved atmosphere and cinematic replay camera.

**V3: Longer-term possibilities** — career progression, modular league, challenge events, local split options if feasible, or online play only after the standalone game is excellent. Treat multiplayer as a distinct major production effort.

## 9. Definition of done for the first playable

The player can launch the page, understand controls, click Play, race against five actual competitors for two valid laps, use steering/drift/boost, encounter hazards, finish with trustworthy placement and timing, inspect results, restart, pause/resume, and race again. All of this is visually coherent, audible, free of blocking errors, and performs acceptably on a normal desktop browser.

The experience should be presentable in an uninterrupted **60–90-second gameplay recording** showing the start, a turn, an overtake, a boost, an environmental set piece, and the HUD.

---

### Design and technical references
- [Star Wars: Galactic Racer — official overview](https://www.starwars.com/games-apps/star-wars-galactic-racer) — inspiration for pace, rival competition, and circuit variety only.
- [Three.js documentation](https://threejs.org/docs/) — graphics and scene framework.
- [Rapier JavaScript docs](https://rapier.rs/docs/user_guides/javascript/) — optional physics/collision support.

**Interpretation rule:** Astra may improve details and propose better implementations, but must preserve the original-IP boundary, fun-first arcade racing, track readability, and the mandatory vertical-slice completion criteria.
