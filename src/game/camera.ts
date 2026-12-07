import * as THREE from 'three';
import { groundHeightAt } from './physics';
import { SeededRng } from './rng';
import { GamePhase } from './types';

const _camTarget = new THREE.Vector3();
const _camLook = new THREE.Vector3();

/**
 * Manages third-person spring-damped chase camera, title canyon orbit,
 * pointer/gamepad look controls, nitro FOV boost, and reduce-motion trauma shake.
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
