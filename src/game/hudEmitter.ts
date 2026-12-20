import { HudSnapshot, HudStaticData } from './types';

export type HudListener = () => void;

const HUD_THROTTLE_INTERVAL = 1 / 15; // ~15 Hz React HUD update budget

export const INITIAL_HUD_STATIC: HudStaticData = {
  trackId: 'canyon',
  trackName: 'Canyon Skyway',
  medalTargets: { gold: 19.5, silver: 25.0, bronze: 34.0 },
  totalLaps: 3,
  totalCheckpoints: 7,
  totalOrbs: 18,
  maxHealth: 3,
  trackRects: [],
  checkpoints: [],
};

export const INITIAL_HUD_SNAPSHOT: HudSnapshot = {
  phase: 'title',
  trackId: 'canyon',
  weatherMode: 'auto',
  elapsedTime: 0,
  bestTime: null,
  bestLapTime: null,
  bestRunLapTime: null,
  lastCompletedLapTime: null,
  bestMedal: 'none',
  lastLapMedal: 'none',
  currentLapTime: 0,
  splitBanner: null,
  lastSplitDelta: null,
  currentLapSplits: [],
  bestRunLapSplits: [],
  speed: 0,
  currentLap: 1,
  circuitsCompleted: 0,
  checkpointIndex: 0,
  orbsCollected: 0,
  health: 3,
  dashCooldownRatio: 0,
  isDrifting: false,
  driftChargeRatio: 0,
  driftTier: 0,
  miniTurboActive: false,
  nitroSpeedLinesIntensity: 0,
  score: 0,
  combo: 0,
  comboMultiplier: 1,
  comboTimerRatio: 0,
  comboEventLabel: '',
  bestCombo: 0,
  sectorName: 'SECTOR 1 · START PLAZA',
  weather: 'clear',
  muted: false,
  cameraMode: 'dynamic',
  ghostAvailable: false,
  ghostEnabled: true,
  countdownValue: null,
  goBannerActive: false,
  replayAvailable: false,
  replayTime: 0,
  replayDuration: 0,
  replayPaused: false,
  replaySpeed: 1,
  replayCameraPreset: 'auto',
  replayPhotoMode: false,
  photoDof: 0,
  photoFov: 62,
  photoVignette: false,
  minimap: {
    playerX: 0,
    playerZ: 12,
    playerYaw: Math.PI,
    clearedCheckpoints: [false, false, false, false, false, false, false],
    movingRects: [],
  },
};

/**
 * Separates one-time static level telemetry from throttled (~15 Hz) dynamic HUD state
 * and supports useSyncExternalStore subscriptions without rebuilding static arrays.
 */
export class HudEmitter {
  private staticData: HudStaticData = INITIAL_HUD_STATIC;
  private snapshot: HudSnapshot = INITIAL_HUD_SNAPSHOT;
  private readonly listeners = new Set<HudListener>();
  private emitTimer = 0;

  public setStaticData(data: HudStaticData): void {
    this.staticData = data;
    this.notify();
  }

  public getStaticData = (): HudStaticData => {
    return this.staticData;
  };

  public getSnapshot = (): HudSnapshot => {
    return this.snapshot;
  };

  public subscribe = (listener: HudListener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public resetThrottle(): void {
    this.emitTimer = 0;
  }

  public tickThrottle(dt: number): boolean {
    this.emitTimer += dt;
    if (this.emitTimer >= HUD_THROTTLE_INTERVAL) {
      this.emitTimer = 0;
      return true;
    }
    return false;
  }

  public publish(snapshot: HudSnapshot): void {
    this.snapshot = snapshot;
    this.emitTimer = 0;
    this.notify();
  }

  private notify(): void {
    this.listeners.forEach((listener) => listener());
  }
}
