# APEX STRIDER 3D — Engineering Overview & Technical Architecture

<p align="left">
  <img src="https://img.shields.io/badge/TypeScript-7.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/React-19.0-61DAFB?style=for-the-badge&logo=react&logoColor=0f172a" alt="React 19" />
  <img src="https://img.shields.io/badge/Three.js-0.187_WebGL2-000000?style=for-the-badge&logo=threedotjs&logoColor=white" alt="Three.js" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4.3-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/Vite-8.3-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/Express-4.21-1e293b?style=for-the-badge&logo=express&logoColor=white" alt="Express" />
  <img src="https://img.shields.io/badge/Node.js-22+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/Vitest-5.1-6E9F18?style=for-the-badge&logo=vitest&logoColor=white" alt="Vitest" />
  <img src="https://img.shields.io/badge/Playwright-1.65-2EAD33?style=for-the-badge&logo=playwright&logoColor=white" alt="Playwright" />
  <img src="https://img.shields.io/badge/Web_Audio_API-Procedural_SFX-f59e0b?style=for-the-badge&logo=webaudio&logoColor=0f172a" alt="Web Audio API" />
</p>

> **Play Live:** [https://apex-strider-3d.ai.studio/](https://apex-strider-3d.ai.studio/)  
> **Project:** Apex Strider 3D (`Canyon Skyway` & `Obsidian Ridge`)  
> **Runtime:** Full-Stack TypeScript SPA + Express REST API (`0.0.0.0:3000`)

---

## 1. Executive Summary

**Apex Strider 3D** is a browser-native 3D stunt-car time-trial and obstacle racing game built on **WebGL2 / Three.js** and **React 19**, backed by a lightweight **Express** verification API for per-circuit global leaderboards.

Every core subsystem—procedural PBR geometry and `CanvasTexture` pipelines, `1/120 s` fixed-timestep swept-capsule physics, 3-tier handbrake drift & mini-turbo boosting, spring-damped vehicle body dynamics, multi-weather lighting (`Clear`, `Rain`, `Fog`, `Sunset`), 20 Hz ghost replay telemetry, GPU two-pass Gaussian Depth-of-Field Photo Mode, and procedural Web Audio synthesis—is custom-engineered in strict TypeScript with zero third-party 3D asset packs.

---

## 2. Visual Showcase & Live Media

### Animated Gameplay Demo (Countdown -> Nitro Dash -> Handbrake Drift -> Jump -> Replay)

![Apex Strider 3D Gameplay Demo](docs/media/gameplay-demo.gif)

- **Play Live:** [https://apex-strider-3d.ai.studio/](https://apex-strider-3d.ai.studio/)
- **Full HD Video Recording (H.264 MP4, 1280×720):** [`docs/media/gameplay-demo.mp4`](docs/media/gameplay-demo.mp4)

### Captured Application Screens

| Title Screen & Pre-Race Garage (Circuit / Weather / Paint) | Race Start `3-2-1-GO` Countdown |
| :---: | :---: |
| ![Title Screen](docs/media/title-screen.png) | ![Countdown Screen](docs/media/countdown-screen.png) |
| **Active Drift, Tire Skid Marks & Nitro Speed Lines** | **Obsidian Ridge · Golden Sunset & Electric Cobalt Paint** |
| ![Active Gameplay HUD](docs/media/gameplay-hud.png) | ![Obsidian Ridge Sunset](docs/media/obsidian-sunset.png) |
| **Photo Mode · Custom FOV, Two-Pass Gaussian DoF & Vignette** | **Per-Circuit Global Top-10 Leaderboard Modal** |
| ![Photo Mode](docs/media/photo-mode.png) | ![Leaderboard Modal](docs/media/leaderboard-modal.png) |

| Simulation Pause & Telemetry Summary |
| :---: |
| ![Pause Modal](docs/media/pause-modal.png) |

---

## 3. Core Gameplay & Engineering Systems

### Dual-Circuit Time Trials, Medals & Live Sector Splits
- **Two Distinct Circuits (`src/game/tracks.ts`, `src/game/level.ts`):**
  - **Canyon Skyway:** 7-gate raised desert skyway with moving platforms, boost pads, pushable crates, sentinel patrol drones, and rotating sweepers (Medals: Gold `19.5s`, Silver `25.0s`, Bronze `34.0s`).
  - **Obsidian Ridge:** Technical high-altitude basalt circuit featuring split jump lines, twin shuttle crossings, and an apex chicane (Medals: Gold `21.0s`, Silver `27.0s`, Bronze `36.0s`).
- **Live Split Delta & Ghost Telemetry (`src/game/ghost.ts`):** Samples `(t, x, y, z, yaw, pitch, roll, steer, wheelSpin)` at `20 Hz`, saves per-track best laps in `localStorage`, drives a translucent cyan holographic rival rig, and surfaces live gate-by-gate `±delta` banners against your PB ghost.

### Handbrake Drift, Mini-Turbo & Pooled VFX
- **3-Tier Drift Charge (`src/game/physics.ts`, `src/game/engine.ts`):** Holding **Drift (`X`)** above `7.5 m/s` reduces lateral grip (`3.1`) to initiate controlled oversteer while charging through **Drift T1** (`0.55s` -> `23.5 m/s`), **Super Drift T2** (`1.30s` -> `26.5 m/s`), and **Apex Drift T3** (`2.20s` -> `29.5 m/s`) exit boosts.
- **Zero-GC VFX Pooling:** Emits rear-tire skid marks into a ring-buffered `InstancedMesh`, tier-colored drift sparks, exhaust flames, and an outer-perimeter SVG **Nitro Speed Lines** overlay (automatically disabled when **Reduce Motion** is enabled).

### Procedural Vehicle Customization & Dynamic Weather
- **6 Clearcoat Physical Paint Finishes (`src/game/settings.ts`, `src/game/models.ts`):** Selectable in pre-race garage or Settings: **Scarlet GT**, **Electric Cobalt**, **Apex Amber**, **Venom Emerald**, **Pearl White**, and **Stealth Obsidian**.
- **5 Weather & Lighting Presets (`src/game/weather.ts`):** **Auto** cycle plus manual **Clear Sky**, **Light Rain** (wet grip `0.72`, specular asphalt, `750` rain streaks, wet-tire spray), **Canyon Fog** (`FogExp2` mist banks), and **Golden Sunset** (warm low-angle directional lighting & high grip).

### Cinematic Replay Director & GPU Photo Mode
- **Multi-Angle Replay (`src/game/camera.ts`):** Switch between **Auto Director**, **Chase**, **Trackside**, **Chopper**, and **Hood** cameras with timeline scrubbing, `0.25x` Slow-Mo, `0.5x / 1x / 2x` speeds, and `H` Cinema HUD toggle.
- **Post-Processed Photo Mode (`src/game/dofPostProcess.ts`):** Lazy-initialized `EffectComposer` running a **two-pass separable Gaussian Depth-of-Field** shader (`tDepth` CoC masking keeping the foreground hero car sharp), adjustable **Camera FOV (`28°–105°`)**, **Corner Vignette** toggle, and direct PNG frame export via `canvas.toDataURL()`.

### Anti-Cheat Express Leaderboard & Software WebGL Resilience
- **Per-Track Verified Standings (`server.ts`):** `GET/POST /api/leaderboard` isolates `canyon` and `obsidian_ridge` rankings, validates Unicode callsigns, verifies sequential gate passage and 20 Hz ghost kinematics (`<= 40 m/s` horizontal speed, `<= 3 m` step displacement), enforces `5 req/min/IP` rate limiting, and persists records to `DATA_DIR/leaderboard.json`.
- **SwiftShader / Headless Safety:** Probes `WEBGL_debug_renderer_info` for software renderers and paces frames with WebGL2 `fenceSync` while keeping hardware GPUs uncapped at 60+ FPS.

---

## 4. Controls & Accessibility

| Action | Default Keyboard | Gamepad (Standard Mapping) |
| :--- | :--- | :--- |
| **Drive / Steer** | `W A S D` or `Arrow Keys` | Left Analog Stick |
| **Sprint** | `Shift` (`ShiftLeft` / `ShiftRight`) | Right Trigger (`RT`) |
| **Handbrake Drift (Mini-Turbo)** | `X` | `B` Button |
| **Nitro Dash** | `F` | `X` Button |
| **Jump / Double Jump** | `Space` | `A` Button |
| **Camera Orbit** | Pointer Drag or `Q` / `E` | Right Analog Stick |
| **Toggle Camera Mode** | `C` | — |
| **Toggle Ghost Replay** | `G` | — |
| **Respawn at Last Gate** | `R` | — |
| **Cinema HUD Toggle (Replay)** | `H` | — |
| **Pause / Resume** | `Esc` or `P` | `Start` Button |

- **Settings Panel (`src/components/SettingsModal.tsx`):** Supports click-to-rebind keyboard bindings, Master / Ambience / SFX mixers, **Reduce Motion**, **Low / Medium / High** quality presets, Circuit/Weather/Paint sync, and `localStorage` persistence.

---

## 5. Frameworks & Technology Stack

| Layer | Technology | Version (`package.json`) | Purpose in Project |
| :--- | :--- | :--- | :--- |
| **Language** | TypeScript | `7.0.2` (`dev`) | Strict typing across engine, physics, and REST API |
| **UI Framework** | React & React DOM | `19.0.1` | `useSyncExternalStore` HUD bindings & accessible modals |
| **3D Graphics & Post** | Three.js + `@types/three` | `0.187.0` | WebGL2 scene graph, PMREM lighting, instanced VFX & DoF shaders |
| **Styling** | Tailwind CSS + `@tailwindcss/vite` | `4.3.3` | Utility-first dark HUD telemetry & responsive setup controls |
| **Icons & Motion** | `lucide-react`, `motion` | `0.546.0`, `12.23.24` | Vector HUD indicators & smooth overlay transitions |
| **Backend Server** | Express + `tsx` | `4.21.2` / `4.21.0` | Unified port-3000 REST API, Vite middleware & static serving |
| **Build & Test** | Vite, Vitest, Playwright | `8.3.0`, `5.1.2`, `1.65.2` | Bundling, unit/API test verification, and SwiftShader E2E specs |
| **Audio** | Native Web Audio API | Browser Built-in | Procedural engine pulse, drift hiss, boost, countdown & rain SFX |

---

## 6. Architecture & Repository Structure

```text
├── server.ts                        # Express HTTP server (port 3000), Vite middleware & per-track /api/leaderboard
├── package.json                     # apex-strider-3d scripts (dev, start, build, lint, test, test:e2e)
├── vitest.config.ts                 # Unit + API test suite configuration
├── playwright.config.ts             # E2E browser smoke test configuration (SwiftShader WebGL2)
├── docs/media/                      # Gameplay MP4, GIF, and UI/HUD/Photo Mode PNG screenshots
├── tests/
│   ├── unit/physics.test.ts         # CharacterController, drift/mini-turbo & ScoringManager unit tests
│   ├── api/leaderboard.test.ts      # Per-track leaderboard, Unicode callsign, ghost check & rate limit tests
│   └── e2e/smoke.spec.ts            # Playwright E2E coverage (tracks, drift, replay, photo mode FOV/DoF/vignette)
└── src/
    ├── App.tsx                      # Root viewport, Pre-Race Garage, HUD, Replay & Photo Mode bar
    ├── components/
    │   ├── LeaderboardModal.tsx     # Canyon/Obsidian Top-10 standings & driver callsign submission
    │   ├── SettingsModal.tsx        # Key rebinding, audio sliders, paint/weather, Reduce Motion & quality
    │   ├── Minimap.tsx              # Memoized 2D Canvas radar minimap (static/dynamic split)
    │   └── Speedometer.tsx          # Memoized 2D Canvas 240° gauge with rAF needle damper
    ├── services/
    │   └── leaderboardApi.ts        # REST API client submitting lap telemetry & offline fallback
    └── game/
        ├── types.ts                 # Shared interfaces (TrackId, WeatherMode, MedalTier, HudSnapshot, GhostFrame)
        ├── tracks.ts                # Circuit definitions, medal thresholds & per-track storage keys
        ├── gates.ts                 # Shared Canyon Skyway gate geometry used by level builder & server verifier
        ├── rng.ts                   # Seedable Mulberry32 PRNG for reproducible runs & weather
        ├── settings.ts              # Paint presets, weather modes, keybindings & localStorage persistence
        ├── engine.ts                # Orchestrator: 1/120s fixed accumulator, pooled skid/sparks, state interpolation
        ├── input.ts                 # Keyboard bindings, pointer drag, touch inputs & Gamepad API polling
        ├── camera.ts                # Spring-damped chase camera, replay auto-director & Photo Mode FOV override
        ├── dofPostProcess.ts        # Lazy EffectComposer two-pass Gaussian Depth-of-Field & corner Vignette shader
        ├── scoring.ts               # Anti-farming jump diminishing returns, near-miss & boost-pad chains
        ├── ghost.ts                 # Fixed-sim 20 Hz ghost recorder, split comparison & interpolated playback
        ├── hudEmitter.ts            # Static track publisher & ~15 Hz throttled HUD store
        ├── physics.ts               # Swept capsule CharacterController, 8m grid broadphase, drift & ramp solver
        ├── models.ts                # Procedural 3D GT Muscle Sedan, Ghost Rig, Drones, Gates & Crates
        ├── weather.ts               # Auto/Clear/Rain/Fog/Sunset state machine & quality-scaled particles
        ├── level.ts                 # Procedural builders for Canyon Skyway & Obsidian Ridge layouts
        ├── textures.ts              # Procedural CanvasTexture generators (asphalt, chevrons, crate, shadow)
        └── audio.ts                 # Procedural Web Audio synthesizer (engine, drift, boost, countdown, rain)
```

---

## 7. Current Physics, Springs & Damping Implementation

- **Fixed-Timestep Accumulator (`1/120 s`):** `StriderGameEngine` steps physics in exact `1/120 s` increments (capped at `8` steps/frame) and interpolates rendered vehicle transforms between `prevPlayerPos`/`prevPlayerYaw` and `currPlayerPos`/`currPlayerYaw`.
- **Speed-Scaled Sub-Stepping & Spatial Hash:** `CharacterController.step()` computes `ceil(speed * dt / (radius * 0.5))` substeps to eliminate wall tunneling at `29.5 m/s` Tier-3 Mini-Turbo velocity, querying colliders through a zero-GC `8 m` XZ `StaticColliderGrid`.
- **Curb Step-Ups & Analytic Exponential Springs:** Retains `0.12 s` coyote time and `0.14 s` jump buffering. Curb climbs and landing compressions feed a decaying vertical spring offset (`stepVisualOffsetY`), suspension pitch/roll, squash-and-stretch, and chase camera tracking via frame-rate-independent exponential damping (`THREE.MathUtils.damp`).

---

## 8. Future Engineering Roadmap (Vehicle Dynamics & Springs Upgrade)

To evolve **Apex Strider 3D** from an analytic-spring arcade capsule into a physically grounded motorsport-grade browser simulation—while preserving `1/120 s` determinism and zero-GC hot loops—the following architectural upgrades are planned:

### Phase 1 — True 4-Corner Raycast Suspension & Hooke's Law Springs
- **Independent Wheel Raycasts (`cannon-es` / `@dimforge/rapier3d` Reference Pattern):** Replace the single-capsule visual spring offset with four independent downward chassis raycasts (`FL, FR, RL, RR`) modeled after `CANNON.RaycastVehicle` / Rapier `RayCastVehicleController` (see open-source reference [`icurtis1/raycast-vehicle`](https://github.com/icurtis1/raycast-vehicle) and Three.js `physics_rapier_vehicle_controller`).
- **Hooke's Law Spring-Damper Solver:** Compute per-corner vertical normal force $F_z$ from spring compression $x = L_{\text{rest}} - (d_{\text{hit}} - r_{\text{wheel}})$ and relative hub velocity $\dot{x}$:
  $$F_{\text{suspension}} = k \cdot x - c(\dot{x}) \cdot \dot{x}$$
- **Asymmetric Low/High-Speed Damping & Progressive Bump Stops:**
  - Split damper coefficient $c(\dot{x})$ into **low-speed** chassis control ($|\dot{x}| < 50\text{ mm/s}$ for turn-in dive/squat) and **high-speed** kerb/ramp absorption ($|\dot{x}| \ge 50\text{ mm/s}$ so wheels track rough basalt ridges without skipping).
  - Add **progressive polyurethane bump stops** near full suspension travel (secondary exponential spring rate) to absorb `Obsidian Ridge` big-air landings cleanly without chassis bottom-out jitter.
- **Front & Rear Anti-Roll Bars (Stabilizers):** Cross-couple left/right compression differentials per axle to prevent high-speed corner tipping and tune understeer/oversteer balance:
  $$F_{\text{ARB}} = (x_L - x_R) \cdot k_{\text{ARB}}$$

### Phase 2 — Weight Transfer, Ackermann Steering & Pacejka Tire Model
- **Dynamic Longitudinal & Lateral Weight Transfer:** Feed dynamic axle load shifts ($\Delta F_{z,\text{long}} = \frac{a_x h m}{L}$, $\Delta F_{z,\text{lat}} = \frac{a_y h m}{T}$) directly into per-wheel vertical loads so trail-braking loads the front splitter and throttle exit plants the rear tires.
- **Ackermann Steering Geometry:** Compute asymmetric inner/outer front wheel lock angles ($\cot\delta_{\text{inner}} = \cot\delta_{\text{outer}} + \frac{T}{L}$) for realistic low-speed hairpin turn-in and tire-scrub audio cues.
- **Pacejka "Magic Formula" & Friction Circle:** Upgrade surface grip multipliers (`Clear`, `Sunset`, `Fog`, `Rain`) into slip-angle ($\alpha$) and slip-ratio ($\kappa$) curves:
  $$Y(x) = D \sin\bigl(C \arctan\bigl(Bx - E(Bx - \arctan(Bx))\bigr)\bigr)$$
  coupled with combined-slip friction ellipses and pre-allocated vector/matrix scratch pools (zero heap allocations inside the `120 Hz` tick).

### Phase 3 — Aerodynamics, Garage Tuning & Suspension Telemetry
- **Speed-Squared Aero Downforce:** Apply $\frac{1}{2}\rho C_L A v^2$ downforce at front/rear aero centers so high-speed Nitro runs compress the suspension slightly onto the bump stops for planted high-speed stability.
- **Spring & Damper Garage Presets:** Expose *Stiff Track*, *Balanced Canyon*, and *Soft Rally* suspension presets (spring rate $k$, ARB bias, ride height) alongside paint swatches.
- **Live Suspension Travel HUD & Replay Graph:** Render optional 4-corner spring compression bars and slip-angle telemetry overlays inside Pause/Replay inspection views.

### Phase 4 — Real-Time Multiplayer & Cloud Persistence
- **Live Ghost-Room Multiplayer:** Lightweight WebSocket relay broadcasting `20 Hz` quantized pose deltas for head-to-head Canyon/Obsidian lobbies.
- **Persistent Cloud Leaderboard Store:** Swap `JsonFileLeaderboardStore` behind the existing `LeaderboardStore` interface with a cloud database adapter for durable cross-region season rankings.

---

## 9. Setup & Scripts

### Prerequisites
- **Node.js `22+`** (optional `DATA_DIR` env var; defaults to `./data`)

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

# 5. Run Playwright browser E2E suite
npm run test:e2e

# 6. Build production bundle (dist/) and start production server
npm run build
npm start
```

### REST API Endpoints (`server.ts`)
- `GET /api/health` — Returns `{ ok: true, entries }` server health check.
- `GET /api/leaderboard?trackId=canyon|obsidian_ridge` — Returns per-circuit Top-10 standings sorted by `lapTime ASC, score DESC`.
- `POST /api/leaderboard` — Validates Unicode callsign (`2–18` chars), `5.00s–600.00s` lap time, track ID, and `20 Hz` ghost telemetry against track gate geometry, enforces `5 req/min/IP` rate limiting, stores up to `50` records per track in `DATA_DIR/leaderboard.json`, and returns updated Top-10 standings.
