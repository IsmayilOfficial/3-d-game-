import * as THREE from 'three';
import { GhostManager, ReplayCarSample } from './ghost';
import { groundHeightAt } from './physics';
import { SeededRng } from './rng';
import { GamePhase, GhostFrame, ReplayCameraPreset } from './types';

const _camTarget = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _tracksideAnchor = new THREE.Vector3();
const _probeSample: ReplayCarSample = {
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  pitch: 0,
  roll: 0,
  steer: 0,
  wheelSpin: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  speed: 0,
};

/**
 * Manages third-person spring-damped chase camera, title canyon orbit,
 * cinematic multi-angle replay director, pointer/gamepad look, and reduce-motion controls.
 */
export class CameraRigController {
  public mode: 'chase' | 'dynamic' = 'dynamic';
  public yaw = 0;
  public pitch = 0.34;
  public dist = 9.2;
  public shakeTrauma = 0;
  public boostFovTimer = 0;
  public reduceMotion = false;

  private titlePanAngle = 0;
  private replayCutRequired = true;
  private lastReplayShotKey = '';
  private lastCarX = 0;
  private lastCarZ = 0;
  private tracksideReady = false;

  private readonly camera: THREE.PerspectiveCamera;
  private readonly rng: SeededRng;

  constructor(camera: THREE.PerspectiveCamera, rng: SeededRng) {
    this.camera = camera;
    this.rng = rng;
  }

  public reset(): void {
    this.yaw = 0;
    this.pitch = 0.34;
    this.shakeTrauma = 0;
    this.boostFovTimer = 0;
    this.resetReplayShot();
  }

  public resetReplayShot(): void {
    this.replayCutRequired = true;
    this.lastReplayShotKey = '';
    this.tracksideReady = false;
  }

  public syncOrbitFromCurrentPose(targetX: number, targetY: number, targetZ: number): void {
    const dx = this.camera.position.x - targetX;
    const dy = this.camera.position.y - (targetY + 1.55);
    const dz = this.camera.position.z - targetZ;
    const horiz = Math.hypot(dx, dz);
    this.yaw = Math.atan2(dx, dz);
    this.pitch = THREE.MathUtils.clamp(Math.atan2(dy, Math.max(0.5, horiz)), 0.14, 0.78);
    this.lastReplayShotKey = 'manual:chase';
    this.replayCutRequired = false;
  }

  public restoreGameplayFov(): void {
    if (Math.abs(this.camera.fov - 62) > 0.05) {
      this.camera.fov = 62;
      this.camera.updateProjectionMatrix();
    }
  }

  public toggleMode(): 'chase' | 'dynamic' {
    this.mode = this.mode === 'chase' ? 'dynamic' : 'chase';
    return this.mode;
  }

  public addDragDelta(dx: number, dy: number): void {
    this.yaw -= dx * 0.0055;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.004, 0.14, 0.78);
  }

  public addYawPitchDelta(yawDelta: number, pitchDelta: number): void {
    this.yaw += yawDelta;
    this.pitch = THREE.MathUtils.clamp(this.pitch + pitchDelta, 0.14, 0.78);
  }

  public addTrauma(amount: number): void {
    if (this.reduceMotion) return;
    this.shakeTrauma = Math.min(1, this.shakeTrauma + amount);
  }

  public updateReplay(
    dt: number,
    replayTime: number,
    replayDuration: number,
    sample: ReplayCarSample,
    frames: readonly GhostFrame[],
    preset: ReplayCameraPreset,
    draggingCamera: boolean,
    qHeld: boolean,
    eHeld: boolean,
    photoMode = false,
    photoFovOverride: number | null = null,
  ): void {
    if (qHeld) this.yaw += 1.9 * dt;
    if (eHeld) this.yaw -= 1.9 * dt;

    // Detect lap-reset / seek teleport jumps so camera snaps cleanly rather than whipping
    const carJumpDist = Math.hypot(sample.x - this.lastCarX, sample.z - this.lastCarZ);
    if (carJumpDist > 12) {
      this.replayCutRequired = true;
      this.tracksideReady = false;
    }
    this.lastCarX = sample.x;
    this.lastCarZ = sample.z;

    const fwdX = Math.sin(sample.yaw);
    const fwdZ = Math.cos(sample.yaw);
    const rightX = -Math.cos(sample.yaw);
    const rightZ = Math.sin(sample.yaw);

    // Choose active cinematic shot
    const shotDuration = 4.6;
    const shotIndex = Math.max(0, Math.floor(replayTime / shotDuration));
    const shotProgress = (replayTime % shotDuration) / shotDuration;

    let activeAngle: Exclude<ReplayCameraPreset, 'auto'> = 'chase';
    let autoSubMode: 'sweep' | 'trackside' | 'chase' | 'helicopter' = 'chase';
    if (preset === 'auto') {
      const cycle = shotIndex % 4;
      if (cycle === 0) autoSubMode = 'sweep';
      else if (cycle === 1) autoSubMode = 'trackside';
      else if (cycle === 2) autoSubMode = 'chase';
      else autoSubMode = 'helicopter';
    } else {
      activeAngle = preset;
      autoSubMode = preset === 'hood' ? 'chase' : preset;
    }

    const shotKey = preset === 'auto' ? `auto:${shotIndex}` : `manual:${preset}`;
    if (shotKey !== this.lastReplayShotKey) {
      this.lastReplayShotKey = shotKey;
      this.replayCutRequired = true;
      this.tracksideReady = false;
    }

    let targetFov = 62;
    let dampLambda = 9;

    if (preset !== 'auto' && activeAngle === 'hood') {
      // Hood / bumper cam looking down the canyon line
      _camTarget.set(
        sample.x + fwdX * 0.65,
        sample.y + 1.18,
        sample.z + fwdZ * 0.65,
      );
      _camLook.set(
        sample.x + fwdX * 14,
        sample.y + 1.02 + Math.sin(sample.pitch) * 1.4,
        sample.z + fwdZ * 14,
      );
      targetFov = this.reduceMotion ? 62 : 73;
      dampLambda = 28;
    } else if (autoSubMode === 'trackside') {
      // Plant a broadcast tripod camera ahead of the car along its racing line
      if (!this.tracksideReady) {
        const lookAheadTime = Math.min(replayDuration, replayTime + 1.35);
        GhostManager.sampleFrameAt(frames, lookAheadTime, _probeSample);
        const sameSpan =
          Math.hypot(_probeSample.x - sample.x, _probeSample.z - sample.z) < 55;
        const anchorBaseX = sameSpan ? _probeSample.x : sample.x + fwdX * 18;
        const anchorBaseY = sameSpan ? _probeSample.y : sample.y;
        const anchorBaseZ = sameSpan ? _probeSample.z : sample.z + fwdZ * 18;
        const sideSign = shotIndex % 2 === 0 ? 1 : -1;
        const pYaw = sameSpan ? _probeSample.yaw : sample.yaw;
        const pRightX = -Math.cos(pYaw);
        const pRightZ = Math.sin(pYaw);
        const pFwdX = Math.sin(pYaw);
        const pFwdZ = Math.cos(pYaw);

        _tracksideAnchor.set(
          anchorBaseX + pRightX * sideSign * 9.5 + pFwdX * 4.0,
          anchorBaseY + 4.4,
          anchorBaseZ + pRightZ * sideSign * 9.5 + pFwdZ * 4.0,
        );
        const minTrackY = groundHeightAt(_tracksideAnchor.x, _tracksideAnchor.z) + 2.0;
        if (_tracksideAnchor.y < minTrackY) _tracksideAnchor.y = minTrackY;
        this.tracksideReady = true;
      }

      _camTarget.copy(_tracksideAnchor);
      _camLook.set(sample.x, sample.y + 0.95, sample.z);
      targetFov = this.reduceMotion ? 58 : 49;
      dampLambda = 16;
    } else if (autoSubMode === 'helicopter') {
      // High canyon aerial drone orbit tracking the vehicle
      const orbitAngle = sample.yaw + 0.65 + (this.reduceMotion ? 0.2 : shotProgress * 0.9);
      const orbitRadius = 17.5;
      _camTarget.set(
        sample.x + Math.sin(orbitAngle) * orbitRadius,
        sample.y + 11.5,
        sample.z + Math.cos(orbitAngle) * orbitRadius,
      );
      const minSkyY = groundHeightAt(_camTarget.x, _camTarget.z) + 4.0;
      if (_camTarget.y < minSkyY) _camTarget.y = minSkyY;

      _camLook.set(
        sample.x + sample.vx * 0.12,
        sample.y + 0.9,
        sample.z + sample.vz * 0.12,
      );
      targetFov = 58;
      dampLambda = 6.5;
    } else if (autoSubMode === 'sweep') {
      // Dynamic low front-quarter hero tracking angle
      const sweepDir = shotIndex % 8 < 4 ? 1 : -1;
      const latShift = this.reduceMotion ? 3.8 : 3.2 + (shotProgress - 0.5) * 4.4;
      _camTarget.set(
        sample.x + fwdX * 7.6 + rightX * sweepDir * latShift,
        sample.y + 2.15 + (this.reduceMotion ? 0 : Math.sin(shotProgress * Math.PI) * 0.55),
        sample.z + fwdZ * 7.6 + rightZ * sweepDir * latShift,
      );
      const minSweepY = groundHeightAt(_camTarget.x, _camTarget.z) + 1.4;
      if (_camTarget.y < minSweepY) _camTarget.y = minSweepY;

      _camLook.set(sample.x, sample.y + 0.85, sample.z);
      targetFov = this.reduceMotion ? 60 : 56;
      dampLambda = 10;
    } else {
      // Dynamic or manually orbitable chase cam behind the car
      if (!photoMode && !draggingCamera && !qHeld && !eHeld) {
        const behindYaw = sample.yaw + Math.PI;
        let diff = behindYaw - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * (1 - Math.exp(-3.4 * dt));
      }
      const dist = 8.4;
      const horizDist = Math.cos(this.pitch) * dist;
      const vertDist = Math.sin(this.pitch) * dist;
      _camTarget.set(
        sample.x + Math.sin(this.yaw) * horizDist,
        sample.y + 1.55 + vertDist,
        sample.z + Math.cos(this.yaw) * horizDist,
      );
      const minCamY = groundHeightAt(_camTarget.x, _camTarget.z) + 1.4;
      if (_camTarget.y < minCamY) _camTarget.y = minCamY;

      _camLook.set(
        sample.x + sample.vx * 0.06,
        sample.y + 1.2,
        sample.z + sample.vz * 0.06,
      );
      targetFov = !this.reduceMotion && sample.speed > 20 ? 70 : 62;
      dampLambda = 12;
    }

    if (photoMode && photoFovOverride !== null) {
      targetFov = THREE.MathUtils.clamp(photoFovOverride, 25, 110);
    }

    if (this.replayCutRequired) {
      this.camera.position.copy(_camTarget);
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
      this.replayCutRequired = false;
    } else {
      this.camera.position.x = THREE.MathUtils.damp(
        this.camera.position.x,
        _camTarget.x,
        dampLambda,
        dt,
      );
      this.camera.position.y = THREE.MathUtils.damp(
        this.camera.position.y,
        _camTarget.y,
        dampLambda * 0.9,
        dt,
      );
      this.camera.position.z = THREE.MathUtils.damp(
        this.camera.position.z,
        _camTarget.z,
        dampLambda,
        dt,
      );
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov =
          photoMode && photoFovOverride !== null
            ? targetFov
            : THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
        this.camera.updateProjectionMatrix();
      }
    }

    this.camera.lookAt(_camLook);
  }

  public update(
    dt: number,
    phase: GamePhase,
    targetPos: THREE.Vector3,
    targetVel: THREE.Vector3,
    dashActive: boolean,
    draggingCamera: boolean,
    qHeld: boolean,
    eHeld: boolean,
    visualStepOffsetY: number,
  ): void {
    if (phase === 'title') {
      this.titlePanAngle += dt * 0.22;
      const px = targetPos.x;
      const py = targetPos.y + 1.5;
      const pz = targetPos.z;
      const radius = 9.5;
      _camTarget.set(
        px + Math.sin(this.titlePanAngle) * radius,
        py + 3.2 + Math.sin(this.titlePanAngle * 0.7) * 0.6,
        pz + Math.cos(this.titlePanAngle) * radius,
      );
      this.camera.position.lerp(_camTarget, 1 - Math.exp(-4 * dt));
      _camLook.set(px, py + 0.3, pz - 10);
      this.camera.lookAt(_camLook);
      return;
    }

    if (qHeld) this.yaw += 1.9 * dt;
    if (eHeld) this.yaw -= 1.9 * dt;

    if (this.mode === 'dynamic' && !draggingCamera) {
      const horizSpeed = Math.hypot(targetVel.x, targetVel.z);
      if (horizSpeed > 3.5) {
        const travelYaw = Math.atan2(-targetVel.x, -targetVel.z);
        let diff = travelYaw - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * (1 - Math.exp(-2.2 * dt));
      }
    }

    const effectiveY = targetPos.y + visualStepOffsetY;
    const horizDist = Math.cos(this.pitch) * this.dist;
    const vertDist = Math.sin(this.pitch) * this.dist;

    _camTarget.set(
      targetPos.x + Math.sin(this.yaw) * horizDist,
      effectiveY + 1.65 + vertDist,
      targetPos.z + Math.cos(this.yaw) * horizDist,
    );

    const minCamY = groundHeightAt(_camTarget.x, _camTarget.z) + 1.4;
    if (_camTarget.y < minCamY) _camTarget.y = minCamY;

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camTarget.x, 12, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camTarget.y, 10, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camTarget.z, 12, dt);

    if (this.reduceMotion) {
      this.shakeTrauma = 0;
    } else if (this.shakeTrauma > 0) {
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.4);
      const shake = this.shakeTrauma * this.shakeTrauma * 0.42;
      this.camera.position.x += (this.rng.next() - 0.5) * shake;
      this.camera.position.y += (this.rng.next() - 0.5) * shake;
    }

    const targetFov =
      !this.reduceMotion && (this.boostFovTimer > 0 || dashActive) ? 73 : 62;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 9, dt);
      this.camera.updateProjectionMatrix();
    }

    _camLook.set(
      targetPos.x + targetVel.x * 0.07,
      effectiveY + 1.45,
      targetPos.z + targetVel.z * 0.07,
    );
    this.camera.lookAt(_camLook);
  }
}
