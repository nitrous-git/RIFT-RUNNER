# Mantis 09 release validation

## Browser measurements

Chrome 159 in headless mode on Windows, WebGL 2 via ANGLE D3D11 on an NVIDIA GeForce RTX 3060. Playwright loaded the production files with local request routing. Each course used a fresh browser context with High selected. After the grid launch we held throttle and Shift throughout an eight-second sample. We measured browser frame intervals using requestAnimationFrame. The [screenshots](screenshots/) are direct browser captures taken outside the timed intervals.

| Circuit | Drawing buffer at end | Intervals | Mean FPS | Median | 95th percentile |
| --- | --- | ---: | ---: | ---: | ---: |
| The Spindle | 1920 x 1080 | 480 | 60.00 | 16.7 ms | 16.8 ms |
| Sunder Mesa | 1920 x 1080 | 480 | 60.00 | 16.7 ms | 16.7 ms |
| Iron Tide | 1920 x 1080 | 480 | 60.00 | 16.7 ms | 16.8 ms |

For a separate real-time run through both laps of Sunder Mesa, the test harness fed the built-in pilot controls to the player. Chrome rendered the full 57.58-second race. The pilot reached 907.2 km/h and finished without impacts. Across 3,450 intervals the average was 59.93 FPS. Both the 95th and 99th percentiles were 16.8 ms. Dynamic resolution reduced the drawing buffer to a minimum width of 1,728 pixels and restored it to 1,920 by the finish.

These measurements are capped near 60 Hz. They do not establish GPU headroom, network startup time or performance on lower-power hardware. Physical mobile devices and gamepad input were not tested.

## Gameplay

- All 32 checks in the three test files passed with a local Node test adapter implementing the assertions used by this suite. Coverage includes the spline seams, controls, empty-reserve boost, braking, collisions, ordered laps, recovery at an exposed edge, pause, deterministic restarts, six-driver completion, scene reuse and sampled scenery clearance.
- At 60 simulation steps per second, all circuits reached 400 km/h in 1.12 seconds on throttle or 0.47 seconds on boost. A boosted launch crossed 775 km/h in 0.98 seconds and 905 km/h in 1.18 seconds. Times start at the green light.
- With no pickups or recharge input, full surge lasts 12.5 seconds. The speed limit then eases from 907 to 778 km/h over the last 25% of the meter. Holding Shift with throttle keeps boost available at zero reserve. Impacts, recovery and braking still slow the vehicle.
- A browser smoke test switched vehicles and circuits, enabled Low and reduced motion, paused and resumed the countdown, tested keyboard steering and recovery, restored High, and ran all three races through results and restart. A test-only harness exposed the game instance in memory and fed the built-in AI controls to the normal simulation steps. It rendered selected frames between steps. All races crossed the 48 checkpoints in order.
- In fixed-step simulations, the AI pilot finished The Spindle in 53.2 s, Sunder Mesa in 57.6 s and Iron Tide in 65.4 s with zero impacts. Holding throttle and boost without steering finished sixth, fifth and sixth respectively. Steering still matters at full speed.

## Build environment

The local production bundle used Vite 7.3.8 with the native config loader and Three.js 0.180.0. The package lock retains the project's existing Vite 7.2.2 pin. The local environment lacked a TypeScript compiler and Vitest, and registry access was unavailable. The standard typecheck and Vitest runner remain unverified. Vite reported a large bundle warning. ANGLE reported gradient and possible initialization warnings in the Three.js FXAA shader. The shader compiled successfully.
