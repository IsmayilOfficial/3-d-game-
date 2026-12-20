import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GameAudio } from './audio';
import { CameraRigController } from './camera';
import { DofPostProcessor } from './dofPostProcess';
import { createReplayCarSample, GhostManager, ReplayCarSample } from './ghost';
import { HudEmitter } from './hudEmitter';
import { InputManager } from './input';
import { buildLevel, BuiltLevel } from './level';
import { createGhostCarModel, createPlayerModel, GhostRig, PlayerRig } from './models';
import {
  CharacterController,
  groundHeightAt,
  PHYSICS_CONSTANTS,
  StaticColliderGrid,
  stepCrates,
} from './physics';
import { SeededRng } from './rng';
import { ScoringManager } from './scoring';
import {
  CarPaintId,
  GameSettings,
  getCarPaintPreset,
  loadSettings,
  saveSettings,
} from './settings';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import {
  computeMedalTier,
  getBestMedalKey,
  getBestTimeKey,
  getTrackDefinition,
} from './tracks';
import {
  GamePhase,
  GhostFrame,
  MedalTier,
  MinimapTrackRect,
  ReplayCameraPreset,
  TrackId,
  WeatherMode,
} from './types';
import { WeatherSystem } from './weather';

// Pre-allocated math helpers (zero GC in render loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _renderPos = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

interface ParticleSlot {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
}

const PARTICLE_COUNT = 128;
const SKID_MAX = 360;

export interface DebugGameState {
  phase: GamePhase;
  seed: number;
  elapsedTime: number;
  lapElapsedTime: number;
  currentLap: number;
  checkpointIndex: number;
  score: number;
  combo: number;
  bestCombo: number;
  trackId: TrackId;
  weather: string;
  weatherMode: WeatherMode;
  carPaint: CarPaintId;
  bestMedal: MedalTier;
  grounded: boolean;
  isDrifting: boolean;
  driftTier: 0 | 1 | 2 | 3;
  miniTurboActive: boolean;
  skidCount: number;
  position: { x: number; y: number; z: number };
  velocity: { x: number; y: number; z: number };
  yaw: number;
  speed: number;
}

export interface DebugGameHook {
  start: (options?: { seed?: number; skipCountdown?: boolean }) => void;
  pause: () => void;
  resume: () => void;
  startReplay: () => void;
  exitReplay: () => void;
  enterPhotoMode: () => void;
  exitPhotoMode: () => void;
  setPhotoDof: (amount: number) => void;
  setPhotoFov: (fov: number) => void;
  togglePhotoVignette: () => void;
  setTrack: (trackId: TrackId) => void;
  setWeatherMode: (mode: WeatherMode) => void;
  setCarPaint: (paint: CarPaintId) => void;
  captureScreenshot: () => string | null;
  setSeed: (seed: number) => void;
  getState: () => DebugGameState;
}

declare global {
  interface Window {
    __game?: DebugGameHook;
  }
}

export class StriderGameEngine {
  public readonly audio: GameAudio;
  public readonly hudEmitter: HudEmitter;

  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly envTex: THREE.Texture;
  private readonly textures: ProceduralTextureSet;
  private level: BuiltLevel;
  private readonly staticGrid: StaticColliderGrid;
  private readonly weather: WeatherSystem;
  private readonly playerRig: PlayerRig;
  private readonly ghostRig: GhostRig;
  private readonly controller: CharacterController;
  private readonly rng: SeededRng;
  private readonly input: InputManager;
  private readonly scoring: ScoringManager;
  private readonly ghost: GhostManager;
  private readonly cameraRig: CameraRigController;
  private readonly dofPost: DofPostProcessor;

  private readonly particlesMesh: THREE.InstancedMesh;
  private readonly particles: ParticleSlot[] = [];
  private readonly skidMesh: THREE.InstancedMesh;
  private skidCursor = 0;
  private skidCount = 0;
  private skidEmitTimer = 0;
  private tireScreechTimer = 0;
  private sparkEmitTimer = 0;
  private nitroSpeedLinesIntensity = 0;
  private staticTrackRects: MinimapTrackRect[] = [];

  private settings: GameSettings;
  private currentSeed = 0x41504558;
  private readonly isSoftwareGl: boolean;
  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private accumulator = 0;
  private simTime = 0;
  private visualTime = 0;

  // Render interpolation state
  private readonly prevPlayerPos = new THREE.Vector3(0, 0.25, 12);
  private readonly currPlayerPos = new THREE.Vector3(0, 0.25, 12);
  private prevPlayerYaw = Math.PI;
  private currPlayerYaw = Math.PI;
  private stepVisualOffsetY = 0;

  // Game progression state
  private phase: GamePhase = 'title';
  private trackId: TrackId = 'canyon';
  private elapsedTime = 0;
  private bestTime: number | null = null;
  private bestMedal: MedalTier = 'none';
  private lastLapMedal: MedalTier = 'none';
  private splitBanner: { gateIndex: number; time: number; delta: number | null } | null = null;
  private splitBannerTimer = 0;
  private lastSplitDelta: number | null = null;
  private health = 3;
  private readonly maxHealth = 3;
  private invulnTimer = 0;
  private hitstopTimer = 0;
  private lastCollisionHitFrame = false;
  private currentLap = 1;
  private readonly totalLaps = 3;
  private circuitsCompleted = 0;
  private checkpointIndex = 0;
  private orbsCollected = 0;
  private currentSector = 'SECTOR 1 · START PLAZA';
  private squashY = 1;
  private squashXZ = 1;
  private countdownTimer = 0;
  private countdownLastStep = 3;
  private goBannerTimer = 0;

  // Cinematic replay state
  private replayFrames: GhostFrame[] = [];
  private replayTime = 0;
  private replayDuration = 0;
  private replayCursor = 0;
  private replayPaused = false;
  private replaySpeed = 1;
  private replayPreSlowMoSpeed = 1;
  private replayCameraPreset: ReplayCameraPreset = 'auto';
  private replayPhotoMode = false;
  private photoDof = 0;
  private photoFov = 62;
  private photoVignette = false;
  private replaySourcePhase: 'victory' | 'gameover' = 'victory';
  private readonly replaySample: ReplayCarSample = createReplayCarSample();

  constructor(container: HTMLElement, hudEmitter?: HudEmitter) {
    this.container = container;
    this.hudEmitter = hudEmitter ?? new HudEmitter();
    this.audio = new GameAudio();
    this.rng = new SeededRng(this.currentSeed);
    this.scoring = new ScoringManager();

    try {
      const savedCircuits = localStorage.getItem('apex_strider_circuits_completed');
      if (savedCircuits) {
        const parsed = parseInt(savedCircuits, 10);
        if (!Number.isNaN(parsed) && parsed >= 0) this.circuitsCompleted = parsed;
      }
    } catch {
      // Ignore storage errors
    }

    // 1. Software WebGL probe
    this.isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) ?? '');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.settings = loadSettings(this.isSoftwareGl ? 'low' : 'high');
    this.trackId = this.settings.trackId;
    this.loadTrackRecords(this.trackId);

    // 2. WebGLRenderer setup
    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl && this.settings.quality !== 'low',
        powerPreference: 'high-performance',
      });
    } catch {
      this.renderer = new THREE.WebGLRenderer({ antialias: false });
    }
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const initW = Math.max(1, container.clientWidth || window.innerWidth || 1280);
    const initH = Math.max(1, container.clientHeight || window.innerHeight || 720);
    this.renderer.setSize(initW, initH);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // 3. Scene, Sky & Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9dd5f3);
    this.scene.fog = new THREE.FogExp2(0x9dd5f3, 0.0046);

    // 4. Camera Rig
    this.camera = new THREE.PerspectiveCamera(62, initW / initH, 0.2, 420);
    this.cameraRig = new CameraRigController(this.camera, this.rng);
    this.dofPost = new DofPostProcessor();

    // 5. Studio RoomEnvironment PMREM
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTex = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.envTex;
    roomEnv.dispose();
    pmrem.dispose();

    // 6. 3-Point Lighting Rig
    this.hemiLight = new THREE.HemisphereLight(0x93d5ff, 0xc27b4a, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.25);
    this.sunLight.position.set(28, 42, 24);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    const d = 26;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 110;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.65);
    this.rimLight.position.set(-25, 18, -35);
    this.scene.add(this.rimLight);

    // 7. Textures, Level, Broadphase Grid, Weather, Rigs & Controllers
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.level = buildLevel(this.textures, this.rng, this.trackId);
    this.scene.add(this.level.group);

    this.staticGrid = new StaticColliderGrid(this.level.staticColliders);

    this.weather = new WeatherSystem({
      scene: this.scene,
      sunLight: this.sunLight,
      hemiLight: this.hemiLight,
      rimLight: this.rimLight,
      trackMaterial: this.level.trackMaterial,
      rng: this.rng,
    });
    this.weather.setWeatherMode(this.settings.weatherMode, true);

    this.publishTrackStaticData();

    this.playerRig = createPlayerModel(this.textures.contactShadowMap);
    this.applyCarPaint(this.settings.carPaint);
    this.scene.add(this.playerRig.root);

    this.ghostRig = createGhostCarModel(this.textures.contactShadowMap);
    this.scene.add(this.ghostRig.root);
    this.ghost = new GhostManager(this.ghostRig, this.trackId);

    this.controller = new CharacterController();
    this.controller.rebuildBroadphase(this.level.staticColliders);

    this.input = new InputManager(
      this.renderer.domElement,
      this.settings.keybindings,
      () => this.phase,
      {
        onTogglePause: () => {
          if (this.phase === 'playing') this.pauseGame();
          else if (this.phase === 'paused') this.resumeGame();
        },
        onStartFromTitle: () => this.startGame(),
        onRespawn: () => this.respawnAtCheckpoint(),
        onToggleCameraMode: () => {
          if (this.phase === 'replay') this.cycleReplayCamera();
          else this.toggleCameraMode();
        },
        onToggleGhost: () => this.toggleGhost(),
        onExitReplay: () => this.exitReplay(),
        onToggleReplayPause: () => this.toggleReplayPause(),
        onExitPhotoMode: () => this.exitPhotoMode(),
        onCapturePhoto: () => {
          this.captureScreenshot();
        },
        onCameraDrag: (dx, dy) => {
          if (
            this.phase === 'replay' &&
            this.replayPhotoMode &&
            this.replayCameraPreset !== 'chase'
          ) {
            this.cameraRig.syncOrbitFromCurrentPose(
              this.replaySample.x,
              this.replaySample.y,
              this.replaySample.z,
            );
            this.replayCameraPreset = 'chase';
          }
          this.cameraRig.addDragDelta(dx, dy);
        },
        onUnlockAudio: () => this.audio.unlock(),
      },
      () => this.replayPhotoMode,
    );

    // 8. Pooled InstancedMesh particles
    const pGeo = new THREE.DodecahedronGeometry(0.18, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particlesMesh = new THREE.InstancedMesh(pGeo, pMat, PARTICLE_COUNT);
    this.particlesMesh.frustumCulled = false;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(0, -999, 0),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.4,
        size: 1,
        color: new THREE.Color(0xffffff),
      });
      _dummy.position.set(0, -999, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.particlesMesh.setMatrixAt(i, _dummy.matrix);
      this.particlesMesh.setColorAt(i, _color.setHex(0xffffff));
    }
    this.particlesMesh.instanceMatrix.needsUpdate = true;
    if (this.particlesMesh.instanceColor) this.particlesMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.particlesMesh);

    // 8b. Pooled InstancedMesh tire skid marks (ring buffer, zero GC)
    const skidGeo = new THREE.PlaneGeometry(0.32, 0.78);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, SKID_MAX);
    this.skidMesh.frustumCulled = false;
    this.clearSkidMarks();
    this.scene.add(this.skidMesh);

    this.applySettings(this.settings);
    this.resetRunState();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.registerDebugHook();
    this.emitHud();
    this.scheduleNextFrame();
  }

  private registerDebugHook(): void {
    if (!import.meta.env.DEV) return;
    window.__game = {
      start: (options?: { seed?: number; skipCountdown?: boolean }) => {
        if (typeof options?.seed === 'number') {
          this.setSeed(options.seed);
        }
        this.startGame(Boolean(options?.skipCountdown));
      },
      pause: () => this.pauseGame(),
      resume: () => this.resumeGame(),
      startReplay: () => this.startReplay(),
      exitReplay: () => this.exitReplay(),
      enterPhotoMode: () => this.enterPhotoMode(),
      exitPhotoMode: () => this.exitPhotoMode(),
      setPhotoDof: (amount: number) => this.setPhotoDof(amount),
      setPhotoFov: (fov: number) => this.setPhotoFov(fov),
      togglePhotoVignette: () => this.togglePhotoVignette(),
      setTrack: (trackId: TrackId) => this.setTrack(trackId),
      setWeatherMode: (mode: WeatherMode) => this.setWeatherMode(mode),
      setCarPaint: (paint: CarPaintId) => this.setCarPaint(paint),
      captureScreenshot: () => this.captureScreenshot(),
      setSeed: (seed: number) => this.setSeed(seed),
      getState: () => ({
        phase: this.phase,
        seed: this.currentSeed,
        elapsedTime: this.elapsedTime,
        lapElapsedTime: this.ghost.lapElapsedTime,
        currentLap: this.currentLap,
        checkpointIndex: this.checkpointIndex,
        score: this.scoring.score,
        combo: this.scoring.combo,
        bestCombo: this.scoring.bestCombo,
        trackId: this.trackId,
        weather: this.weather.getWeather(),
        weatherMode: this.weather.getWeatherMode(),
        carPaint: this.settings.carPaint,
        bestMedal: this.bestMedal,
        grounded: this.controller.grounded,
        isDrifting: this.controller.isDrifting,
        driftTier: this.controller.driftTier,
        miniTurboActive: this.controller.miniTurboTimer > 0,
        skidCount: this.skidCount,
        position: {
          x: this.controller.position.x,
          y: this.controller.position.y,
          z: this.controller.position.z,
        },
        velocity: {
          x: this.controller.velocity.x,
          y: this.controller.velocity.y,
          z: this.controller.velocity.z,
        },
        yaw: this.controller.yaw,
        speed: Math.hypot(this.controller.velocity.x, this.controller.velocity.z),
      }),
    };
  }

  private loadTrackRecords(trackId: TrackId): void {
    this.bestTime = null;
    this.bestMedal = 'none';
    try {
      const saved = localStorage.getItem(getBestTimeKey(trackId));
      if (saved) {
        const parsed = parseFloat(saved);
        if (Number.isFinite(parsed) && parsed > 0) this.bestTime = parsed;
      }
      const savedMedal = localStorage.getItem(getBestMedalKey(trackId));
      if (savedMedal === 'gold' || savedMedal === 'silver' || savedMedal === 'bronze') {
        this.bestMedal = savedMedal;
      }
    } catch {
      // Ignore storage errors
    }
  }

  private publishTrackStaticData(): void {
    const def = getTrackDefinition(this.trackId);
    this.staticTrackRects = [
      ...this.level.staticColliders
        .filter((c) => c.tag === 'ground')
        .map((c) => ({
          minX: c.minX,
          maxX: c.maxX,
          minZ: c.minZ,
          maxZ: c.maxZ,
          kind: 'deck' as const,
        })),
      ...this.level.ramps.map((r) => ({
        minX: r.minX,
        maxX: r.maxX,
        minZ: r.minZ,
        maxZ: r.maxZ,
        kind: 'ramp' as const,
      })),
    ];

    this.hudEmitter.setStaticData({
      trackId: this.trackId,
      trackName: def.name,
      medalTargets: { ...def.medals },
      totalLaps: this.totalLaps,
      totalCheckpoints: this.level.checkpoints.length,
      totalOrbs: this.level.orbs.length,
      maxHealth: this.maxHealth,
      trackRects: this.staticTrackRects,
      checkpoints: this.level.checkpoints.map((cp, idx) => ({
        index: cp.index,
        x: cp.position.x,
        z: cp.position.z,
        isFinish: idx === this.level.checkpoints.length - 1,
      })),
    });
  }

  private applyCarPaint(paintId: CarPaintId): void {
    const preset = getCarPaintPreset(paintId);
    this.playerRig.paintMat.color.setHex(preset.hex);
    this.playerRig.paintMat.roughness = preset.roughness;
    this.playerRig.paintMat.metalness = preset.metalness;
    this.playerRig.paintMat.clearcoat = preset.clearcoat;
    this.playerRig.paintMat.needsUpdate = true;
  }

  public setCarPaint(paintId: CarPaintId): void {
    this.settings = { ...this.settings, carPaint: paintId };
    saveSettings(this.settings);
    this.applyCarPaint(paintId);
    this.emitHud();
  }

  public setWeatherMode(mode: WeatherMode): void {
    this.settings = { ...this.settings, weatherMode: mode };
    saveSettings(this.settings);
    this.weather.setWeatherMode(mode, this.phase === 'title' || this.phase === 'countdown');
    this.emitHud();
  }

  public setTrack(trackId: TrackId): void {
    if (trackId === this.trackId) return;
    this.trackId = trackId;
    this.settings = { ...this.settings, trackId };
    saveSettings(this.settings);

    this.scene.remove(this.level.group);
    this.level.dispose();

    this.level = buildLevel(this.textures, this.rng, trackId);
    this.scene.add(this.level.group);
    this.staticGrid.rebuild(this.level.staticColliders);
    this.controller.rebuildBroadphase(this.level.staticColliders);
    this.weather.setTrackMaterial(this.level.trackMaterial);

    this.loadTrackRecords(trackId);
    this.ghost.setTrack(trackId);
    this.publishTrackStaticData();

    if (this.phase === 'replay') {
      this.replayPhotoMode = false;
      this.phase = 'title';
    }
    this.resetRunState();
    this.emitHud();
  }

  public setSeed(seed: number): void {
    const normalized = Math.floor(Number.isFinite(seed) ? seed : 1) >>> 0;
    this.currentSeed = normalized === 0 ? 1 : normalized;
    this.rng.setSeed(this.currentSeed);
  }

  public getSettings(): GameSettings {
    return {
      ...this.settings,
      keybindings: { ...this.settings.keybindings },
    };
  }

  public updateSettings(next: GameSettings): void {
    this.settings = {
      ...next,
      keybindings: { ...next.keybindings },
    };
    saveSettings(this.settings);
    this.applySettings(this.settings);
    this.emitHud();
  }

  private applySettings(s: GameSettings): void {
    this.input.setKeyBindings(s.keybindings);
    this.audio.setVolumes(s.masterVolume, s.musicVolume, s.sfxVolume);
    this.cameraRig.reduceMotion = s.reduceMotion;
    this.applyCarPaint(s.carPaint);
    this.weather.setWeatherMode(
      s.weatherMode,
      this.phase === 'title' || this.phase === 'paused' || this.phase === 'countdown',
    );
    if (s.trackId !== this.trackId && this.level) {
      this.setTrack(s.trackId);
    }

    const dpr = window.devicePixelRatio || 1;
    if (this.isSoftwareGl || s.quality === 'low') {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      this.sunLight.castShadow = false;
      this.weather.setParticleScale(0.35);
    } else if (s.quality === 'medium') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.5));
      this.renderer.shadowMap.enabled = true;
      this.sunLight.castShadow = true;
      this.updateShadowResolution(1024);
      this.weather.setParticleScale(0.65);
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, 2));
      this.renderer.shadowMap.enabled = true;
      this.sunLight.castShadow = true;
      this.updateShadowResolution(2048);
      this.weather.setParticleScale(1.0);
    }
    this.handleResize();
  }

  private updateShadowResolution(size: number): void {
    if (
      this.sunLight.shadow.mapSize.width === size &&
      this.sunLight.shadow.mapSize.height === size
    ) {
      return;
    }
    this.sunLight.shadow.mapSize.set(size, size);
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }
    this.sunLight.shadow.needsUpdate = true;
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth || 1280);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight || 720);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    const maxDpr =
      this.isSoftwareGl || this.settings.quality === 'low'
        ? 1
        : this.settings.quality === 'medium'
          ? 1.5
          : 2;
    const effectiveDpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.renderer.setPixelRatio(effectiveDpr);
    this.dofPost.setSize(w, h, effectiveDpr);
  };

  public setVirtualInput(x: number, z: number): void {
    this.input.setVirtualInput(x, z);
  }

  public triggerVirtualJump(): void {
    this.input.triggerVirtualJump();
  }

  public triggerVirtualDash(): void {
    this.input.triggerVirtualDash();
  }

  public getSubmittableGhostFrames(): GhostFrame[] {
    return this.ghost.getSubmittableGhostFrames();
  }

  public startGame(skipCountdown = false): void {
    this.audio.unlock();
    this.rng.setSeed(this.currentSeed);
    this.resetRunState();
    this.input.clearAll();
    this.accumulator = 0;
    this.simTime = 0;
    this.lastTime = performance.now();

    if (skipCountdown) {
      this.countdownTimer = 0;
      this.countdownLastStep = 0;
      this.goBannerTimer = 0.75;
      this.phase = 'playing';
      this.audio.playCountdownBeep(true);
    } else {
      this.countdownTimer = 3.0;
      this.countdownLastStep = 3;
      this.goBannerTimer = 0;
      this.phase = 'countdown';
      this.audio.playCountdownBeep(false);
    }
    this.emitHud();
  }

  public pauseGame(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.input.clearAll();
      this.emitHud();
    }
  }

  public resumeGame(): void {
    if (this.phase === 'paused') {
      this.phase = 'playing';
      this.accumulator = 0;
      this.lastTime = performance.now();
      this.emitHud();
    }
  }

  public toggleMute(): void {
    this.audio.toggleMute();
    this.emitHud();
  }

  public toggleCameraMode(): void {
    this.cameraRig.toggleMode();
    this.emitHud();
  }

  public toggleGhost(): void {
    this.ghost.toggle();
    this.emitHud();
  }

  public startReplay(): void {
    const frames = this.ghost.getReplayFrames();
    if (frames.length < 2) return;

    this.replaySourcePhase = this.phase === 'gameover' ? 'gameover' : 'victory';
    this.replayFrames = frames;
    this.replayTime = 0;
    this.replayDuration = Math.max(0.1, frames[frames.length - 1].t);
    this.replayCursor = 0;
    this.replayPaused = false;
    this.replaySpeed = 1;
    this.replayPreSlowMoSpeed = 1;
    this.replayCameraPreset = 'auto';
    this.replayPhotoMode = false;
    this.photoDof = 0;
    this.photoFov = 62;
    this.photoVignette = false;
    this.phase = 'replay';
    this.lastTime = performance.now();

    this.ghost.hide();
    this.input.clearAll();
    this.cameraRig.resetReplayShot();
    this.replayCursor = GhostManager.sampleFrameAt(
      this.replayFrames,
      0,
      this.replaySample,
      0,
    );
    _renderPos.set(this.replaySample.x, this.replaySample.y, this.replaySample.z);
    this.updateReplayVisuals(0.016, this.replaySample);
    this.emitHud();
  }

  public exitReplay(): void {
    if (this.phase !== 'replay') return;
    this.replayPhotoMode = false;
    this.photoDof = 0;
    this.photoFov = 62;
    this.photoVignette = false;
    this.phase = this.replaySourcePhase;
    this.cameraRig.restoreGameplayFov();
    this.input.clearAll();
    this.ghost.hide();
    this.playerRig.root.position.copy(this.currPlayerPos);
    this.playerRig.root.rotation.y = this.currPlayerYaw;
    this.emitHud();
  }

  public enterPhotoMode(): void {
    if (this.phase !== 'replay') return;
    this.replayPaused = true;
    this.replayPhotoMode = true;
    this.photoDof = 0;
    this.photoVignette = false;
    this.photoFov = Math.round(THREE.MathUtils.clamp(this.camera.fov, 28, 105));
    this.input.clearAll();
    this.emitHud();
  }

  public exitPhotoMode(): void {
    if (this.phase !== 'replay' || !this.replayPhotoMode) return;
    this.replayPhotoMode = false;
    this.photoDof = 0;
    this.photoVignette = false;
    this.input.clearAll();
    this.emitHud();
  }

  public setPhotoDof(amount: number): void {
    if (!Number.isFinite(amount)) return;
    this.photoDof = THREE.MathUtils.clamp(amount, 0, 1);
    this.emitHud();
  }

  public setPhotoFov(fov: number): void {
    if (!Number.isFinite(fov)) return;
    this.photoFov = Math.round(THREE.MathUtils.clamp(fov, 28, 105));
    if (this.phase === 'replay' && this.replayPhotoMode) {
      this.camera.fov = this.photoFov;
      this.camera.updateProjectionMatrix();
    }
    this.emitHud();
  }

  public togglePhotoVignette(): void {
    if (this.phase !== 'replay' || !this.replayPhotoMode) return;
    this.photoVignette = !this.photoVignette;
    this.emitHud();
  }

  private renderFrame(): void {
    if (
      this.phase === 'replay' &&
      this.replayPhotoMode &&
      (this.photoDof > 0.001 || this.photoVignette)
    ) {
      const focusDistance = Math.max(
        1.5,
        Math.hypot(
          this.camera.position.x - this.replaySample.x,
          this.camera.position.y - (this.replaySample.y + 0.75),
          this.camera.position.z - this.replaySample.z,
        ),
      );
      this.dofPost.render(
        this.renderer,
        this.scene,
        this.camera,
        focusDistance,
        this.photoDof,
        this.photoVignette,
      );
      return;
    }
    this.renderer.render(this.scene, this.camera);
  }

  public captureScreenshot(): string | null {
    if (this.disposed) return null;
    // Synchronously render (including DoF/FOV when active) before reading the WebGL drawing buffer
    this.renderFrame();
    const dataUrl = this.renderer.domElement.toDataURL('image/png');
    if (typeof document !== 'undefined') {
      const link = document.createElement('a');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      link.download = `apex-strider-photo-${stamp}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
    return dataUrl;
  }

  public toggleReplayPause(): void {
    if (this.phase !== 'replay') return;
    if (this.replayPaused && this.replayTime >= this.replayDuration - 0.02) {
      this.replayTime = 0;
      this.replayCursor = 0;
      this.cameraRig.resetReplayShot();
    }
    this.replayPaused = !this.replayPaused;
    this.emitHud();
  }

  public restartReplay(): void {
    if (this.phase !== 'replay') return;
    this.replayTime = 0;
    this.replayCursor = 0;
    this.replayPaused = false;
    this.cameraRig.resetReplayShot();
    this.replayCursor = GhostManager.sampleFrameAt(
      this.replayFrames,
      0,
      this.replaySample,
      0,
    );
    _renderPos.set(this.replaySample.x, this.replaySample.y, this.replaySample.z);
    this.updateReplayVisuals(0.016, this.replaySample);
    this.emitHud();
  }

  public setReplaySpeed(speed: number): void {
    if (this.phase !== 'replay') return;
    this.replaySpeed =
      speed === 0.25 || speed === 0.5 || speed === 2 ? speed : 1;
    if (this.replaySpeed !== 0.25) {
      this.replayPreSlowMoSpeed = this.replaySpeed;
    }
    this.emitHud();
  }

  public toggleReplaySlowMo(): void {
    if (this.phase !== 'replay') return;
    if (this.replaySpeed === 0.25) {
      this.replaySpeed =
        this.replayPreSlowMoSpeed === 0.5 || this.replayPreSlowMoSpeed === 2
          ? this.replayPreSlowMoSpeed
          : 1;
    } else {
      this.replayPreSlowMoSpeed = this.replaySpeed;
      this.replaySpeed = 0.25;
    }
    this.emitHud();
  }

  public seekReplay(time: number): void {
    if (this.phase !== 'replay') return;
    this.replayTime = THREE.MathUtils.clamp(time, 0, this.replayDuration);
    this.replayCursor = 0;
    this.cameraRig.resetReplayShot();
    this.replayCursor = GhostManager.sampleFrameAt(
      this.replayFrames,
      this.replayTime,
      this.replaySample,
      0,
    );
    _renderPos.set(this.replaySample.x, this.replaySample.y, this.replaySample.z);
    this.updateReplayVisuals(0.016, this.replaySample);
    this.emitHud();
  }

  public cycleReplayCamera(): void {
    if (this.phase !== 'replay') return;
    const order: ReplayCameraPreset[] = ['auto', 'chase', 'trackside', 'helicopter', 'hood'];
    const idx = order.indexOf(this.replayCameraPreset);
    this.replayCameraPreset = order[(idx + 1) % order.length];
    this.cameraRig.resetReplayShot();
    this.emitHud();
  }

  public setReplayCameraPreset(preset: ReplayCameraPreset): void {
    if (this.phase !== 'replay') return;
    this.replayCameraPreset = preset;
    this.cameraRig.resetReplayShot();
    this.emitHud();
  }

  public respawnAtCheckpoint(): void {
    const cpIdx = Math.max(0, this.checkpointIndex - 1);
    const spawnPos =
      this.checkpointIndex > 0
        ? new THREE.Vector3(
            this.level.checkpoints[cpIdx].position.x,
            this.level.checkpoints[cpIdx].position.y + 0.35,
            this.level.checkpoints[cpIdx].position.z,
          )
        : new THREE.Vector3(0, 0.25, 12);

    this.controller.reset(spawnPos, Math.PI);
    this.prevPlayerPos.copy(spawnPos);
    this.currPlayerPos.copy(spawnPos);
    this.prevPlayerYaw = Math.PI;
    this.currPlayerYaw = Math.PI;
    this.stepVisualOffsetY = 0;
    this.cameraRig.yaw = 0;
    this.scoring.breakCombo();
    this.spawnBurst(spawnPos, 0x38bdf8, 14, 6);
    this.emitHud();
  }

  private resetRunState(): void {
    const def = getTrackDefinition(this.trackId);
    this.elapsedTime = 0;
    this.simTime = 0;
    this.accumulator = 0;
    this.health = this.maxHealth;
    this.invulnTimer = 0;
    this.hitstopTimer = 0;
    this.lastCollisionHitFrame = false;
    this.currentLap = 1;
    this.checkpointIndex = 0;
    this.orbsCollected = 0;
    this.currentSector = `SECTOR 1 · ${def.name.toUpperCase()}`;
    this.splitBanner = null;
    this.splitBannerTimer = 0;
    this.lastSplitDelta = null;
    this.lastLapMedal = 'none';
    this.stepVisualOffsetY = 0;
    this.countdownTimer = 0;
    this.countdownLastStep = 3;
    this.goBannerTimer = 0;

    this.scoring.reset();
    this.cameraRig.reset();

    const spawnPos = new THREE.Vector3(def.spawn.x, def.spawn.y, def.spawn.z);
    this.controller.reset(spawnPos, Math.PI);
    this.prevPlayerPos.copy(spawnPos);
    this.currPlayerPos.copy(spawnPos);
    this.prevPlayerYaw = Math.PI;
    this.currPlayerYaw = Math.PI;
    this.playerRig.root.position.copy(spawnPos);
    this.playerRig.root.rotation.y = Math.PI;

    this.weather.reset();
    this.ghost.resetRun();
    this.ghost.resetLap(this.controller, this.playerRig);
    this.clearSkidMarks();
    this.skidEmitTimer = 0;
    this.tireScreechTimer = 0;
    this.sparkEmitTimer = 0;
    this.nitroSpeedLinesIntensity = 0;

    // Reset checkpoints
    this.level.checkpoints.forEach((cp, idx) => {
      cp.cleared = false;
      const isFinish = idx === this.level.checkpoints.length - 1;
      const mat = cp.ringMesh.material as THREE.MeshStandardMaterial;
      mat.color.setHex(isFinish ? 0xfbbf24 : 0x38bdf8);
      mat.emissive.setHex(isFinish ? 0xf59e0b : 0x0284c7);
    });

    // Reset orbs
    this.level.orbs.forEach((orb) => {
      orb.collected = false;
      orb.mesh.visible = true;
    });

    // Reset crates
    this.level.crates.forEach((crate, idx) => {
      const init = this.level.initialCratePositions[idx];
      crate.position.set(init.x, init.y, init.z);
      crate.velocity.set(0, 0, 0);
      const h = crate.halfSize;
      crate.collider.minX = init.x - h;
      crate.collider.maxX = init.x + h;
      crate.collider.minY = init.y;
      crate.collider.maxY = init.y + h * 2;
      crate.collider.minZ = init.z - h;
      crate.collider.maxZ = init.z + h;
      crate.mesh.position.copy(crate.position);
    });

    // Reset hazards
    this.level.hazards.forEach((hz) => {
      hz.hitCooldown = 0;
      hz.telegraphTimer = 0;
    });
  }

  private spawnBurst(origin: THREE.Vector3, hexColor: number, count: number, speed: number): void {
    let spawned = 0;
    for (let i = 0; i < PARTICLE_COUNT && spawned < count; i++) {
      const p = this.particles[i];
      if (!p.active) {
        p.active = true;
        p.pos.copy(origin);
        p.pos.y += 0.25;
        const theta = this.rng.next() * Math.PI * 2;
        const up = 0.25 + this.rng.next() * 0.85;
        const spd = speed * (0.45 + this.rng.next() * 0.7);
        p.vel.set(Math.cos(theta) * spd, up * spd, Math.sin(theta) * spd);
        p.maxLife = 0.28 + this.rng.next() * 0.24;
        p.life = p.maxLife;
        p.size = 0.65 + this.rng.next() * 0.8;
        p.color.setHex(hexColor);
        spawned++;
      }
    }
  }

  private clearSkidMarks(): void {
    this.skidCursor = 0;
    this.skidCount = 0;
    for (let i = 0; i < SKID_MAX; i++) {
      _dummy.position.set(0, -999, 0);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.skidMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  private emitRearTireSkidAndSparks(yaw: number, emitSkid: boolean, emitSparks: boolean, sparkColor: number): void {
    const pos = this.controller.position;
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    const rightX = -cosY;
    const rightZ = sinY;
    const rearOffset = -0.82;
    const halfTrack = 0.62;
    const skidY = this.controller.groundY + 0.04;

    if (emitSkid) {
      for (let side = -1; side <= 1; side += 2) {
        const wx = pos.x + sinY * rearOffset + rightX * (side * halfTrack);
        const wz = pos.z + cosY * rearOffset + rightZ * (side * halfTrack);
        _dummy.position.set(wx, skidY, wz);
        _dummy.rotation.set(0, yaw, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.skidMesh.setMatrixAt(this.skidCursor, _dummy.matrix);
        this.skidCursor = (this.skidCursor + 1) % SKID_MAX;
        if (this.skidCount < SKID_MAX) this.skidCount++;
      }
      this.skidMesh.instanceMatrix.needsUpdate = true;
    }

    if (emitSparks) {
      for (let side = -1; side <= 1; side += 2) {
        const wx = pos.x + sinY * rearOffset + rightX * (side * halfTrack);
        const wz = pos.z + cosY * rearOffset + rightZ * (side * halfTrack);
        _vec3A.set(wx, pos.y + 0.08, wz);
        this.spawnSpark(_vec3A, sparkColor, -sinY * 5.5 + (this.rng.next() - 0.5) * 3.0, 2.2 + this.rng.next() * 3.2, -cosY * 5.5 + (this.rng.next() - 0.5) * 3.0);
      }
    }
  }

  private spawnSpark(origin: THREE.Vector3, hexColor: number, vx: number, vy: number, vz: number): void {
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const p = this.particles[i];
      if (!p.active) {
        p.active = true;
        p.pos.copy(origin);
        p.vel.set(vx, vy, vz);
        p.maxLife = 0.16 + this.rng.next() * 0.14;
        p.life = p.maxLife;
        p.size = 0.42 + this.rng.next() * 0.35;
        p.color.setHex(hexColor);
        return;
      }
    }
  }

  private updateMovingWorld(dt: number, totalTime: number, updateCrates: boolean): void {
    for (let i = 0; i < this.level.movingPlatforms.length; i++) {
      const plat = this.level.movingPlatforms[i];
      const prevX = plat.mesh.position.x;
      const prevY = plat.mesh.position.y;
      const prevZ = plat.mesh.position.z;

      const offset = Math.sin(totalTime * plat.speed + plat.phaseOffset) * plat.amplitude;
      plat.mesh.position.copy(plat.origin);
      if (plat.axis === 'x') plat.mesh.position.x += offset;
      else if (plat.axis === 'y') plat.mesh.position.y += offset;
      else plat.mesh.position.z += offset;

      plat.deltaPos.set(
        plat.mesh.position.x - prevX,
        plat.mesh.position.y - prevY,
        plat.mesh.position.z - prevZ,
      );

      plat.collider.minX += plat.deltaPos.x;
      plat.collider.maxX += plat.deltaPos.x;
      plat.collider.minY += plat.deltaPos.y;
      plat.collider.maxY += plat.deltaPos.y;
      plat.collider.minZ += plat.deltaPos.z;
      plat.collider.maxZ += plat.deltaPos.z;
    }

    if (updateCrates) {
      stepCrates(
        dt,
        this.level.crates,
        this.level.staticColliders,
        this.level.ramps,
        this.staticGrid,
      );
    }

    for (let i = 0; i < this.level.checkpoints.length; i++) {
      const cp = this.level.checkpoints[i];
      cp.ringMesh.rotation.y += dt * (cp.cleared ? 2.8 : 1.3);
      cp.ringMesh.rotation.z = Math.sin(totalTime * 1.5 + i) * 0.12;
    }

    for (let i = 0; i < this.level.orbs.length; i++) {
      const orb = this.level.orbs[i];
      if (!orb.collected) {
        orb.mesh.position.y = orb.position.y + Math.sin(totalTime * 3.1 + orb.phase) * 0.22;
        orb.mesh.rotation.y += dt * 2.2;
      }
    }

    this.textures.boostChevronMap.offset.y -= dt * 1.8;

    for (let i = 0; i < this.level.hazards.length; i++) {
      const hz = this.level.hazards[i];
      if (hz.hitCooldown > 0) hz.hitCooldown = Math.max(0, hz.hitCooldown - dt);

      if (hz.type === 'drone') {
        const wave = Math.sin(totalTime * hz.speed + hz.phase);
        const targetOffset = wave * hz.patrolRange;
        hz.position.copy(hz.origin);
        if (hz.patrolAxis === 'x') hz.position.x += targetOffset;
        else hz.position.z += targetOffset;

        hz.position.y = hz.origin.y + Math.sin(totalTime * 4.2 + hz.phase) * 0.18;
        hz.mesh.position.copy(hz.position);

        const nearTurn = Math.abs(wave) > 0.85;
        if (hz.windupRing) {
          const s = nearTurn ? 1.28 + Math.sin(totalTime * 18) * 0.14 : 1.0;
          hz.windupRing.scale.setScalar(s);
          (hz.windupRing.material as THREE.MeshBasicMaterial).opacity = nearTurn ? 0.82 : 0.35;
        }
        const gyro = hz.mesh.getObjectByName('gyro');
        if (gyro) {
          gyro.rotation.y += dt * (nearTurn ? 7.5 : 3.2);
        }
      } else {
        hz.mesh.rotation.y += hz.speed * dt;
      }
    }
  }

  private updateGameplayInteractions(dt: number): void {
    const pos = this.controller.position;

    // 1. Boost pads (with chain risk bonus)
    for (let i = 0; i < this.level.boostPads.length; i++) {
      const pad = this.level.boostPads[i];
      if (pad.cooldown > 0) pad.cooldown = Math.max(0, pad.cooldown - dt);
      if (
        pad.cooldown <= 0 &&
        Math.abs(pos.x - pad.position.x) <= pad.halfExtents.x &&
        Math.abs(pos.z - pad.position.z) <= pad.halfExtents.z &&
        Math.abs(pos.y - pad.position.y) <= 1.2
      ) {
        pad.cooldown = 0.45;
        this.controller.velocity.x = pad.direction.x * pad.boostSpeed;
        this.controller.velocity.z = pad.direction.z * pad.boostSpeed;
        this.controller.velocity.y = Math.max(this.controller.velocity.y, 4.5);
        this.cameraRig.boostFovTimer = 0.65;
        this.cameraRig.addTrauma(0.32);
        this.audio.playBoostPad();
        this.spawnBurst(pos, 0x38bdf8, 16, 9);
        const boostReward = this.scoring.awardBoostPad(pad.id);
        if (boostReward.playNearMissChime) {
          this.audio.playNearMiss(boostReward.combo);
        }
        this.emitHud();
      }
    }

    // 2. Collectible orbs
    for (let i = 0; i < this.level.orbs.length; i++) {
      const orb = this.level.orbs[i];
      if (orb.collected) continue;
      const distSq =
        (pos.x - orb.position.x) ** 2 +
        (pos.y + 0.9 - orb.position.y) ** 2 +
        (pos.z - orb.position.z) ** 2;
      if (distSq <= 2.35) {
        orb.collected = true;
        orb.mesh.visible = false;
        this.orbsCollected++;
        this.scoring.awardCombo(120, 'ENERGY CORE', 0xfbbf24, false);
        this.audio.playOrbPickup(this.scoring.combo);
        this.spawnBurst(orb.position, 0xfbbf24, 12, 6.5);
        this.emitHud();
      }
    }

    // 3. Checkpoints & Finish Arch
    for (let i = 0; i < this.level.checkpoints.length; i++) {
      const cp = this.level.checkpoints[i];
      if (cp.cleared) continue;
      const dx = pos.x - cp.position.x;
      const dz = pos.z - cp.position.z;
      const dy = Math.abs(pos.y - cp.position.y);
      if (dx * dx + dz * dz <= cp.radius * cp.radius && dy < 4.5 && Math.abs(dz) < 2.2) {
        cp.cleared = true;
        this.checkpointIndex = Math.max(this.checkpointIndex, i + 1);
        this.currentSector = cp.sectorName;
        const mat = cp.ringMesh.material as THREE.MeshStandardMaterial;
        mat.color.setHex(0x22c55e);
        mat.emissive.setHex(0x16a34a);

        // Record live sector split delta vs best lap ghost
        const splitRec = this.ghost.recordGateSplit(i, cp.sectorName);
        this.splitBanner = {
          gateIndex: splitRec.gateIndex,
          time: splitRec.time,
          delta: splitRec.delta,
        };
        this.splitBannerTimer = 2.6;
        this.lastSplitDelta = splitRec.delta;

        if (i === this.level.checkpoints.length - 1) {
          this.ghost.finalizeLap(this.controller, this.playerRig);
          const lapMedal = computeMedalTier(this.ghost.lastCompletedLapTime, this.trackId);
          this.lastLapMedal = lapMedal;
          const rankOrder: Record<MedalTier, number> = {
            none: 0,
            bronze: 1,
            silver: 2,
            gold: 3,
          };
          if (rankOrder[lapMedal] > rankOrder[this.bestMedal]) {
            this.bestMedal = lapMedal;
            try {
              localStorage.setItem(getBestMedalKey(this.trackId), lapMedal);
            } catch {
              // Ignore storage errors
            }
          }

          this.circuitsCompleted++;
          try {
            localStorage.setItem('apex_strider_circuits_completed', String(this.circuitsCompleted));
          } catch {
            // Ignore storage errors
          }

          if (this.currentLap < this.totalLaps) {
            this.advanceToNextLap();
          } else {
            this.ghost.finalizeRunSample(this.elapsedTime, this.controller, this.playerRig);
            this.phase = 'victory';
            this.ghost.hide();
            if (this.bestTime === null || this.elapsedTime < this.bestTime) {
              this.bestTime = this.elapsedTime;
              try {
                localStorage.setItem(getBestTimeKey(this.trackId), this.bestTime.toFixed(2));
              } catch {
                // Ignore storage errors
              }
            }
            this.audio.playVictory();
            this.spawnBurst(pos, 0xfbbf24, 32, 11);
            this.emitHud();
          }
          break;
        } else {
          this.audio.playCheckpoint();
          this.spawnBurst(cp.position, 0x22c55e, 18, 7.5);
          this.emitHud();
        }
      }
    }

    // 4. Hazard collisions
    if (this.invulnTimer <= 0 && this.controller.dashTimer <= 0) {
      for (let i = 0; i < this.level.hazards.length; i++) {
        const hz = this.level.hazards[i];
        if (hz.hitCooldown > 0) continue;

        let hit = false;
        _vec3A.set(0, 0, 0);

        if (hz.type === 'drone') {
          const dx = pos.x - hz.position.x;
          const dz = pos.z - hz.position.z;
          const dy = pos.y + 0.8 - (hz.position.y + 1.0);
          const dSq = dx * dx + dz * dz + dy * dy;
          const rSum = hz.radius + this.controller.radius;
          if (dSq < rSum * rSum) {
            hit = true;
            _vec3A.set(dx, 0.5, dz).normalize();
          }
        } else {
          const angle = hz.mesh.rotation.y;
          const dirX = Math.cos(angle);
          const dirZ = -Math.sin(angle);
          const relX = pos.x - hz.position.x;
          const relZ = pos.z - hz.position.z;
          const proj = THREE.MathUtils.clamp(
            relX * dirX + relZ * dirZ,
            -hz.patrolRange,
            hz.patrolRange,
          );
          const closestX = hz.position.x + dirX * proj;
          const closestZ = hz.position.z + dirZ * proj;
          const distX = pos.x - closestX;
          const distZ = pos.z - closestZ;
          const dy = pos.y - hz.position.y;
          if (
            dy > -0.4 &&
            dy < 1.35 &&
            distX * distX + distZ * distZ < (0.45 + this.controller.radius) ** 2
          ) {
            hit = true;
            _vec3A.set(distX, 0.45, distZ).normalize();
          }
        }

        if (hit) {
          this.lastCollisionHitFrame = true;
          hz.hitCooldown = 0.6;
          this.health = Math.max(0, this.health - 1);
          this.invulnTimer = 1.1;
          this.hitstopTimer = this.settings.reduceMotion ? 0 : 0.055;
          this.scoring.breakCombo();
          this.cameraRig.addTrauma(0.85);
          this.controller.velocity.x = _vec3A.x * 14;
          this.controller.velocity.z = _vec3A.z * 14;
          this.controller.velocity.y = 8.5;
          this.controller.grounded = false;
          this.audio.playDamage();
          this.spawnBurst(pos, 0xef4444, 22, 9.5);

          if (this.health <= 0) {
            this.ghost.finalizeRunSample(this.elapsedTime, this.controller, this.playerRig);
            this.ghost.hide();
            this.phase = 'gameover';
          }
          this.emitHud();
          break;
        }
      }
    }

    // 4b. Near-Miss risk detection
    const horizSpeed = Math.hypot(this.controller.velocity.x, this.controller.velocity.z);
    const nearMiss = this.scoring.checkNearMisses(
      pos,
      this.controller.radius,
      this.controller.height,
      horizSpeed,
      this.invulnTimer > 0,
      this.lastCollisionHitFrame,
      this.level.hazards,
      this.level.staticColliders,
      this.level.crates,
    );
    if (nearMiss) {
      if (nearMiss.playNearMissChime) {
        this.audio.playNearMiss(nearMiss.combo);
        this.spawnBurst(pos, nearMiss.burstColor, 10, 6.2);
      }
      this.emitHud();
    }

    // 5. Out-of-bounds canyon fall recovery
    const terrainFloor = groundHeightAt(pos.x, pos.z);
    if (pos.y <= terrainFloor + 0.35 && pos.z < -6) {
      this.respawnAtCheckpoint();
    }
  }

  private advanceToNextLap(): void {
    this.currentLap++;
    this.checkpointIndex = 0;
    this.currentSector = `LAP ${this.currentLap} · START PLAZA`;

    this.level.checkpoints.forEach((cp, idx) => {
      cp.cleared = false;
      const isFinish = idx === this.level.checkpoints.length - 1;
      const mat = cp.ringMesh.material as THREE.MeshStandardMaterial;
      mat.color.setHex(isFinish ? 0xfbbf24 : 0x38bdf8);
      mat.emissive.setHex(isFinish ? 0xf59e0b : 0x0284c7);
    });

    this.level.crates.forEach((crate, idx) => {
      const init = this.level.initialCratePositions[idx];
      crate.position.set(init.x, init.y, init.z);
      crate.velocity.set(0, 0, 0);
      const h = crate.halfSize;
      crate.collider.minX = init.x - h;
      crate.collider.maxX = init.x + h;
      crate.collider.minY = init.y;
      crate.collider.maxY = init.y + h * 2;
      crate.collider.minZ = init.z - h;
      crate.collider.maxZ = init.z + h;
      crate.mesh.position.copy(crate.position);
    });

    const spawnPos = new THREE.Vector3(0, 0.25, 12);
    this.controller.reset(spawnPos, Math.PI);
    this.prevPlayerPos.copy(spawnPos);
    this.currPlayerPos.copy(spawnPos);
    this.prevPlayerYaw = Math.PI;
    this.currPlayerYaw = Math.PI;
    this.stepVisualOffsetY = 0;
    this.cameraRig.yaw = 0;
    this.cameraRig.boostFovTimer = 0.45;
    this.ghost.resetLap(this.controller, this.playerRig);
    this.audio.playCheckpoint();
    this.spawnBurst(spawnPos, 0xfbbf24, 24, 9);
    this.emitHud();
  }

  private stepFixed(dt: number): boolean {
    if (this.phase !== 'playing') return false;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return false;
    }

    this.elapsedTime += dt;
    this.simTime += dt;
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.cameraRig.boostFovTimer > 0) {
      this.cameraRig.boostFovTimer = Math.max(0, this.cameraRig.boostFovTimer - dt);
    }

    if (this.splitBannerTimer > 0) {
      this.splitBannerTimer = Math.max(0, this.splitBannerTimer - dt);
      if (this.splitBannerTimer === 0) {
        this.splitBanner = null;
        this.emitHud();
      }
    }

    if (this.scoring.updateTimers(dt)) {
      this.emitHud();
    }
    this.lastCollisionHitFrame = false;

    this.updateMovingWorld(dt, this.simTime, true);

    const charInput = this.input.sampleCharacterInput();
    const weatherChanged = this.weather.update(dt, this.controller.position, true);

    const events = this.controller.step(
      dt,
      charInput,
      this.cameraRig.yaw,
      this.level.staticColliders,
      this.level.ramps,
      this.level.movingPlatforms,
      this.level.crates,
      this.weather.getTractionFactor(),
    );

    if (events.steppedUp && events.steppedUpHeight > 0) {
      this.stepVisualOffsetY = Math.max(-0.85, this.stepVisualOffsetY - events.steppedUpHeight);
    }

    const horizSpeed = Math.hypot(this.controller.velocity.x, this.controller.velocity.z);

    if (events.jumped || events.doubleJumped) {
      this.squashY = 1.24;
      this.squashXZ = 0.86;
      this.audio.playJump(events.doubleJumped);
      this.spawnBurst(this.controller.position, events.doubleJumped ? 0x38bdf8 : 0xe2e8f0, 8, 4.5);

      const jumpAward = this.scoring.awardJump(events.doubleJumped, horizSpeed);
      if (jumpAward) {
        this.emitHud();
      }
    }

    if (events.landedImpactSpeed > 0) {
      const weight = Math.min(1, events.landedImpactSpeed / 22);
      this.squashY = 1 - 0.24 * weight;
      this.squashXZ = 1 + 0.18 * weight;
      this.cameraRig.addTrauma(weight * 0.28);
      this.audio.playLand(events.landedImpactSpeed);
      this.spawnBurst(this.controller.position, 0xd6d3d1, Math.round(6 + weight * 8), 4.8);
      if (events.landedImpactSpeed > 9.0 && horizSpeed > 8.0) {
        this.emitRearTireSkidAndSparks(this.controller.yaw, true, false, 0xfbbf24);
      }
      if (events.landedImpactSpeed > 5.0) {
        this.scoring.refreshComboOnLanding();
      }
    }

    if (events.dashed) {
      this.squashY = 0.88;
      this.squashXZ = 1.12;
      this.audio.playDash();
      this.spawnBurst(this.controller.position, 0x38bdf8, 14, 7.5);
    }

    if (events.driftTierUp !== 0) {
      const tier: 1 | 2 | 3 = events.driftTierUp;
      this.audio.playDriftTierUp(tier);
      const tierColor = tier === 3 ? 0xf43f5e : tier === 2 ? 0xfbbf24 : 0x38bdf8;
      this.emitRearTireSkidAndSparks(this.controller.yaw, false, true, tierColor);
      this.spawnBurst(this.controller.position, tierColor, 6, 4.2);
      this.emitHud();
    }

    if (events.miniTurboTriggered !== 0) {
      const tier: 1 | 2 | 3 = events.miniTurboTriggered;
      this.squashY = 0.84;
      this.squashXZ = 1.16;
      this.cameraRig.boostFovTimer = Math.max(this.cameraRig.boostFovTimer, 0.35 + tier * 0.16);
      this.cameraRig.addTrauma(0.14 + tier * 0.08);
      this.audio.playMiniTurbo(tier);
      const tierColor = tier === 3 ? 0xf43f5e : tier === 2 ? 0xfbbf24 : 0x38bdf8;
      this.spawnBurst(this.controller.position, tierColor, 12 + tier * 4, 8.2);
      this.scoring.awardDriftBoost(tier);
      this.emitHud();
    }

    if (events.wallImpactSpeed > 5.0) {
      this.cameraRig.addTrauma(0.18);
      this.audio.playWallBump(events.wallImpactSpeed);
      _vec3B.copy(this.controller.position);
      _vec3B.y += 0.9;
      this.spawnBurst(_vec3B, 0xf97316, 10, 6.2);
      this.spawnBurst(_vec3B, 0xfef08a, 5, 8.0);
    }

    // Continuous tire skid marks & sparks during drifting or hard cornering at speed
    const hardCornering =
      this.controller.grounded && horizSpeed > 13.5 && Math.abs(this.controller.steerDelta) > 0.48;
    if (this.controller.grounded && (this.controller.isDrifting || hardCornering)) {
      this.skidEmitTimer -= dt;
      if (this.skidEmitTimer <= 0) {
        this.skidEmitTimer = this.controller.isDrifting ? 0.028 : 0.048;
        this.emitRearTireSkidAndSparks(
          this.controller.yaw + this.controller.driftSlipAngle,
          true,
          false,
          0xffffff,
        );
      }
      if (this.controller.isDrifting) {
        this.sparkEmitTimer -= dt;
        if (this.sparkEmitTimer <= 0) {
          this.sparkEmitTimer = 0.032;
          const tier = this.controller.driftTier;
          const sparkColor =
            tier === 3 ? 0xf43f5e : tier === 2 ? 0xfbbf24 : tier === 1 ? 0x38bdf8 : 0xfef08a;
          this.emitRearTireSkidAndSparks(
            this.controller.yaw + this.controller.driftSlipAngle,
            false,
            true,
            sparkColor,
          );
        }
        this.tireScreechTimer -= dt;
        if (this.tireScreechTimer <= 0) {
          this.tireScreechTimer = 0.075;
          this.audio.playTireScreechPulse(Math.min(1, horizSpeed / 19));
        }
      }
    } else {
      this.skidEmitTimer = 0;
      this.sparkEmitTimer = 0;
      this.tireScreechTimer = 0;
    }

    // Smooth nitro speed lines intensity for dashing, mini-turbo, boost pads, and top speed
    const speedLinesTarget =
      this.controller.dashTimer > 0
        ? 1.0
        : this.controller.miniTurboTimer > 0
          ? Math.min(1, 0.55 + this.controller.miniTurboTier * 0.16)
          : this.cameraRig.boostFovTimer > 0
            ? 0.72
            : horizSpeed > 22.0
              ? Math.min(0.45, (horizSpeed - 22.0) / 10.0)
              : 0;
    this.nitroSpeedLinesIntensity = THREE.MathUtils.damp(
      this.nitroSpeedLinesIntensity,
      speedLinesTarget,
      speedLinesTarget > this.nitroSpeedLinesIntensity ? 14 : 6,
      dt,
    );

    if (
      this.weather.getRainWeight() > 0.35 &&
      this.controller.grounded &&
      horizSpeed > 9 &&
      this.rng.next() < 0.35
    ) {
      this.spawnBurst(this.controller.position, 0xcbd5e1, 1, 2.2);
    }

    this.audio.updateFootsteps(dt, horizSpeed, this.controller.grounded);
    this.audio.updateWeatherAudio(this.weather.getRainWeight(), true);

    this.updateGameplayInteractions(dt);
    this.ghost.advanceFixedStep(dt, this.controller, this.playerRig);

    return weatherChanged;
  }

  private updatePlayerVisuals(dt: number, pos: THREE.Vector3, yaw: number): void {
    this.playerRig.root.position.set(pos.x, pos.y + this.stepVisualOffsetY, pos.z);
    this.playerRig.root.rotation.y = yaw;

    const distAboveGround = Math.max(0, pos.y + this.stepVisualOffsetY - this.controller.groundY);
    const shadowScale = Math.max(0.35, 1 - distAboveGround * 0.09);
    this.playerRig.contactShadow.scale.setScalar(shadowScale);
    this.playerRig.contactShadow.position.y = -distAboveGround + 0.03;
    (this.playerRig.contactShadow.material as THREE.MeshBasicMaterial).opacity =
      0.48 * Math.max(0.18, 1 - distAboveGround * 0.14);

    this.squashY = THREE.MathUtils.damp(this.squashY, 1, 14, dt);
    this.squashXZ = THREE.MathUtils.damp(this.squashXZ, 1, 14, dt);
    this.playerRig.bodyPivot.scale.set(this.squashXZ, this.squashY, this.squashXZ);

    const horizSpeed = Math.hypot(this.controller.velocity.x, this.controller.velocity.z);
    const targetPitch = !this.controller.grounded
      ? THREE.MathUtils.clamp(-this.controller.velocity.y * 0.022, -0.28, 0.28)
      : -THREE.MathUtils.clamp(horizSpeed / 26, 0, 1) * 0.065;
    this.playerRig.bodyPivot.rotation.x = THREE.MathUtils.damp(
      this.playerRig.bodyPivot.rotation.x,
      targetPitch,
      10,
      dt,
    );

    this.playerRig.bodyPivot.rotation.y = this.controller.driftSlipAngle;

    const driftRollBoost = this.controller.isDrifting ? this.controller.driftDir * 0.08 : 0;
    const targetRoll = -this.controller.steerDelta * Math.min(1, horizSpeed / 12) * 0.14 + driftRollBoost;
    this.playerRig.bodyPivot.rotation.z = THREE.MathUtils.damp(
      this.playerRig.bodyPivot.rotation.z,
      targetRoll,
      10,
      dt,
    );

    const targetSteer = THREE.MathUtils.clamp(this.controller.steerDelta * 0.45, -0.42, 0.42);
    this.playerRig.steerFL.rotation.y = THREE.MathUtils.damp(
      this.playerRig.steerFL.rotation.y,
      targetSteer,
      14,
      dt,
    );
    this.playerRig.steerFR.rotation.y = THREE.MathUtils.damp(
      this.playerRig.steerFR.rotation.y,
      targetSteer,
      14,
      dt,
    );

    const wheelSpinDelta = (horizSpeed * dt) / 0.33;
    this.playerRig.wheelFL.rotation.x += wheelSpinDelta;
    this.playerRig.wheelFR.rotation.x += wheelSpinDelta;
    this.playerRig.wheelRL.rotation.x += wheelSpinDelta;
    this.playerRig.wheelRR.rotation.x += wheelSpinDelta;

    const boosting =
      this.controller.dashTimer > 0 ||
      this.controller.miniTurboTimer > 0 ||
      this.cameraRig.boostFovTimer > 0;
    const drivingFast = horizSpeed > 12;
    const flameTarget = boosting
      ? 1.65 + Math.sin(this.visualTime * 48) * 0.35
      : drivingFast
        ? 0.55 + Math.sin(this.visualTime * 30) * 0.12
        : 0.18;
    this.playerRig.thrusterFlameL.scale.set(1, flameTarget, 1);
    this.playerRig.thrusterFlameR.scale.set(1, flameTarget, 1);

    if (this.invulnTimer > 0) {
      const flash = Math.sin(this.visualTime * 45) > 0;
      this.playerRig.headlightMat.emissive.setHex(flash ? 0xef4444 : 0xf8fafc);
      this.playerRig.taillightMat.emissiveIntensity = flash ? 3.2 : 0.8;
    } else {
      this.playerRig.headlightMat.emissive.setHex(0xf8fafc);
      this.playerRig.taillightMat.emissiveIntensity = 1.6;
    }

    if (this.weather.getWeather() === 'sunset') {
      // Lower golden-hour sun angle for dramatic long canyon & monolith shadows
      this.sunLight.position.set(pos.x + 42, pos.y + 16, pos.z - 28);
    } else {
      this.sunLight.position.set(pos.x + 24, pos.y + 38, pos.z + 20);
    }
    this.sunLight.target.position.copy(pos);
  }

  private updateParticles(dt: number): void {
    let dirty = false;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummy.position.set(0, -999, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.particlesMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vel.y -= 18 * dt;
      p.pos.addScaledVector(p.vel, dt);
      const t = p.life / p.maxLife;
      _dummy.position.copy(p.pos);
      _dummy.scale.setScalar(p.size * t);
      _dummy.rotation.set(t * 4, t * 3, 0);
      _dummy.updateMatrix();
      this.particlesMesh.setMatrixAt(i, _dummy.matrix);
      this.particlesMesh.setColorAt(i, p.color);
    }
    if (dirty) {
      this.particlesMesh.instanceMatrix.needsUpdate = true;
      if (this.particlesMesh.instanceColor) this.particlesMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateReplayVisuals(dt: number, sample: ReplayCarSample): void {
    this.playerRig.root.position.set(sample.x, sample.y, sample.z);
    this.playerRig.root.rotation.y = sample.yaw;

    const floorY = groundHeightAt(sample.x, sample.z);
    const distAboveGround = Math.max(0, sample.y - floorY);
    const shadowScale = Math.max(0.35, 1 - distAboveGround * 0.09);
    this.playerRig.contactShadow.scale.setScalar(shadowScale);
    this.playerRig.contactShadow.position.y = -distAboveGround + 0.03;
    (this.playerRig.contactShadow.material as THREE.MeshBasicMaterial).opacity =
      0.48 * Math.max(0.18, 1 - distAboveGround * 0.14);

    this.playerRig.bodyPivot.scale.set(1, 1, 1);
    this.playerRig.bodyPivot.rotation.x = sample.pitch;
    this.playerRig.bodyPivot.rotation.z = sample.roll;
    this.playerRig.steerFL.rotation.y = sample.steer;
    this.playerRig.steerFR.rotation.y = sample.steer;
    this.playerRig.wheelFL.rotation.x = sample.wheelSpin;
    this.playerRig.wheelFR.rotation.x = sample.wheelSpin;
    this.playerRig.wheelRL.rotation.x = sample.wheelSpin;
    this.playerRig.wheelRR.rotation.x = sample.wheelSpin;

    const boosting = sample.speed > 21;
    const drivingFast = sample.speed > 12;
    const flameTarget = boosting
      ? 1.55 + Math.sin(this.visualTime * 45) * 0.3
      : drivingFast
        ? 0.55 + Math.sin(this.visualTime * 30) * 0.12
        : 0.18;
    this.playerRig.thrusterFlameL.scale.set(1, flameTarget, 1);
    this.playerRig.thrusterFlameR.scale.set(1, flameTarget, 1);
    this.playerRig.headlightMat.emissive.setHex(0xf8fafc);
    this.playerRig.taillightMat.emissiveIntensity = 1.6;

    if (this.weather.getWeather() === 'sunset') {
      this.sunLight.position.set(sample.x + 42, sample.y + 16, sample.z - 28);
    } else {
      this.sunLight.position.set(sample.x + 24, sample.y + 38, sample.z + 20);
    }
    this.sunLight.target.position.set(sample.x, sample.y, sample.z);
    void dt;
  }

  private emitHud(): void {
    const isReplay = this.phase === 'replay';
    const speed = isReplay
      ? this.replaySample.speed
      : Math.hypot(this.controller.velocity.x, this.controller.velocity.z);
    const mapX = isReplay ? this.replaySample.x : _renderPos.x;
    const mapZ = isReplay ? this.replaySample.z : _renderPos.z;
    const mapYaw = isReplay ? this.replaySample.yaw : this.currPlayerYaw;

    this.hudEmitter.publish({
      phase: this.phase,
      trackId: this.trackId,
      weatherMode: this.settings.weatherMode,
      elapsedTime: this.elapsedTime,
      bestTime: this.bestTime,
      bestLapTime: this.ghost.bestLapGhost ? this.ghost.bestLapGhost.lapTime : null,
      bestRunLapTime: this.ghost.bestRunLapTime,
      lastCompletedLapTime: this.ghost.lastCompletedLapTime,
      bestMedal: this.bestMedal,
      lastLapMedal: this.lastLapMedal,
      currentLapTime: this.ghost.lapElapsedTime,
      splitBanner: this.splitBanner,
      lastSplitDelta: this.lastSplitDelta,
      currentLapSplits: this.ghost.currentLapSplits,
      bestRunLapSplits: this.ghost.bestRunLapSplits,
      speed: Math.round(speed * 3.6),
      currentLap: this.currentLap,
      circuitsCompleted: this.circuitsCompleted,
      checkpointIndex: this.checkpointIndex,
      orbsCollected: this.orbsCollected,
      health: this.health,
      dashCooldownRatio: this.controller.dashCooldown / this.controller.dashCooldownMax,
      isDrifting: this.controller.isDrifting,
      driftChargeRatio: Math.min(
        1,
        this.controller.driftChargeTime / PHYSICS_CONSTANTS.DRIFT_TIER3_TIME,
      ),
      driftTier: this.controller.driftTier,
      miniTurboActive: this.controller.miniTurboTimer > 0,
      nitroSpeedLinesIntensity: this.nitroSpeedLinesIntensity,
      score: this.scoring.score,
      combo: this.scoring.combo,
      comboMultiplier: this.scoring.getMultiplier(),
      comboTimerRatio: this.scoring.getComboTimerRatio(),
      comboEventLabel: this.scoring.comboEventLabel,
      bestCombo: this.scoring.bestCombo,
      sectorName: this.currentSector,
      weather: this.weather.getWeather(),
      muted: this.audio.isMuted(),
      cameraMode: this.cameraRig.mode,
      ghostAvailable: this.ghost.bestLapGhost !== null,
      ghostEnabled: this.ghost.ghostEnabled,
      countdownValue:
        this.phase === 'countdown'
          ? Math.max(1, Math.min(3, Math.ceil(this.countdownTimer)))
          : null,
      goBannerActive: this.phase === 'playing' && this.goBannerTimer > 0,
      replayAvailable: this.ghost.hasReplayAvailable(),
      replayTime: this.replayTime,
      replayDuration: this.replayDuration,
      replayPaused: this.replayPaused,
      replaySpeed: this.replaySpeed,
      replayCameraPreset: this.replayCameraPreset,
      replayPhotoMode: this.replayPhotoMode,
      photoDof: this.photoDof,
      photoFov: this.photoFov,
      photoVignette: this.photoVignette,
      minimap: {
        playerX: mapX,
        playerZ: mapZ,
        playerYaw: mapYaw,
        clearedCheckpoints: this.level.checkpoints.map((cp) => cp.cleared),
        movingRects: this.level.movingPlatforms.map((mp) => ({
          minX: mp.collider.minX,
          maxX: mp.collider.maxX,
          minZ: mp.collider.minZ,
          maxZ: mp.collider.maxZ,
          kind: 'moving' as const,
        })),
      },
    });
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const renderDt = Math.min(rawDt, 0.05);
    const wallDt = Math.min(rawDt, 3.5);
    this.visualTime += renderDt;

    const padLook = this.input.pollGamepadCameraAndSystem(renderDt);
    this.cameraRig.addYawPitchDelta(padLook.yawDelta, padLook.pitchDelta);

    if (this.phase === 'countdown') {
      this.ghost.hide();
      this.audio.updateWeatherAudio(0, false);
      this.weather.update(renderDt, this.controller.position, false);
      this.updateMovingWorld(renderDt, this.visualTime, false);
      this.updateParticles(renderDt);
      this.input.discardEdgeTriggers();

      const prevStep = this.countdownLastStep;
      this.countdownTimer = Math.max(0, this.countdownTimer - wallDt);
      const nextStep = Math.max(0, Math.ceil(this.countdownTimer));

      _renderPos.copy(this.controller.position);
      this.updatePlayerVisuals(renderDt, _renderPos, this.controller.yaw);

      if (this.countdownTimer <= 0) {
        this.phase = 'playing';
        this.goBannerTimer = 0.75;
        this.accumulator = 0;
        this.audio.playCountdownBeep(true);
        this.spawnBurst(this.controller.position, 0x38bdf8, 12, 6.5);
        this.emitHud();
      } else if (nextStep !== prevStep) {
        this.countdownLastStep = nextStep;
        this.audio.playCountdownBeep(false);
        this.emitHud();
      }
    } else if (this.phase === 'playing') {
      if (this.goBannerTimer > 0) {
        this.goBannerTimer = Math.max(0, this.goBannerTimer - wallDt);
        if (this.goBannerTimer === 0) {
          this.emitHud();
        }
      }

      this.accumulator = Math.min(
        this.accumulator + rawDt,
        PHYSICS_CONSTANTS.FIXED_DT * PHYSICS_CONSTANTS.MAX_STEPS_PER_FRAME,
      );

      let weatherChanged = false;
      let stepsRun = 0;
      while (
        this.accumulator >= PHYSICS_CONSTANTS.FIXED_DT &&
        stepsRun < PHYSICS_CONSTANTS.MAX_STEPS_PER_FRAME &&
        this.phase === 'playing'
      ) {
        this.prevPlayerPos.copy(this.currPlayerPos);
        this.prevPlayerYaw = this.currPlayerYaw;

        if (this.stepFixed(PHYSICS_CONSTANTS.FIXED_DT)) {
          weatherChanged = true;
        }

        this.currPlayerPos.copy(this.controller.position);
        this.currPlayerYaw = this.controller.yaw;
        this.accumulator -= PHYSICS_CONSTANTS.FIXED_DT;
        stepsRun++;
      }

      const alpha =
        this.phase === 'playing'
          ? THREE.MathUtils.clamp(this.accumulator / PHYSICS_CONSTANTS.FIXED_DT, 0, 1)
          : 1;

      _renderPos.lerpVectors(this.prevPlayerPos, this.currPlayerPos, alpha);
      let yawDiff = this.currPlayerYaw - this.prevPlayerYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      const renderYaw = this.prevPlayerYaw + yawDiff * alpha;

      // Smoothly decay step-up vertical offset instead of snapping position.y
      if (Math.abs(this.stepVisualOffsetY) > 0.001) {
        this.stepVisualOffsetY = THREE.MathUtils.damp(this.stepVisualOffsetY, 0, 18, renderDt);
        if (Math.abs(this.stepVisualOffsetY) < 0.002) {
          this.stepVisualOffsetY = 0;
        }
      }

      this.updatePlayerVisuals(renderDt, _renderPos, renderYaw);
      this.ghost.updatePlayback(this.phase);
      this.updateParticles(renderDt);

      if (weatherChanged || this.hudEmitter.tickThrottle(renderDt)) {
        this.emitHud();
      }
    } else if (this.phase === 'replay') {
      this.ghost.hide();
      const frozen = this.replayPaused || this.replayPhotoMode;
      let reachedEnd = false;
      if (!frozen) {
        this.replayTime += renderDt * this.replaySpeed;
        if (this.replayTime >= this.replayDuration) {
          this.replayTime = this.replayDuration;
          this.replayPaused = true;
          reachedEnd = true;
        }
      }

      this.replayCursor = GhostManager.sampleFrameAt(
        this.replayFrames,
        this.replayTime,
        this.replaySample,
        this.replayCursor,
      );
      _renderPos.set(this.replaySample.x, this.replaySample.y, this.replaySample.z);

      const replayVisualDt = frozen ? 0 : renderDt * this.replaySpeed;
      this.weather.update(replayVisualDt, _renderPos, false);
      this.audio.updateWeatherAudio(this.weather.getRainWeight(), !frozen);
      this.updateMovingWorld(replayVisualDt, this.replayTime, false);
      this.updateParticles(replayVisualDt);
      this.updateReplayVisuals(replayVisualDt, this.replaySample);

      if (reachedEnd || this.hudEmitter.tickThrottle(renderDt)) {
        this.emitHud();
      }
    } else if (this.phase === 'title') {
      this.ghost.hide();
      this.audio.updateWeatherAudio(0, false);
      this.weather.update(renderDt, this.controller.position, false);
      this.updateMovingWorld(renderDt, this.visualTime, false);
      _renderPos.copy(this.controller.position);
      this.updatePlayerVisuals(renderDt, _renderPos, this.controller.yaw);
    } else {
      this.audio.updateWeatherAudio(0, false);
      _renderPos.copy(this.currPlayerPos);
    }

    const qHeld = this.input.isKeyHeld('KeyQ');
    const eHeld = this.input.isKeyHeld('KeyE');
    if (this.phase === 'replay') {
      if (this.replayPhotoMode && (qHeld || eHeld) && this.replayCameraPreset !== 'chase') {
        this.cameraRig.syncOrbitFromCurrentPose(
          this.replaySample.x,
          this.replaySample.y,
          this.replaySample.z,
        );
        this.replayCameraPreset = 'chase';
      }
      this.cameraRig.updateReplay(
        renderDt,
        this.replayTime,
        this.replayDuration,
        this.replaySample,
        this.replayFrames,
        this.replayCameraPreset,
        this.input.isDraggingCamera(),
        qHeld,
        eHeld,
        this.replayPhotoMode,
        this.replayPhotoMode ? this.photoFov : null,
      );
    } else {
      this.cameraRig.update(
        renderDt,
        this.phase,
        _renderPos,
        this.controller.velocity,
        this.controller.dashTimer > 0,
        this.input.isDraggingCamera(),
        qHeld,
        eHeld,
        this.stepVisualOffsetY,
      );
    }

    this.renderFrame();
    this.scheduleNextFrame();
  };

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext();
    if (!gl || typeof (gl as WebGL2RenderingContext).fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const gl2 = gl as WebGL2RenderingContext;
    const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    gl2.flush();
    const poll = () => {
      if (this.disposed) {
        gl2.deleteSync(sync);
        return;
      }
      const state = gl2.getSyncParameter(sync, gl2.SYNC_STATUS);
      if (state === gl2.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl2.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    if (import.meta.env.DEV && window.__game) {
      delete window.__game;
    }

    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    this.input.dispose();
    this.weather.dispose();
    this.audio.dispose();
    this.level.dispose();
    this.ghostRig.dispose();
    this.textures.dispose();
    this.envTex.dispose();
    this.particlesMesh.geometry.dispose();
    (this.particlesMesh.material as THREE.Material).dispose();
    this.skidMesh.geometry.dispose();
    (this.skidMesh.material as THREE.Material).dispose();
    this.dofPost.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement) {
      this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
    }
  }
}
