# RIFT//RUNNER

[Play in your browser](https://nitrous-git.github.io/RIFT-RUNNER/)

Pick the **Mantis 09** or the **Kestrel 07** and race five rivals over two laps. Hold **W + Shift** through the countdown for a boosted start. The Mantis and Kestrel share the same handling and speed limits.

- **907 km/h at full surge.** A boosted launch reaches 400 km/h in 0.47 seconds.
- **778 km/h with an empty meter.** Keep holding Shift to stay in boost. You never have to wait for a cooldown.
- **Drift to refill on the move.** Hold Space and steer through a bend, even while boosting. Clean overtakes restore 25% surge. Lifting off boost restores 34% per second.
- **518 km/h on throttle alone.** Brake to tighten your line or avoid shutters.

## Jumping the gaps

The main track is 48 m wide, with 36 m of deck on the exposed bridge. Each lap has three different launch ramps. Teal chevrons signal takeoff. The gaps grow from about 184 m to 316 m. The strip supplies enough lift to cross at cruising speed. Boost before the lip to fly higher and farther, reaching about 420 m on the longest jump.

Steer in flight with A and D. The white marker estimates where you will land if you release the steering controls. Keep it in the teal center zone for **+35 surge**. Miss the platform and you get another run at the ramp. The six pilots all use the same launch and landing rules.

![Mantis 09 over the canyon on Sunder Mesa](docs/screenshots/canyon-flight.jpg)

![Crossing the turbine bay on Iron Tide](docs/screenshots/turbine-flight.jpg)

![Mantis 09 in the garage](docs/screenshots/mantis.jpg)

![Mantis 09 at full surge on The Spindle](docs/screenshots/spindle.jpg)

## Circuits

| Circuit | Lap length | Features |
| --- | ---: | --- |
| [The Spindle](https://nitrous-git.github.io/RIFT-RUNNER/?circuit=spindle) | 6.23 km | Orbital elevators, a rotating gravity refinery and the Fracture Vault |
| [Sunder Mesa](https://nitrous-git.github.io/RIFT-RUNNER/?circuit=desert) | 6.53 km | Sandstone arches, drifting sand and a high desert pass |
| [Iron Tide](https://nitrous-git.github.io/RIFT-RUNNER/?circuit=industrial) | 7.27 km | Turbine halls, steam plumes and elevated shipyard turns |

Choose either vehicle below the course list. [Launch with the Kestrel](https://nitrous-git.github.io/RIFT-RUNNER/?craft=kestrel) for blue exhaust and a low-profile hull. Click a course or use the arrow keys on the starting screen. Each circuit has three sectors, 24 ordered checkpoints per lap, two moving shutters and an exposed bridge.

![Racing through the sandstone canyon on Sunder Mesa](docs/screenshots/desert.jpg)

## Controls

| Input | Action |
| --- | --- |
| W / Up | Accelerate |
| S / Down | Brake |
| A / D or Left / Right | Steer on track and in flight |
| Space + steer | Drift and charge surge |
| Shift + throttle | Unlimited boost |
| R | Recover at the last checkpoint with a charge penalty |
| Escape | Pause or resume |
| Enter | Start or activate the focused menu option |

Touch controls are also available. Desktop keyboard is the primary target. Pass either side of the moving amber shutters. Use the curve markers to anticipate bends and brake before a tight turn. Impacts reduce speed and briefly limit thrust.

## Run locally

Use a hardware-accelerated WebGL 2 browser. The included `dist/` runs without installing packages. Use Node.js 22.12+ and double-click `START_GAME.cmd` on Windows, or run the following command from the repository root.

```sh
node tools/serve.mjs --open
```

Open <http://127.0.0.1:4173/> if the browser does not launch. Keep the server open while playing. Vehicle geometry loads over HTTP, so opening the HTML directly from disk is unsupported.

![Twin turbine drive at maximum boost in Iron Tide](docs/screenshots/industrial.jpg)

## Rendering and settings

High uses an HDR scene buffer, a procedural sky and matching reflection probe, soft shadows, half-resolution ambient occlusion and sun shafts, emissive bloom, ACES filmic tone mapping, FXAA, exhaust refraction and peripheral speed blur. A lighter direct-rendering path is used when HDR targets are unavailable. Low bypasses the postprocessing chain and the dynamic shadow pass. Both settings adapt resolution to frame time. Reduced motion cuts camera banking and switches off speed blur, boost zoom, streaks and impact shake.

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

Run either generator from the root with Blender 5.3. Each one resets its background session, rebuilds the corresponding GLB under `public/vehicles/` and optionally saves the editable scene.

```sh
blender -b -t 4 --factory-startup -P tools/build_mantis.py -- --source mantis.blend
blender -b -t 4 --factory-startup -P tools/build_pod.py -- --source kestrel.blend
```

Mantis 09 uses 53,100 triangles and Kestrel 07 uses 31,188. Each model uses eight material batches. Both scripts bake ambient occlusion and wear into vertex colors. Engine and coupler coordinates in `src/pod.ts` match the exported model's Y-up, +Z-forward space. Rebuild the site after exporting.

See [validation and limitations](docs/VALIDATION.md) and [licenses](docs/LICENSES.md).
