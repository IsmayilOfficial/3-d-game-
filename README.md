# APEX STRIDER 3D — Monthly Engineering Report & Technical Overview

> **Prepared for:** Engineering Team Lead  
> **Project:** Apex Strider 3D (`Canyon Skyway Trials`)  
> **Runtime:** Full-Stack TypeScript SPA + Express API (`0.0.0.0:3000`)

---

## 1. Executive Summary

Over the past month, we designed, engineered, and verified **Apex Strider 3D**, an interactive 3D stunt-car time-trial and obstacle circuit running directly in the browser via WebGL2 / Three.js, backed by a lightweight Express REST API for global lap rankings.

Every core gameplay loop, procedural 3D asset pipeline, spring-damped vehicle rig, dynamic weather system, telemetry HUD, and backend leaderboard persistence layer was built from scratch without heavy external game-engine bloat or third-party 3D asset packs—resulting in fast startup times, deterministic physics, and zero console errors across headless and hardware WebGL targets.

---

## 2. Visual Showcase & Live Media

### Animated Gameplay Demo (Countdown -> Launch -> Nitro & Air Jump)

![Apex Strider 3D Gameplay Demo](docs/media/gameplay-demo.gif)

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

## 4. Frameworks & Technology Stack

| Layer | Technology | Version (`package.json`) | Purpose in Project |
| :--- | :--- | :--- | :--- |
| **UI Framework** | React & React DOM | `19.0.1` | Declarative HUD, modals, telemetry bindings |
| **Language** | TypeScript | `7.0.2` (`dev`) | Strict typing across engine, physics, and REST API |
| **3D Graphics Engine** | Three.js + `@types/three` | `0.187.0` | WebGL2 scene graph, PBR materials, PMREM, instanced VFX |
| **Styling** | Tailwind CSS + `@tailwindcss/vite` | `4.3.3` | Utility-first dark HUD panels & responsive modal layout |
| **Icons & Motion** | `lucide-react`, `motion` | `0.546.0`, `12.23.24` | Crisp vector HUD controls & UI transitions |
| **Backend Server** | Express + `tsx` | `4.21.2` / `4.21.0` | Unified port-3000 REST API + Vite middleware / static serving |
| **Build Tool** | Vite + `@vitejs/plugin-react` | `8.3.0` / `6.1.1` | Fast ES module bundling and SPA dev middleware |
| **Audio** | Native Web Audio API | Browser Built-in | Zero-asset procedural engine hum, jump, boost, countdown & rain SFX |

---

## 5. Architecture & Repository Structure

```text
├── server.ts                        # Express HTTP server (port 3000), Vite middleware & /api/leaderboard
├── package.json                     # Dependencies and npm dev/build/start/lint scripts
├── docs/media/                      # Captured gameplay MP4, GIF, and UI/HUD PNG screenshots
└── src/
    ├── App.tsx                      # Root viewport, Title screen, Countdown & HUD overlays, Modal state
    ├── components/
    │   ├── LeaderboardModal.tsx     # Top-10 fastest lap standings & driver callsign submission form
    │   ├── Minimap.tsx              # Live rotated 2D radar minimap (gates, decks, ramps, platforms)
    │   └── Speedometer.tsx          # Animated SVG 240° speedometer dial with exponential needle damping
    ├── services/
    │   └── leaderboardApi.ts        # REST API client with automatic localStorage fallback
    └── game/
        ├── types.ts                 # Shared interfaces (GamePhase, HudSnapshot, GhostFrame, Colliders)
        ├── engine.ts                # Main loop, 3-2-1-GO countdown, combo/ghost logic, suspension & camera
        ├── physics.ts               # Swept capsule CharacterController, sub-stepping, ramps & friction
        ├── models.ts                # Procedural 3D Scarlet Muscle Sedan, Ghost Rig, Drones, Gates & Crates
        ├── weather.ts               # Clear/Rain/Fog state machine, sky/lighting blends, rain & mist particles
        ├── level.ts                 # 7-gate Canyon Skyway track layout, colliders, hazards & orbs
        ├── textures.ts              # Procedural CanvasTexture generators (asphalt, chevrons, crate, shadow)
        └── audio.ts                 # Procedural Web Audio synthesizer (countdown beeps, rain, impacts, combo)
```

---

## 6. Springs, Suspension & Physics Details

Rather than relying on unstable discrete springs (`pos += vel * dt; vel += -k * x * dt`) that can overshoot or explode under variable frame rates (e.g., 120 Hz desktop vs. software WebGL), **every mechanical, suspension, camera, and gauge spring in Apex Strider 3D is implemented as an analytical, frame-rate-independent critically-damped exponential spring-damper**:

$$\text{value}_{t+\Delta t} = \text{lerp}\!\left(\text{value}_t,\ \text{target},\ 1 - e^{-\lambda \Delta t}\right)$$

Implemented via `THREE.MathUtils.damp(current, target, lambda, dt)` in Three.js and `(1 - Math.exp(-lambda * dt))` in 2D UI gauges, where $\lambda$ (in $\text{s}^{-1}$) governs spring stiffness/settling speed with **zero oscillation blowup** at any $\Delta t$.

### Vehicle Suspension & Mechanical Springs (`src/game/engine.ts`)

| Subsystem | Target Behavior | Stiffness ($\lambda$) | Details |
| :--- | :--- | :---: | :--- |
| **Longitudinal Pitch Spring** (`bodyPivot.rotation.x`) | Nose lift under speed (`-0.065 rad`) & pitch proportional to vertical velocity while airborne (`clamp(-vy * 0.022, -0.28, 0.28)`) | `10` | Simulates rear suspension squat during acceleration and nose attitude over ramps |
| **Lateral Body Roll Spring** (`bodyPivot.rotation.z`) | Chassis leans into turns proportional to `steerDelta` and speed (`-steerDelta * min(1, speed/12) * 0.14`) | `10` | Gives tactile weight transfer feedback during high-speed slaloms |
| **Landing & Jump Squash-Stretch Spring** (`squashY`, `squashXZ`) | Impulse deformation on takeoff (`1.24 / 0.86`), dash (`0.88 / 1.12`), and impact-scaled touchdown compression (`1 - 0.24*w`) | `14` | Exponentially rebounds back to `(1.0, 1.0)` to sell chassis suspension compression |
| **Front Steering Knuckles** (`steerFL`, `steerFR`) | Wheels pivot smoothly into turn angle (`clamp(steerDelta * 0.45, -0.42, 0.42)`) | `14` | Decouples steering wheel visual snap from chassis yaw rate |
| **Tire Rotation Integration** (`wheelFL..RR`) | Angular velocity $\omega = v_{\text{horiz}} / r$ ($r = 0.33\text{ m}$) | Direct | Synced identically to Ghost Replay samples |

### Camera Rig & UI Gauge Springs (`src/game/engine.ts`, `src/components/Speedometer.tsx`)

| Subsystem | Target Behavior | Stiffness ($\lambda$) | Details |
| :--- | :--- | :---: | :--- |
| **Chase Camera XZ / Y Springs** | Follows vehicle offset behind yaw (`cameraDist = 9.2m`, `cameraPitch = 0.34 rad`) with terrain-floor clamping | `12` (XZ), `10` (Y) | Softer vertical `lambda = 10` lets the car visibly rise and drop during jumps before camera catches up |
| **Auto-Align Yaw Spring** | Gently swings camera behind velocity vector when speed $> 3.5\text{ m/s}$ in `'dynamic'` mode | `2.2` | Prevents jarring camera snaps during quick counter-steering |
| **Nitro FOV Boost Spring** | Expands `PerspectiveCamera.fov` from `62°` cruise to `73°` during Dash / Boost Pad (`0.65s`) | `9` | Amplifies perceived velocity without distorting steady-state framing |
| **Camera Trauma Shake** | Quadratic impact shake (`trauma^2 * 0.42`) decaying linearly at `2.4 / s` | Linear decay (`2.4`) | Triggered on wall collisions, heavy landings, boost pads, and hazard hits |
| **Speedometer Needle Damper** | `requestAnimationFrame` loop smoothing `displaySpeed` (`dt` clamped to `0.05s`) with `prefers-reduced-motion` bypass | `16` | Eliminates needle jitter across quantized 20 Hz HUD snapshots |

### Swept Capsule `CharacterController` & Weather Traction (`src/game/physics.ts`, `src/game/weather.ts`)
- **Capsule Geometry & Sub-Stepping:** `radius = 0.72m`, `height = 1.15m`, `stepOffset = 0.5m` (curb/step climbing), executed in **`subSteps = 2`** per frame to prevent wall or ramp tunneling at boost speeds (`28.0 m/s` dash).
- **Platformer / Stunt Forgiveness:** `0.12s` **coyote time**, `0.14s` **jump buffering**, variable jump height cut on early `Space` release (`-28.0 * dt`), plus mid-air double jump (`12.2 m/s`).
- **Weather-Coupled Friction & Steering (`surfaceFrictionFactor`):**
  - **Clear Sky (`1.00`):** Full braking friction (`14.0`), acceleration (`68.0`), and steering response (`steerRate = 13.0`).
  - **Canyon Fog (`0.88`):** Slightly dampened asphalt grip and cornering bite.
  - **Light Rain (`0.72`):** Longer drift/slide momentum (`effectiveFriction = groundFriction * 0.72`), reduced launch acceleration (`0.55 + 0.45 * traction`), and looser steering (`steerRate = 11.6`), visually reinforced by specular wet asphalt (`roughness: 0.24`) and tire mist spray.

---

## 7. Setup, Commands & API Reference

### Prerequisites
- **Node.js `22+`** (supports native TypeScript execution for `node server.ts` in production)

### Commands
```bash
# 1. Install dependencies
npm install

# 2. Start unified dev server (Express API + Vite SPA on http://localhost:3000)
npm run dev

# 3. Type-check TypeScript (noEmit)
npm run lint

# 4. Build production frontend bundle (dist/)
npm run build

# 5. Run production server on port 3000
npm start
```

### REST API Endpoints (`server.ts`)
- `GET /api/health` — Returns `{ ok: true, entries }` health status.
- `GET /api/leaderboard` — Returns top 10 global entries sorted by `lapTime ASC, score DESC`.
- `POST /api/leaderboard` — Validates `{ playerName, lapTime, weather, bestCombo, score }`, assigns rank, persists up to 50 records to `/tmp/apex_strider_leaderboard_v1.json`, and returns updated Top-10 standings.

---

## 8. Future Plans & Engineering Roadmap

1. **Persistent Cloud Database Migration:** Replace the mock `/tmp` JSON leaderboard store in `server.ts` with PostgreSQL (Cloud SQL + Drizzle ORM) or Firestore to preserve player lap records, seasonal leaderboards, and cloud-hosted Ghost Replay binary blobs across server restarts.
2. **Real-Time Multiplayer & Ghost Lobbies:** Upgrade Express with WebSockets (`ws` / Socket.IO) to stream live position/yaw packets across up to 8 concurrent drivers in shared Canyon Skyway time-trial rooms.
3. **Server-Side Telemetry & Anti-Cheat Validation:** Have clients submit checkpoint split timestamps and compressed input hashes on lap completion so `POST /api/leaderboard` can verify physics feasibility (`min lap duration`, gate order) before committing Top-10 records.
4. **Mobile & Gamepad Controls:** Wire an on-screen dual-thumbstick / tilt overlay directly into the existing `setVirtualInput()`, `triggerVirtualJump()`, and `triggerVirtualDash()` hooks on `StriderGameEngine`, plus HTML5 Gamepad API polling.
5. **Visual & Audio Polish Pass:** Add planar puddle reflections or env-map intensity boosts during `rain`, dynamic engine RPM pitch synthesis tied to `horizSpeed`, and a multi-circuit selector (Night Neon Canyon, Alpine Switchback).
6. **Automated Regression Suite:** Add Playwright CI end-to-end checks verifying `3-2-1-GO` input lock, weather friction transition, ghost recording/playback, and leaderboard CRUD assertions on every PR.
