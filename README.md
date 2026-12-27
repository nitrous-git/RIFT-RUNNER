# RIFT//RUNNER — Fracture Circuit

An original single-player anti-gravity racing vertical slice built with TypeScript, Three.js and Vite. Pilot the VANTA-7 through **The Spindle**, a 6.23 km gravity refinery circuit, against five rival pilots for two laps.

## Play the included build

**Windows:** extract the entire ZIP, then double-click `START_GAME.cmd`. Requires Node.js 22.12+ or Node.js 24. Keep the server window open while playing.

**Any desktop platform:** from this folder, run:

```sh
node tools/serve.mjs --open
```

Then open <http://localhost:4173> if your browser does not open automatically. The included `dist/` is already compiled; playing it requires no npm installation and makes no third-party asset requests. Use a modern hardware-accelerated browser with **WebGL 2**. Opening `dist/index.html` directly with `file://` is not supported.

## Develop

```sh
npm ci
npm run dev
```

The terminal prints the local development URL. All game code is under `src/`.

```sh
npm run typecheck
npm test
npm run build
npm run preview
```

`npm ci` requires internet once to install the versions in `package-lock.json`. After installation, the game and builds use local dependencies. `node_modules/` is intentionally excluded from the ZIP.

## Controls

| Input | Action |
| --- | --- |
| W / Up | Throttle; hold to accelerate |
| S / Down | Brake |
| A / D or Left / Right | Steer |
| Space + steer | Drift; charges boost |
| Shift + throttle | Boost |
| R | Recover at your last checkpoint, losing progress and charge |
| Escape | Pause / resume |
| Enter | Start / retry / resume |

Steer into bends to counter outward drift. Brake before the tight turns. Shutters sweep across lanes; pass to either side. Exposed Skybreak edges can force recovery. Touch buttons are included as a convenience; desktop keyboard is the primary target.

## Included

- Authored closed spline with banking, elevation, a tapered exposed bridge, road markings and turn guidance.
- Ignition Docks, Skybreak Causeway and Fracture Vault sectors; procedural refinery rings, towers, debris and original craft geometry.
- Five AI opponents with varied speed, braking, passing lanes and aggression; shared collisions and ordered checkpoint rules.
- Countdown, position, lap timing, two-lap finish/results, pause, restart, settings and focus-loss pause.
- Drift charge, boost, overtaking rewards, wall scrapes, two moving shutters and recovery.
- Synthesized turbine/wind/drift sounds, original rhythmic synth underscore, event cues, animated rotors, exhaust and sparks.
- Volume/mute, reduced motion and resolution presets saved locally where available.

## Verification status

**18 automated tests pass**, including two complete races with restart, a slower-player race in which all rivals finish, progress integrity, geometry, boost/braking, recovery, pause and scene resource reuse. Strict TypeScript and the Vite production build pass.

**Desktop visual/handling/audio acceptance is still pending.** The available preview browser rejected WebGL context creation, so there was no rendered gameplay playtest or measured GPU frame rate in this environment. Automated driving confirms the loop works; it does not establish that human steering, visual composition or audio balance is final. See `docs/VALIDATION.md` for exact evidence and a short playtest checklist.

## Static hosting / GitHub Pages

Upload the **contents** of `dist/` to a static host. The Vite configuration uses a relative base (`./`) and has no client-side URL routes, so it also works beneath a GitHub Pages repository subdirectory. To update the hosted game, rebuild and replace the output. No backend, accounts, CDN assets or API keys are needed. Nothing was committed to your repositories or publicly deployed.

Read `docs/DEVELOPMENT_NOTES.md` for implementation choices, tuning points and deferred scope.
