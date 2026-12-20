import * as THREE from 'three';
import { GhostRig, PlayerRig } from './models';
import { CharacterController } from './physics';
import { getGhostStorageKey, getTrackDefinition } from './tracks';
import {
  BestLapGhostData,
  GamePhase,
  GhostFrame,
  SectorSplitRecord,
  TrackId,
} from './types';

const SAMPLE_INTERVAL = 0.05;
const MAX_LAP_FRAMES = 12000;
const MAX_RUN_FRAMES = 24000;

export interface ReplayCarSample {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  steer: number;
  wheelSpin: number;
  vx: number;
  vy: number;
  vz: number;
  speed: number;
}

export function createReplayCarSample(): ReplayCarSample {
  return {
    x: 0,
    y: 0.25,
    z: 12,
    yaw: Math.PI,
    pitch: 0,
    roll: 0,
    steer: 0,
    wheelSpin: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    speed: 0,
  };
}

function captureFrame(
  time: number,
  controller: CharacterController,
  playerRig: PlayerRig,
): GhostFrame {
  return {
    t: time,
    x: controller.position.x,
    y: controller.position.y,
    z: controller.position.z,
    yaw: controller.yaw,
    pitch: playerRig.bodyPivot.rotation.x,
    roll: playerRig.bodyPivot.rotation.z,
    steer: playerRig.steerFL.rotation.y,
    wheelSpin: playerRig.wheelFL.rotation.x,
  };
}

/**
 * Records fixed-simulation-time Ghost Replay frames and interpolates playback on best laps
 * as well as full post-race cinematic replays.
 */
export class GhostManager {
  public lapElapsedTime = 0;
  public bestRunLapTime: number | null = null;
  public lastCompletedLapTime: number | null = null;
  public bestRunLapFrames: GhostFrame[] = [];
  public bestLapGhost: BestLapGhostData | null = null;
  public ghostEnabled = true;
  public currentLapSplits: SectorSplitRecord[] = [];
  public bestRunLapSplits: SectorSplitRecord[] = [];

  private trackId: TrackId = 'canyon';
  private currentLapSplitTimes: number[] = [];
  private currentLapFrames: GhostFrame[] = [];
  private fullRunFrames: GhostFrame[] = [];
  private recordAccumulator = 0;
  private runRecordAccumulator = 0;
  private runElapsedTime = 0;
  private playbackCursor = 0;
  private readonly ghostRig: GhostRig;

  constructor(ghostRig: GhostRig, trackId: TrackId = 'canyon') {
    this.ghostRig = ghostRig;
    this.trackId = trackId;
    this.bestLapGhost = this.loadBestLapGhost(trackId);
  }

  public setTrack(trackId: TrackId): void {
    this.trackId = trackId;
    this.bestLapGhost = this.loadBestLapGhost(trackId);
    this.resetRun();
  }

  public resetRun(): void {
    this.bestRunLapTime = null;
    this.lastCompletedLapTime = null;
    this.bestRunLapFrames = [];
    this.bestRunLapSplits = [];
    this.currentLapSplits = [];
    this.currentLapSplitTimes = [];
    this.fullRunFrames = [];
    this.runRecordAccumulator = 0;
    this.runElapsedTime = 0;
    this.hide();
  }

  public resetLap(controller: CharacterController, playerRig: PlayerRig): void {
    this.lapElapsedTime = 0;
    this.currentLapFrames = [];
    this.currentLapSplits = [];
    this.currentLapSplitTimes = [];
    this.recordAccumulator = 0;
    this.playbackCursor = 0;
    this.recordSample(controller, playerRig, true);
    if (this.fullRunFrames.length === 0) {
      this.fullRunFrames.push(captureFrame(0, controller, playerRig));
    } else {
      // Record immediate post-lap-reset spawn frame so full-run replay snaps cleanly to start plaza
      this.fullRunFrames.push(captureFrame(this.runElapsedTime, controller, playerRig));
    }
  }

  public recordGateSplit(gateIndex: number, sectorName: string): SectorSplitRecord {
    const time = this.lapElapsedTime;
    const referenceSplits = this.getReferenceSplitTimes();
    const refTime =
      referenceSplits && Number.isFinite(referenceSplits[gateIndex])
        ? referenceSplits[gateIndex]
        : null;
    const delta = refTime !== null ? time - refTime : null;

    this.currentLapSplitTimes[gateIndex] = time;
    const record: SectorSplitRecord = {
      gateIndex,
      sectorName,
      time,
      delta,
    };
    this.currentLapSplits = [...this.currentLapSplits.filter((s) => s.gateIndex !== gateIndex), record].sort(
      (a, b) => a.gateIndex - b.gateIndex,
    );
    return record;
  }

  public getReferenceSplitTimes(): number[] | null {
    if (!this.bestLapGhost) return null;
    if (
      Array.isArray(this.bestLapGhost.splitTimes) &&
      this.bestLapGhost.splitTimes.length > 0
    ) {
      return this.bestLapGhost.splitTimes;
    }
    return this.deriveSplitsFromFrames(this.bestLapGhost.frames);
  }

  private deriveSplitsFromFrames(frames: readonly GhostFrame[]): number[] | null {
    if (frames.length < 2) return null;
    const gates = getTrackDefinition(this.trackId).gates;
    const derived: number[] = [];
    let nextGate = 0;
    for (let i = 0; i < frames.length && nextGate < gates.length; i++) {
      const f = frames[i];
      const g = gates[nextGate];
      const dist = Math.hypot(f.x - g.x, f.z - g.z);
      if (dist <= g.radius + 1.2 && Math.abs(f.y - g.y) <= 5.0) {
        derived[nextGate] = f.t;
        nextGate++;
      }
    }
    return derived.length > 0 ? derived : null;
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
    this.runElapsedTime += dt;
    this.recordAccumulator += dt;
    this.runRecordAccumulator += dt;

    // Fixed 20 Hz (every 0.05 s of simulation time)
    if (this.recordAccumulator >= SAMPLE_INTERVAL - 1e-6) {
      this.recordAccumulator -= SAMPLE_INTERVAL;
      this.recordSample(controller, playerRig, true);
    }

    if (this.runRecordAccumulator >= SAMPLE_INTERVAL - 1e-6) {
      this.runRecordAccumulator -= SAMPLE_INTERVAL;
      if (this.fullRunFrames.length < MAX_RUN_FRAMES) {
        this.fullRunFrames.push(captureFrame(this.runElapsedTime, controller, playerRig));
      }
    }
  }

  private recordSample(
    controller: CharacterController,
    playerRig: PlayerRig,
    force: boolean,
  ): void {
    if (!force && this.recordAccumulator < SAMPLE_INTERVAL) return;
    if (this.currentLapFrames.length >= MAX_LAP_FRAMES) return;
    this.currentLapFrames.push(captureFrame(this.lapElapsedTime, controller, playerRig));
  }

  public finalizeRunSample(
    runElapsedTime: number,
    controller: CharacterController,
    playerRig: PlayerRig,
  ): void {
    const last = this.fullRunFrames[this.fullRunFrames.length - 1];
    if (
      this.fullRunFrames.length < MAX_RUN_FRAMES &&
      (!last || Math.abs(runElapsedTime - last.t) > 1e-4)
    ) {
      this.fullRunFrames.push(captureFrame(runElapsedTime, controller, playerRig));
    }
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
      this.bestRunLapSplits = this.currentLapSplits.slice();
    }
    if (
      this.currentLapFrames.length >= 2 &&
      (this.bestLapGhost === null || this.lapElapsedTime < this.bestLapGhost.lapTime)
    ) {
      this.bestLapGhost = {
        lapTime: this.lapElapsedTime,
        frames: this.currentLapFrames.slice(),
        splitTimes: this.currentLapSplitTimes.slice(),
      };
      this.saveBestLapGhost(this.bestLapGhost, this.trackId);
    }
  }

  public getReplayFrames(): GhostFrame[] {
    if (this.fullRunFrames.length >= 2) return this.fullRunFrames;
    if (this.bestRunLapFrames.length >= 2) return this.bestRunLapFrames;
    if (this.bestLapGhost && this.bestLapGhost.frames.length >= 2) {
      return this.bestLapGhost.frames;
    }
    return [];
  }

  public hasReplayAvailable(): boolean {
    return this.getReplayFrames().length >= 2;
  }

  /**
   * Samples an interpolated vehicle pose & finite-difference velocity at replay time `t`.
   * Snaps across lap resets / checkpoint respawns when frame displacement exceeds 10 m.
   */
  public static sampleFrameAt(
    frames: readonly GhostFrame[],
    t: number,
    out: ReplayCarSample,
    cursorHint = 0,
  ): number {
    if (frames.length === 0) return 0;
    if (frames.length === 1) {
      const f = frames[0];
      out.x = f.x;
      out.y = f.y;
      out.z = f.z;
      out.yaw = f.yaw;
      out.pitch = f.pitch;
      out.roll = f.roll;
      out.steer = f.steer;
      out.wheelSpin = f.wheelSpin;
      out.vx = 0;
      out.vy = 0;
      out.vz = 0;
      out.speed = 0;
      return 0;
    }

    let cursor = Math.max(0, Math.min(cursorHint, frames.length - 2));
    if (t < frames[cursor].t) {
      cursor = 0;
    }
    while (cursor < frames.length - 2 && frames[cursor + 1].t <= t) {
      cursor++;
    }

    const f0 = frames[cursor];
    const f1 = frames[Math.min(cursor + 1, frames.length - 1)];
    const span = Math.max(1e-5, f1.t - f0.t);
    const alpha = THREE.MathUtils.clamp((t - f0.t) / span, 0, 1);

    const dx = f1.x - f0.x;
    const dy = f1.y - f0.y;
    const dz = f1.z - f0.z;
    const horizDist = Math.hypot(dx, dz);

    // Avoid smearing across the map on lap teleports or checkpoint respawns
    if (horizDist > 10) {
      const src = alpha < 0.5 ? f0 : f1;
      out.x = src.x;
      out.y = src.y;
      out.z = src.z;
      out.yaw = src.yaw;
      out.pitch = src.pitch;
      out.roll = src.roll;
      out.steer = src.steer;
      out.wheelSpin = src.wheelSpin;
      out.vx = 0;
      out.vy = 0;
      out.vz = 0;
      out.speed = 0;
      return cursor;
    }

    out.x = THREE.MathUtils.lerp(f0.x, f1.x, alpha);
    out.y = THREE.MathUtils.lerp(f0.y, f1.y, alpha);
    out.z = THREE.MathUtils.lerp(f0.z, f1.z, alpha);

    let yawDiff = f1.yaw - f0.yaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    out.yaw = f0.yaw + yawDiff * alpha;

    out.pitch = THREE.MathUtils.lerp(f0.pitch, f1.pitch, alpha);
    out.roll = THREE.MathUtils.lerp(f0.roll, f1.roll, alpha);
    out.steer = THREE.MathUtils.lerp(f0.steer, f1.steer, alpha);
    out.wheelSpin = THREE.MathUtils.lerp(f0.wheelSpin, f1.wheelSpin, alpha);

    out.vx = dx / span;
    out.vy = dy / span;
    out.vz = dz / span;
    out.speed = Math.hypot(out.vx, out.vz);
    return cursor;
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

  private loadBestLapGhost(trackId: TrackId): BestLapGhostData | null {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(getGhostStorageKey(trackId));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as {
        lapTime?: unknown;
        frames?: unknown;
        splitTimes?: unknown;
      };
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
      const splitTimes = Array.isArray(parsed.splitTimes)
        ? parsed.splitTimes
            .map((v) => Number(v))
            .filter((v) => Number.isFinite(v) && v >= 0)
        : undefined;
      return frames.length >= 2 ? { lapTime: parsed.lapTime, frames, splitTimes } : null;
    } catch {
      return null;
    }
  }

  private saveBestLapGhost(data: BestLapGhostData, trackId: TrackId): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const round3 = (n: number) => Math.round(n * 1000) / 1000;
      const compact = {
        lapTime: round3(data.lapTime),
        splitTimes: Array.isArray(data.splitTimes)
          ? data.splitTimes.map((v) => (Number.isFinite(v) ? round3(v) : 0))
          : undefined,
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
      localStorage.setItem(getGhostStorageKey(trackId), JSON.stringify(compact));
    } catch {
      // Ignore storage quota or serialization errors
    }
  }
}
