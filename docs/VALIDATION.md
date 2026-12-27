# Three-circuit release validation

## Browser measurements

Chrome 159 in headless mode on Windows, WebGL 2 via ANGLE D3D11 on an NVIDIA GeForce RTX 3060. Playwright loaded the production files with local request routing. Each course used a fresh browser context with High selected. The runs used keyboard throttle and boost. Frame intervals were sampled with requestAnimationFrame for eight seconds after the launch and boost captures. Screenshot capture was outside the measured section.

| Circuit | Drawing buffer at end | Intervals | Mean FPS | Median | 95th percentile |
| --- | --- | ---: | ---: | ---: | ---: |
| The Spindle | 1920 × 1080 | 479 | 59.88 | 16.7 ms | 16.8 ms |
| Sunder Mesa | 1920 × 1080 | 480 | 60.00 | 16.7 ms | 16.8 ms |
| Iron Tide | 1920 × 1080 | 480 | 60.00 | 16.7 ms | 16.8 ms |

These are observed browser frame intervals, capped near 60 Hz. They do not establish GPU headroom, sustained full-race frame rates, mobile performance or network startup time. The original build averaged 60 FPS over a six-second sample at 1600 × 900. The first upgraded build also reached 60 FPS at that resolution. The final captures in [screenshots](screenshots/) come directly from gameplay.

## Gameplay

- All 29 checks in the three test files passed with a local Node test adapter implementing the assertions used by this suite. This covers spline seams, steering, braking, boost, collisions, ordered laps, recovery, pause, deterministic restarts, six-driver completion, scene reuse and sampled scenery clearance.
- The fixed-step launch simulation on all three tracks reached 400 km/h in 1.12 seconds on throttle or 0.57 seconds on boost. A boosted launch crossed 775 km/h in 1.20 seconds. All figures start at the green light.
- A browser smoke test switched courses, enabled Low and reduced motion, paused and resumed the countdown, tested keyboard steering and recovery, restored High, and ran all three races through results and restart. A test-only harness exposed the game instance in memory and fed the built-in AI controls to the normal simulation steps. It rendered selected frames between steps. All races crossed the 48 checkpoints in order.
- The AI pilot finished The Spindle in 92.21 s, Sunder Mesa in 98.25 s and Iron Tide in 110.17 s. A simulation holding throttle without steering came last on each track.
- Inspected real gameplay and menu screenshots during iteration. Checked desktop, 4:3 and portrait menu framing. Physical mobile devices and gamepad input were not tested.

## Build environment

The local production bundle used Vite 7.3.8 with the native config loader and Three.js 0.180.0. The package lock retains the project's existing Vite 7.2.2 pin. The sandbox lacked a cached TypeScript compiler and Vitest, and registry access was unavailable. Run the standard typecheck, test and build scripts in a fresh dependency install for independent verification. Vite reported a large bundle warning. ANGLE reported gradient and possible initialization warnings in the Three.js FXAA shader. The shader compiled and the captures showed no rendering failure.
