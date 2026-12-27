# RIFT//RUNNER

[Play in your browser](https://nitrous-git.github.io/RIFT-RUNNER/)

Race the **Kestrel 07** against five rivals across two laps. Hold **W + Shift** during the countdown for a boosted start. The turbines reach 518 km/h under normal thrust and 778 km/h in overdrive. Drift through a bend or pass a rival cleanly to recharge.

![Kestrel 07 accelerating alongside a rival at The Spindle](docs/screenshots/spindle.jpg)

## Circuits

| Circuit | Lap length | Features |
| --- | ---: | --- |
| [The Spindle](https://nitrous-git.github.io/RIFT-RUNNER/?circuit=spindle) | 6.23 km | Orbital elevators, a rotating gravity refinery and the Fracture Vault |
| [Sunder Mesa](https://nitrous-git.github.io/RIFT-RUNNER/?circuit=desert) | 6.53 km | Sandstone arches, drifting sand and a high desert pass |
| [Iron Tide](https://nitrous-git.github.io/RIFT-RUNNER/?circuit=industrial) | 7.27 km | Turbine halls, steam plumes and elevated shipyard turns |

Click a course or use the arrow keys on the starting screen. Each circuit has three sectors, 24 ordered checkpoints per lap, two moving shutters and an exposed bridge.

![Boosting out of a sandstone arch on Sunder Mesa](docs/screenshots/desert.jpg)

## Controls

| Input | Action |
| --- | --- |
| W / Up | Accelerate |
| S / Down | Brake |
| A / D or Left / Right | Steer |
| Space + steer | Drift and charge boost |
| Shift + throttle | Boost |
| R | Recover at the last checkpoint with a charge penalty |
| Escape | Pause or resume |
| Enter | Start or activate the focused menu option |

Touch controls are also available. Desktop keyboard is the primary target. Pass either side of the moving amber shutters. Use the curve markers to anticipate bends and brake before a tight turn. Impacts reduce speed and briefly limit thrust.

## Run locally

Use a hardware-accelerated WebGL 2 browser. The included `dist/` runs without installing packages. Use Node.js 22.12+ and double-click `START_GAME.cmd` on Windows, or run the following command from the repository root.

```sh
node tools/serve.mjs --open
```

Open <http://127.0.0.1:4173/> if the browser does not launch. Keep the server open while playing. The model loads over HTTP, so opening the HTML directly from disk is unsupported.

![Twin turbine drive at maximum boost in Iron Tide](docs/screenshots/industrial.jpg)

## Rendering and settings

High uses an HDR scene buffer, a procedural sky and matching reflection probe, soft shadows, emissive bloom, ACES filmic tone mapping, FXAA, exhaust refraction and peripheral speed blur. A lighter direct-rendering path is used when HDR targets are unavailable. Low bypasses the postprocessing chain and the dynamic shadow pass. Both settings adapt resolution to frame time. Reduced motion cuts camera banking and switches off speed blur, boost zoom, streaks and impact shake.

## Development

```sh
npm ci
npm run dev
npm run typecheck
npm test
npm run build
npm run preview
```

The production output uses relative URLs. Deploy the contents of `dist/` together with the Three.js license. Keep the `vehicles/` folder beside `assets/`. The published version is served from the `gh-pages` branch.

### Blender vehicle pipeline

Run the following command from the root with Blender 5.3. It rebuilds `public/vehicles/kestrel.glb` and optionally writes an editable Blender scene. The script resets the background session before generating the vehicle.

```sh
blender -b -t 4 --factory-startup -P tools/build_pod.py -- --source kestrel.blend
```

The model uses eight material batches and 31,188 triangles. The script bakes ambient occlusion and wear into vertex colors. Engine and coupler coordinates in `src/pod.ts` match the exported model's Y-up, +Z-forward space. Rebuild the site after exporting.

See [validation and limitations](docs/VALIDATION.md) and [licenses](docs/LICENSES.md).
