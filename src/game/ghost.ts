import * as THREE from 'three';
import { GhostRig, PlayerRig } from './models';
import { CharacterController } from './physics';
import { BestLapGhostData, GamePhase, GhostFrame } from './types';

const GHOST_STORAGE_KEY = 'apex_strider_best_lap_ghost';
const SAMPLE_INTERVAL = 0.05;

/**
 * Records fixed-simulation-time Ghost Replay frames and interpolates playback on best laps.
 */
export class GhostManager {
  public lapElapsedTime = 0;
  public bestRunLapTime: number | null = null;
  public lastCompletedLapTime: number | null = null;
  public bestRunLapFrames: GhostFrame[] = [];
  public bestLapGhost: BestLapGhostData | null = null;
  public ghostEnabled = true;

  private currentLapFrames: GhostFrame[] = [];
  private recordAccumulator = 0;
  private playbackCursor = 0;
  private readonly ghostRig: GhostRig;

  constructor(ghostRig: GhostRig) {
    this.ghostRig = ghostRig;
    this.bestLapGhost = this.loadBestLapGhost();
  }

  public resetRun(): void {
    this.bestRunLapTime = null;
    this.lastCompletedLapTime = null;
    this.bestRunLapFrames = [];
  }

  public resetLap(controller: CharacterController, playerRig: PlayerRig): void {
    this.lapElapsedTime = 0;
    this.currentLapFrames = [];
    this.recordAccumulator = 0;
    this.playbackCursor = 0;
    this.recordSample(controller, playerRig, true);
  }

  public toggle(): boolean {
    this.ghostEnabled = !this.ghostEnabled;
    if (!this.ghostEnabled) {
      this.ghostRig.root.visible = false;
    }
    return this.ghostEnabled;
  }

  public hide(): void {
    this.ghostRig.root.visible = false;
  }

  public advanceFixedStep(dt: number, controller: CharacterController, playerRig: PlayerRig): void {
    this.lapElapsedTime += dt;
    this.recordAccumulator += dt;
    // Fixed 20 Hz (every 0.05 s of simulation time)
    if (this.recordAccumulator >= SAMPLE_INTERVAL - 1e-6) {
      this.recordAccumulator -= SAMPLE_INTERVAL;
      this.recordSample(controller, playerRig, true);
    }
  }

  private recordSample(
    controller: CharacterController,
    playerRig: PlayerRig,
    force: boolean,
  ): void {
    if (!force && this.recordAccumulator < SAMPLE_INTERVAL) return;
    if (this.currentLapFrames.length >= 12000) return;
    this.currentLapFrames.push({
      t: this.lapElapsedTime,
      x: controller.position.x,
      y: controller.position.y,
      z: controller.position.z,
      yaw: controller.yaw,
      pitch: playerRig.bodyPivot.rotation.x,
      roll: playerRig.bodyPivot.rotation.z,
      steer: playerRig.steerFL.rotation.y,
      wheelSpin: playerRig.wheelFL.rotation.x,
    });
  }

  public finalizeLap(controller: CharacterController, playerRig: PlayerRig): void {
    const lastRecorded = this.currentLapFrames[this.currentLapFrames.length - 1];
    if (!lastRecorded || Math.abs(this.lapElapsedTime - lastRecorded.t) > 1e-4) {
      this.recordSample(controller, playerRig, true);
    }
    this.lastCompletedLapTime = this.lapElapsedTime;
    if (this.bestRunLapTime === null || this.lapElapsedTime < this.bestRunLapTime) {
      this.bestRunLapTime = this.lapElapsedTime;
      this.bestRunLapFrames = this.currentLapFrames.slice();
    }
    if (
      this.currentLapFrames.length >= 2 &&
      (this.bestLapGhost === null || this.lapElapsedTime < this.bestLapGhost.lapTime)
    ) {
      this.bestLapGhost = {
        lapTime: this.lapElapsedTime,
        frames: this.currentLapFrames.slice(),
      };
      this.saveBestLapGhost(this.bestLapGhost);
    }
  }

  public updatePlayback(phase: GamePhase): void {
    if (
      phase !== 'playing' ||
      !this.ghostEnabled ||
      !this.bestLapGhost ||
      this.bestLapGhost.frames.length < 2
    ) {
      this.ghostRig.root.visible = false;
      return;
    }

    const frames = this.bestLapGhost.frames;
    const t = this.lapElapsedTime;
    const lastFrame = frames[frames.length - 1];

    if (t > lastFrame.t + 0.35) {
      this.ghostRig.root.visible = false;
      return;
    }

    if (this.playbackCursor >= frames.length - 1 || t < frames[this.playbackCursor].t) {
      this.playbackCursor = 0;
    }
    while (this.playbackCursor < frames.length - 2 && frames[this.playbackCursor + 1].t <= t) {
      this.playbackCursor++;
    }

    const f0 = frames[this.playbackCursor];
    const f1 = frames[Math.min(this.playbackCursor + 1, frames.length - 1)];
    const span = Math.max(1e-5, f1.t - f0.t);
    const alpha = THREE.MathUtils.clamp((t - f0.t) / span, 0, 1);

    const gx = THREE.MathUtils.lerp(f0.x, f1.x, alpha);
    const gy = THREE.MathUtils.lerp(f0.y, f1.y, alpha);
    const gz = THREE.MathUtils.lerp(f0.z, f1.z, alpha);

    let yawDiff = f1.yaw - f0.yaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    const gyaw = f0.yaw + yawDiff * alpha;

    const gpitch = THREE.MathUtils.lerp(f0.pitch, f1.pitch, alpha);
    const groll = THREE.MathUtils.lerp(f0.roll, f1.roll, alpha);
    const gsteer = THREE.MathUtils.lerp(f0.steer, f1.steer, alpha);
    const gspin = THREE.MathUtils.lerp(f0.wheelSpin, f1.wheelSpin, alpha);

    this.ghostRig.root.visible = true;
    this.ghostRig.root.position.set(gx, gy, gz);
    this.ghostRig.root.rotation.y = gyaw;
    this.ghostRig.bodyPivot.rotation.x = gpitch;
    this.ghostRig.bodyPivot.rotation.z = groll;
    this.ghostRig.steerFL.rotation.y = gsteer;
    this.ghostRig.steerFR.rotation.y = gsteer;
    this.ghostRig.wheelFL.rotation.x = gspin;
    this.ghostRig.wheelFR.rotation.x = gspin;
    this.ghostRig.wheelRL.rotation.x = gspin;
    this.ghostRig.wheelRR.rotation.x = gspin;
  }

  public getSubmittableGhostFrames(): GhostFrame[] {
    if (this.bestRunLapFrames.length >= 2) return this.bestRunLapFrames;
    if (this.bestLapGhost && this.bestLapGhost.frames.length >= 2) {
      return this.bestLapGhost.frames;
    }
    return [];
  }

  private loadBestLapGhost(): BestLapGhostData | null {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(GHOST_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { lapTime?: unknown; frames?: unknown };
      if (
        typeof parsed.lapTime !== 'number' ||
        !Number.isFinite(parsed.lapTime) ||
        parsed.lapTime <= 0 ||
        !Array.isArray(parsed.frames) ||
        parsed.frames.length < 2
      ) {
        return null;
      }
      const frames: GhostFrame[] = [];
      for (let i = 0; i < parsed.frames.length; i++) {
        const tuple = parsed.frames[i];
        if (!Array.isArray(tuple) || tuple.length < 9) continue;
        frames.push({
          t: Number(tuple[0]) || 0,
          x: Number(tuple[1]) || 0,
          y: Number(tuple[2]) || 0,
          z: Number(tuple[3]) || 0,
          yaw: Number(tuple[4]) || 0,
          pitch: Number(tuple[5]) || 0,
          roll: Number(tuple[6]) || 0,
          steer: Number(tuple[7]) || 0,
          wheelSpin: Number(tuple[8]) || 0,
        });
      }
      return frames.length >= 2 ? { lapTime: parsed.lapTime, frames } : null;
    } catch {
      return null;
    }
  }

  private saveBestLapGhost(data: BestLapGhostData): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const round3 = (n: number) => Math.round(n * 1000) / 1000;
      const compact = {
        lapTime: round3(data.lapTime),
        frames: data.frames.map((f) => [
          round3(f.t),
          round3(f.x),
          round3(f.y),
          round3(f.z),
          round3(f.yaw),
          round3(f.pitch),
          round3(f.roll),
          round3(f.steer),
          round3(f.wheelSpin),
        ]),
      };
      localStorage.setItem(GHOST_STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage quota or serialization errors
    }
  }
}
