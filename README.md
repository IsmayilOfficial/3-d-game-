# APEX STRIDER 3D — Monthly Engineering Report & Technical Overview

> **Prepared for:** Engineering Team Lead  
> **Project:** Apex Strider 3D (`Canyon Skyway Trials`)  
> **Play Live:** [https://apex-strider-3d.ai.studio/](https://apex-strider-3d.ai.studio/)  
> **Runtime:** Full-Stack TypeScript SPA + Express API (`0.0.0.0:3000`)

---

## 1. Executive Summary

Over the past month, we designed, engineered, and verified **Apex Strider 3D**, an interactive 3D stunt-car time-trial and obstacle circuit running directly in the browser via WebGL2 / Three.js, backed by a lightweight Express REST API for global lap rankings.

Every core gameplay loop, procedural 3D asset pipeline, spring-damped vehicle rig, dynamic weather system, telemetry HUD, and backend leaderboard persistence layer was built from scratch without heavy external game-engine bloat or third-party 3D asset packs—resulting in fast startup times, deterministic physics, and zero console errors across headless and hardware WebGL targets.

---

## 2. Visual Showcase & Live Media

### Animated Gameplay Demo (Countdown -> Launch -> Nitro & Air Jump)

![Apex Strider 3D Gameplay Demo](docs/media/gameplay-demo.gif)

- **Play Live:** [https://apex-strider-3d.ai.studio/](https://apex-strider-3d.ai.studio/)
- **Full HD Video Recording (H.264 MP4, 1280×720):** [`docs/media/gameplay-demo.mp4`](docs/media/gameplay-demo.mp4)

### Captured Application Screens

| Title Screen & 3D Hangar Orbit | Race Start `3-2-1-GO` Countdown |
| :---: | :---: |
| ![Title Screen](docs/media/title-screen.png) | ![Countdown Screen](docs/media/countdown-screen.png) |
| **Active Gameplay HUD (101 KM/H + Combo)** | **Global Top-10 Leaderboard Modal** |
| ![Active Gameplay HUD](docs/media/gameplay-hud.png) | ![Leaderboard Modal](docs/media/leaderboard-modal.png) |

| Simulation Pause & Telemetry Summary |
| :---: |
| ![Pause Modal](docs/media/pause-modal.png) |

---

## 3. Monthly Development Breakdown (What Was Built)

### Week 1 — Core 3D Engine, Canyon Circuit & Swept Capsule Physics
- **Scene & Lighting Pipeline (`src/game/engine.ts`, `src/game/level.ts`):** Built a 7-gate, 3-lap raised skyway circuit across a procedural canyon dune floor (`groundHeightAt`), featuring ramps, moving platforms, pushable crates, boost pads, sentinel patrol drones, and rotating sweepers.
- **Studio Lighting & Materials (`src/game/textures.ts`):** Configured `ACESFilmicToneMapping`, `RoomEnvironment` PMREM reflections, a 3-point shadow-casting directional/hemisphere/rim light rig, and procedural `CanvasTexture` asphalt, chevron, crate, and contact shadow maps.
- **Software WebGL Safeguard:** Implemented a lightweight `WEBGL_debug_renderer_info` probe with `fenceSync`-paced `afterDraw` scheduling when running on software renderers (e.g., SwiftShader) alongside 60+ FPS `requestAnimationFrame` on hardware GPUs.

### Week 2 — Custom Scarlet Muscle Sedan 3D Model, Combo System & Ghost Replay
- **Charger-Inspired 3D Vehicle (`src/game/models.ts`):** Replaced placeholder block geometry with a sculpted `ExtrudeGeometry` 4-door muscle sedan shell featuring wheel-arch cutouts, clearcoat red `MeshPhysicalMaterial` paint (`roughness: 0.14`, `clearcoat: 1.0`), split crosshair grille, C-loop white LED DRLs, satin-black pedestal GT wing, full-width rear LED lightbar, and `LatheGeometry` deep-dish chrome wheels with stationary red brake calipers.
- **Combo Multiplier Engine (`src/game/engine.ts`):** Rewarded consecutive air jumps, double jumps (`+150` base), energy core pickups (`+120`), boost pads (`+100`), and high-speed **near-miss** passes near sentinel drones (`+250`), sweepers (`+300`), track pillars (`+200`), and crates (`+180`)—scaling up to `10x` with a `4.5s` decay timer bar.
- **Best-Lap Ghost Replay (`src/game/engine.ts`, `src/game/models.ts`):** Samples vehicle pose (`t, x, y, z, yaw, pitch, roll, steer, wheelSpin`) every `50ms` (up to `6,000` frames/lap), persists the fastest lap into `localStorage` (`apex_strider_best_lap_ghost`), and interpolates a translucent cyan holographic rig (`opacity: 0.34`, `depthWrite: false`) during subsequent laps (`G` key or HUD toggle).

### Week 3 — HUD Telemetry Suite & Dynamic Weather System
- **Telemetry HUD (`src/App.tsx`, `src/components/Minimap.tsx`, `src/components/Speedometer.tsx`):** Added a transparent 2D live radar minimap tracking track decks, ramps, moving platforms, and next-gate distance, plus an SVG 240° animated speedometer (`0–120 KM/H`) with redline color shifts (`#38bdf8` -> `#f59e0b` -> `#ef4444`).
- **Dynamic Weather Engine (`src/game/weather.ts`, `src/game/audio.ts`):** Cycles smoothly between **Clear Sky**, **Light Rain**, and **Canyon Fog** using damped exponential transitions across sky color, `FogExp2` density, directional/hemisphere light intensity, wet asphalt reflectivity (`trackMaterial.roughness` `0.72` -> `0.24`, `metalness` `0.08` -> `0.24`), `750` `LineSegments` rain streaks, `56` drifting `PointsMaterial` mist banks, wet-tire spray bursts, procedural Web Audio rain ambiance, and weather-modulated tire grip (`1.0` clear / `0.72` rain / `0.88` fog).

### Week 4 — Full-Stack Leaderboard API, WebSocket Fix & `3-2-1-GO` Start Sequence
- **Express Backend & Global Top-10 Modal (`server.ts`, `src/services/leaderboardApi.ts`, `src/components/LeaderboardModal.tsx`):** Created `/api/health`, `GET /api/leaderboard`, and `POST /api/leaderboard` with payload validation (2–18 char alphanumeric callsign, `5.00s–600.00s` lap range, weather & combo tracking), seeded global contenders, `/tmp/apex_strider_leaderboard_v1.json` persistence, and client `localStorage` offline fallback.
- **`3-2-1-GO` Countdown Sequence (`src/game/engine.ts`, `src/App.tsx`, `src/game/audio.ts`):** Added a `'countdown'` phase triggered on `START RUN` that clears held/edge inputs, locks vehicle motion for `3.0` real wall-clock seconds (`3 -> 2 -> 1 -> GO!`) with pitched Web Audio start-light cues (`440 Hz` -> `880 Hz / 1046 Hz`), and arms controls cleanly on `GO!`.
- **Stability & Preview Hardening:** Eliminated the `@vite/client` HMR WebSocket error in `server.ts` (`hmr: false`), fixed centisecond rounding discrepancies (`Math.round(seconds * 100)`), and guarded global hotkeys while modals or callsign inputs are focused.

---

## 4. Controls & Accessibility

| Action | Default Keyboard | Gamepad (Standard Mapping) |
| :--- | :--- | :--- |
| **Drive / Steer** | `W A S D` or `Arrow Keys` | Left Analog Stick |
| **Sprint** | `Shift` (`ShiftLeft` / `ShiftRight`) | Right Trigger (`RT`) |
| **Nitro Dash** | `F` | `X` Button |
| **Jump / Double Jump** | `Space` | `A` Button |
| **Camera Orbit** | Pointer Drag or `Q` / `E` | Right Analog Stick |
| **Toggle Camera Mode** | `C` | — |
| **Toggle Ghost Replay** | `G` | — |
| **Respawn at Last Gate** | `R` | — |
| **Pause / Resume** | `Esc` or `P` | `Start` Button |

- **Settings Panel (`src/components/SettingsModal.tsx`):** Supports click-to-rebind keyboard controls, Master / Ambience / SFX volume sliders, a **Reduce Motion** toggle (disables camera shake, hitstop freeze frames, FOV surge, and speedometer needle lag), and **Low / Medium / High** quality presets controlling shadow map resolution, pixel ratio, and weather particle counts—persisted safely in `localStorage`.

---

## 5. Frameworks & Technology Stack

| Layer | Technology | Version (`package.json`) | Purpose in Project |
| :--- | :--- | :--- | :--- |
| **UI Framework** | React & React DOM | `19.0.1` | `useSyncExternalStore` HUD subscriptions & accessible modals |
| **Language** | TypeScript | `7.0.2` (`dev`) | Strict typing across engine, physics, and REST API |
| **3D Graphics Engine** | Three.js + `@types/three` | `0.187.0` | WebGL2 scene graph, PBR materials, PMREM, instanced VFX |
| **Styling** | Tailwind CSS + `@tailwindcss/vite` | `4.3.3` | Utility-first dark HUD panels & responsive modal layout |
| **Icons & Motion** | `lucide-react`, `motion` | `0.546.0`, `12.23.24` | Vector HUD controls & UI transitions |
| **Backend Server** | Express + `tsx` | `4.21.2` / `4.21.0` | Unified port-3000 REST API + Vite middleware / static serving |
| **Build & Test** | Vite, Vitest, Playwright | `8.3.0`, `5.1.2`, `1.65.2` | SPA bundling, unit/API test runner, and browser smoke tests |
| **Audio** | Native Web Audio API | Browser Built-in | Procedural engine pulse, jump, boost, countdown & rain SFX |

---

## 6. Architecture & Repository Structure

```text
├── server.ts                        # Express HTTP server (port 3000), Vite middleware & verified /api/leaderboard
├── package.json                     # apex-strider-3d scripts (dev, start, build, lint, test, test:e2e)
├── vitest.config.ts                 # Unit + API test suite configuration
├── playwright.config.ts             # E2E browser smoke test configuration
├── docs/media/                      # Captured gameplay MP4, GIF, and UI/HUD PNG screenshots
├── tests/
│   ├── unit/physics.test.ts         # CharacterController & ScoringManager tests
│   ├── api/leaderboard.test.ts      # Leaderboard validation, Unicode, ghost check & rate limit tests
│   └── e2e/smoke.spec.ts            # Playwright load -> start -> pause -> leaderboard smoke test
└── src/
    ├── App.tsx                      # Root viewport, Title/Countdown/HUD overlays via useSyncExternalStore
    ├── components/
    │   ├── LeaderboardModal.tsx     # Top-10 fastest lap standings & Unicode driver callsign form
    │   ├── SettingsModal.tsx        # Key rebinding, mixer sliders, Reduce Motion & quality presets
    │   ├── Minimap.tsx              # Memoized 2D Canvas radar minimap (static/dynamic split)
    │   └── Speedometer.tsx          # Memoized 2D Canvas 240° gauge with rAF needle damper
    ├── services/
    │   └── leaderboardApi.ts        # REST API client submitting lap telemetry & offline fallback
    └── game/
        ├── types.ts                 # Shared interfaces (GamePhase, HudStaticData, HudSnapshot, GhostFrame)
        ├── gates.ts                 # Shared 7-gate checkpoint geometry used by level builder & server verifier
        ├── rng.ts                   # Seedable Mulberry32 PRNG for reproducible runs & weather
        ├── settings.ts              # Safe localStorage settings persistence & defaults
        ├── engine.ts                # Lean orchestrator: 1/120s fixed accumulator, state interpolation, dev hook
        ├── input.ts                 # Keyboard bindings, pointer drag, touch inputs & Gamepad API polling
        ├── camera.ts                # Spring-damped chase camera, orbit, look deltas & trauma shake
        ├── scoring.ts               # Anti-farming jump diminishing returns, near-miss & boost-pad chains
        ├── ghost.ts                 # Fixed-sim 20 Hz ghost recorder, localStorage & interpolated playback
        ├── hudEmitter.ts            # Static track publisher & ~15 Hz throttled HUD store
        ├── physics.ts               # Swept capsule CharacterController, 8m grid broadphase, crate & ramp solver
        ├── models.ts                # Procedural 3D Scarlet Muscle Sedan, Ghost Rig, Drones, Gates & Crates
        ├── weather.ts               # Clear/Rain/Fog state machine, lighting blends & quality-scaled particles
        ├── level.ts                 # 7-gate Canyon Skyway track layout, colliders, hazards & orbs
        ├── textures.ts              # Procedural CanvasTexture generators (asphalt, chevrons, crate, shadow)
        └── audio.ts                 # Procedural Web Audio synthesizer (master/music/sfx gains, rain, countdown)
```

---

## 7. Springs, Suspension & Fixed-Timestep Physics

- **Fixed-Timestep Accumulator (`1/120 s`):** `StriderGameEngine` steps physics in exact `1/120 s` increments (capped at `8` steps/frame) and linearly interpolates the rendered car pose between `prevPlayerPos`/`prevPlayerYaw` and `currPlayerPos`/`currPlayerYaw`.
- **Speed-Scaled Sub-Stepping & Broadphase:** `CharacterController.step()` computes `ceil(speed * dt / (radius * 0.5))` substeps (minimum `1`) to prevent wall tunneling even at `28 m/s` dash velocity, querying static colliders through an `8 m` XZ `StaticColliderGrid` without per-frame closure allocations.
- **Jump & Curb Mechanics:** Keeps `0.12 s` coyote time and `0.14 s` jump buffering; double jumps require `> 0.6 m` ground clearance so late pre-landing presses trigger buffered ground jumps instead of burning double jump. Curb step-ups apply a decaying visual vertical offset (`stepVisualOffsetY`) smoothly damped into the vehicle rig and chase camera.
- **Analytic Exponential Springs:** Suspension pitch, cornering body roll, squash-and-stretch, chase camera tracking, and speedometer needle damping use `THREE.MathUtils.damp(current, target, lambda, dt)` for frame-rate independence.
- **Leaderboard Anti-Cheat & Persistence:** `POST /api/leaderboard` accepts Unicode callsigns (`/[^\p{L}\p{N} ._-]/gu`, 2–18 chars), verifies sequential checkpoint passage, frame count (`±5%` at 20 Hz), max horizontal speed (`<= 40 m/s`), and max inter-frame jump (`<= 3 m`), applies per-IP sliding-window rate limiting (`5 req/min`), and persists records via `JsonFileLeaderboardStore` at `DATA_DIR/leaderboard.json` (default `./data`).

---

## 8. Setup & Scripts

### Prerequisites
- **Node.js `22+`** (and `DATA_DIR` optional env var; defaults to `./data`)

### Commands
```bash
# 1. Install dependencies
npm install

# 2. Start unified dev server (Express API + Vite SPA on http://localhost:3000)
npm run dev

# 3. Type-check TypeScript (tsc --noEmit)
npm run lint

# 4. Run Vitest unit & API tests
npm test

# 5. Run Playwright browser smoke test
npm run test:e2e

# 6. Build production bundle (dist/) and start production server
npm run build
npm start
```

### REST API Endpoints (`server.ts`)
- `GET /api/health` — Returns `{ ok: true, entries }` health status.
- `GET /api/leaderboard` — Returns top 10 global entries sorted by `lapTime ASC, score DESC`.
- `POST /api/leaderboard` — Validates Unicode callsign, `5.00s–600.00s` lap time, and 20 Hz ghost telemetry against `GATE_CONFIGS`, enforces 5 req/min/IP rate limiting, persists up to 50 records in `DATA_DIR/leaderboard.json`, and returns updated Top-10 standings.

