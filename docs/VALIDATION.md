# Jump release validation

## Real-time browser run

Chrome 159 in headless mode on Windows used WebGL 2 via ANGLE D3D11 on an NVIDIA GeForce RTX 3060. Playwright routed the production files locally. The built-in pilot supplied the input while the normal frame loop rendered an entire two-lap Iron Tide race at High quality. The browser captured 3,921 frame intervals via requestAnimationFrame.

| Race time | Peak speed | Impacts | Average FPS | 95th and 99th percentile frame interval | Drawing buffer |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 65.43 s | 907.2 km/h | 0 | 59.82 | 16.8 ms | 1920 × 1080 |

Resolution scaling was enabled and the drawing buffer stayed at full width for the whole race. These results reflect a desktop browser capped near 60 Hz. Mobile performance, network loading, gamepad input and lower-power hardware remain untested.

## Jump checks

- The main deck measures 48 m across and the exposed bridge measures 36 m. The nine openings range from 181.6 to 316.5 m. At the highest launch speed, a flight extends 106 m past the opening.
- All 53 automated tests passed using a local Node adapter for the Vitest assertions. The suite covers three launch speeds, lateral steering, precision rewards, misses, recovery to the near side, pause, restart, ordered checkpoint progress and six-pilot completion. A paced race on each course recorded 108 successful landings across six drivers and two laps.
- A total of 243 vertical raycasts and 90 horizontal raycasts checked for missing deck and rails in the openings and solid geometry on either side.
- The [gameplay captures](screenshots/) use the production renderer. A browser harness advanced the race using the built-in steering controls and held the simulation at selected moments for inspection. Performance measurements were separate from screenshot capture.
- A separate keyboard run held W and Shift from the grid on The Spindle. The HUD recorded flight and then touchdown at 907 km/h without steering input.
- The browser smoke test switched vehicles and circuits, toggled Low quality and reduced motion, exercised pause, steering and recovery, and completed all three circuits through results and restart using accelerated simulation steps. The harness exposed the game instance in memory only during testing.

## Build environment

The local production bundle used Vite 7.3.8 with the native config loader and Three.js 0.180.0. The package lock retains the project's existing Vite 7.2.2 pin. The local environment lacked a TypeScript compiler and Vitest, and registry access was unavailable. The standard typecheck and Vitest runner remain unverified. Vite reported a large bundle warning. ANGLE reported gradient and possible initialization warnings in the Three.js FXAA shader. The shader compiled successfully.
