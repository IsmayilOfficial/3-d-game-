import * as THREE from 'three';

export type GamePhase =
  | 'title'
  | 'countdown'
  | 'playing'
  | 'paused'
  | 'victory'
  | 'gameover'
  | 'replay';

export type ReplayCameraPreset = 'auto' | 'chase' | 'trackside' | 'helicopter' | 'hood';

export type TrackId = 'canyon' | 'obsidian_ridge';

export type WeatherType = 'clear' | 'rain' | 'fog' | 'sunset';

export type WeatherMode = 'auto' | WeatherType;

export type MedalTier = 'none' | 'bronze' | 'silver' | 'gold';

export interface SectorSplitRecord {
  gateIndex: number;
  sectorName: string;
  time: number;
  delta: number | null; // negative = faster than PB ghost, positive = slower
}

export interface LeaderboardEntry {
  id: string;
  playerName: string;
  lapTime: number;
  weather: WeatherType;
  bestCombo: number;
  score: number;
  recordedAt: string;
  trackId?: TrackId;
}

export interface GhostFrame {
  t: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  steer: number;
  wheelSpin: number;
}

export interface SubmitLapPayload {
  playerName: string;
  lapTime: number;
  weather: WeatherType;
  bestCombo: number;
  score: number;
  trackId?: TrackId;
  ghostFrames?: GhostFrame[];
}

export interface MinimapTrackRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  kind: 'deck' | 'ramp' | 'moving';
}

export interface MinimapStaticCheckpoint {
  index: number;
  x: number;
  z: number;
  isFinish: boolean;
}

export interface HudStaticData {
  trackId: TrackId;
  trackName: string;
  medalTargets: { gold: number; silver: number; bronze: number };
  totalLaps: number;
  totalCheckpoints: number;
  totalOrbs: number;
  maxHealth: number;
  trackRects: MinimapTrackRect[];
  checkpoints: MinimapStaticCheckpoint[];
}

export interface MinimapDynamicState {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  clearedCheckpoints: boolean[];
  movingRects: MinimapTrackRect[];
}

export interface BestLapGhostData {
  lapTime: number;
  frames: GhostFrame[];
  splitTimes?: number[];
}

export interface HudSnapshot {
  phase: GamePhase;
  trackId: TrackId;
  weatherMode: WeatherMode;
  elapsedTime: number;
  bestTime: number | null;
  bestLapTime: number | null;
  bestRunLapTime: number | null;
  lastCompletedLapTime: number | null;
  bestMedal: MedalTier;
  lastLapMedal: MedalTier;
  currentLapTime: number;
  splitBanner: {
    gateIndex: number;
    time: number;
    delta: number | null;
  } | null;
  lastSplitDelta: number | null;
  currentLapSplits: SectorSplitRecord[];
  bestRunLapSplits: SectorSplitRecord[];
  speed: number;
  currentLap: number;
  circuitsCompleted: number;
  checkpointIndex: number;
  orbsCollected: number;
  health: number;
  dashCooldownRatio: number; // 0 = ready, 1 = cooling down
  isDrifting: boolean;
  driftChargeRatio: number; // 0..1 progress to max tier
  driftTier: 0 | 1 | 2 | 3;
  miniTurboActive: boolean;
  nitroSpeedLinesIntensity: number; // 0..1 edge speed-lines intensity
  score: number;
  combo: number;
  comboMultiplier: number;
  comboTimerRatio: number;
  comboEventLabel: string;
  bestCombo: number;
  sectorName: string;
  weather: WeatherType;
  muted: boolean;
  cameraMode: 'chase' | 'dynamic';
  ghostAvailable: boolean;
  ghostEnabled: boolean;
  countdownValue: number | null;
  goBannerActive: boolean;
  replayAvailable: boolean;
  replayTime: number;
  replayDuration: number;
  replayPaused: boolean;
  replaySpeed: number;
  replayCameraPreset: ReplayCameraPreset;
  replayPhotoMode: boolean;
  photoDof: number;
  photoFov: number;
  photoVignette: boolean;
  minimap: MinimapDynamicState;
}

export interface AabbCollider {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  tag?: 'ground' | 'wall' | 'barrier' | 'pillar' | 'platform' | 'crate';
  bouncy?: number;
}

export interface RampCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  baseY: number;
  topY: number;
  /** Direction of ascent: '+z' | '-z' | '+x' | '-x' */
  direction: '+z' | '-z' | '+x' | '-x';
}

export interface MovingPlatformState {
  id: string;
  mesh: THREE.Group;
  collider: AabbCollider;
  origin: THREE.Vector3;
  axis: 'x' | 'y' | 'z';
  amplitude: number;
  speed: number;
  phaseOffset: number;
  deltaPos: THREE.Vector3;
}

export interface BoostPadZone {
  id: string;
  position: THREE.Vector3;
  halfExtents: THREE.Vector3;
  direction: THREE.Vector3;
  boostSpeed: number;
  mesh: THREE.Group;
  cooldown: number;
}

export interface CheckpointData {
  index: number;
  position: THREE.Vector3;
  rotationY: number;
  radius: number;
  sectorName: string;
  mesh: THREE.Group;
  ringMesh: THREE.Mesh;
  cleared: boolean;
}

export interface CollectibleOrb {
  id: string;
  position: THREE.Vector3;
  mesh: THREE.Group;
  collected: boolean;
  phase: number;
}

export interface HazardEntity {
  id: string;
  type: 'drone' | 'sweeper';
  mesh: THREE.Group;
  position: THREE.Vector3;
  origin: THREE.Vector3;
  patrolAxis: 'x' | 'z';
  patrolRange: number;
  speed: number;
  phase: number;
  radius: number;
  /** Windup state for telegraphing surge */
  telegraphTimer: number;
  windupRing?: THREE.Mesh;
  hitCooldown: number;
}

export interface PushCrate {
  id: string;
  mesh: THREE.Group;
  collider: AabbCollider;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  halfSize: number;
}
