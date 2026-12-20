import * as THREE from 'three';
import { AabbCollider, MovingPlatformState, PushCrate, RampCollider } from './types';

export const PHYSICS_CONSTANTS = {
  FIXED_DT: 1 / 120,
  MAX_STEPS_PER_FRAME: 8,
  RADIUS: 0.72,
  HEIGHT: 1.15,
  STEP_OFFSET: 0.5,
  WALK_SPEED: 16.5,
  SPRINT_SPEED: 21.5,
  GROUND_ACCEL: 68.0,
  GROUND_FRICTION: 14.0,
  AIR_ACCEL: 26.0,
  GRAVITY: -34.0,
  JUMP_SPEED: 13.8,
  DOUBLE_JUMP_SPEED: 12.2,
  DASH_SPEED: 28.0,
  DASH_DURATION: 0.18,
  DASH_COOLDOWN_MAX: 1.15,
  COYOTE_TIME: 0.12,
  JUMP_BUFFER_TIME: 0.14,
  DOUBLE_JUMP_MIN_CLEARANCE: 0.6,
  GRID_CELL_SIZE: 8,
  DRIFT_MIN_SPEED: 7.5,
  DRIFT_CANCEL_SPEED: 4.5,
  DRIFT_LATERAL_GRIP: 3.1,
  DRIFT_TIER1_TIME: 0.55,
  DRIFT_TIER2_TIME: 1.3,
  DRIFT_TIER3_TIME: 2.2,
  MINI_TURBO_SPEED_1: 23.5,
  MINI_TURBO_SPEED_2: 26.5,
  MINI_TURBO_SPEED_3: 29.5,
  MINI_TURBO_DUR_1: 0.45,
  MINI_TURBO_DUR_2: 0.7,
  MINI_TURBO_DUR_3: 0.95,
} as const;

export interface CharacterInput {
  moveX: number; // Camera-relative right (-1..1)
  moveZ: number; // Camera-relative forward (-1..1)
  jumpPressed: boolean; // Edge-triggered
  jumpHeld: boolean;
  dashPressed: boolean; // Edge-triggered
  sprintHeld: boolean;
  driftHeld?: boolean;
}

export interface PhysicsStepEvents {
  jumped: boolean;
  doubleJumped: boolean;
  landedImpactSpeed: number; // > 0 on touchdown frame
  wallImpactSpeed: number; // > 0 on firm wall collision
  dashed: boolean;
  steppedUp: boolean;
  steppedUpHeight: number;
  driftTierUp: 0 | 1 | 2 | 3;
  miniTurboTriggered: 0 | 1 | 2 | 3;
}

/**
 * Natural canyon terrain height outside the raised track.
 * Keeps outdoor perimeter grounded with gentle dunes and canyon rise.
 */
export function groundHeightAt(x: number, z: number): number {
  const distFromCenter = Math.hypot(x, z + 75);
  const canyonRim = Math.max(0, (distFromCenter - 115) * 0.14);
  const ripples =
    Math.sin(x * 0.055) * Math.cos(z * 0.048) * 1.15 +
    Math.sin(x * 0.13 + z * 0.09) * 0.35;
  return -2.2 + ripples + canyonRim;
}

/**
 * Uniform-grid spatial hash on XZ plane for static AABB colliders.
 * Zero-GC queries via numeric stamp deduplication.
 */
export class StaticColliderGrid {
  public readonly cellSize: number;
  private readonly buckets = new Map<number, number[]>();
  private colliders: AabbCollider[] = [];
  private visitMarks = new Int32Array(0);
  private visitStamp = 0;

  constructor(colliders: AabbCollider[] = [], cellSize = PHYSICS_CONSTANTS.GRID_CELL_SIZE) {
    this.cellSize = cellSize;
    this.rebuild(colliders);
  }

  private hashCell(cx: number, cz: number): number {
    // Pack signed 16-bit grid coords into a 32-bit key (covers ±260 km at 8 m cells)
    return ((cx + 32768) << 16) | ((cz + 32768) & 0xffff);
  }

  public rebuild(colliders: AabbCollider[]): void {
    this.colliders = colliders;
    this.buckets.clear();
    if (this.visitMarks.length < colliders.length) {
      this.visitMarks = new Int32Array(Math.max(64, colliders.length));
    } else {
      this.visitMarks.fill(0);
    }
    this.visitStamp = 0;

    const inv = 1 / this.cellSize;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      const minCx = Math.floor(c.minX * inv);
      const maxCx = Math.floor(c.maxX * inv);
      const minCz = Math.floor(c.minZ * inv);
      const maxCz = Math.floor(c.maxZ * inv);
      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cz = minCz; cz <= maxCz; cz++) {
          const key = this.hashCell(cx, cz);
          let list = this.buckets.get(key);
          if (!list) {
            list = [];
            this.buckets.set(key, list);
          }
          list.push(i);
        }
      }
    }
  }

  public forEachInBounds(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    callback: (col: AabbCollider) => void,
  ): void {
    if (this.colliders.length === 0) return;
    this.visitStamp++;
    if (this.visitStamp > 0x7ffffff0) {
      this.visitMarks.fill(0);
      this.visitStamp = 1;
    }
    const stamp = this.visitStamp;
    const inv = 1 / this.cellSize;
    const minCx = Math.floor(minX * inv);
    const maxCx = Math.floor(maxX * inv);
    const minCz = Math.floor(minZ * inv);
    const maxCz = Math.floor(maxZ * inv);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const list = this.buckets.get(this.hashCell(cx, cz));
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const idx = list[k];
          if (this.visitMarks[idx] === stamp) continue;
          this.visitMarks[idx] = stamp;
          callback(this.colliders[idx]);
        }
      }
    }
  }
}

function isCrateSupportedAt(
  x: number,
  y: number,
  z: number,
  halfSize: number,
  staticColliders: AabbCollider[],
  ramps: RampCollider[],
): boolean {
  const margin = halfSize * 0.35;
  for (let i = 0; i < staticColliders.length; i++) {
    const col = staticColliders[i];
    if (col.tag !== 'ground') continue;
    if (
      Math.abs(col.maxY - y) <= 1.35 &&
      x - margin >= col.minX &&
      x + margin <= col.maxX &&
      z - margin >= col.minZ &&
      z + margin <= col.maxZ
    ) {
      return true;
    }
  }
  for (let i = 0; i < ramps.length; i++) {
    const r = ramps[i];
    if (
      x - margin >= r.minX &&
      x + margin <= r.maxX &&
      z - margin >= r.minZ &&
      z + margin <= r.maxZ
    ) {
      return true;
    }
  }
  return false;
}

function resolveCrateAgainstStaticBoxes(
  crate: PushCrate,
  staticColliders: AabbCollider[],
  grid?: StaticColliderGrid,
): void {
  const h = crate.halfSize;
  const cBottom = crate.position.y + 0.04;
  const cTop = crate.position.y + h * 2 - 0.04;

  const resolveBox = (col: AabbCollider) => {
    if (col.tag === 'ground' || col.id === crate.id) return;
    if (cBottom >= col.maxY || cTop <= col.minY) return;

    const cMinX = crate.position.x - h;
    const cMaxX = crate.position.x + h;
    const cMinZ = crate.position.z - h;
    const cMaxZ = crate.position.z + h;

    if (cMaxX <= col.minX || cMinX >= col.maxX || cMaxZ <= col.minZ || cMinZ >= col.maxZ) {
      return;
    }

    const overlapLeft = cMaxX - col.minX;
    const overlapRight = col.maxX - cMinX;
    const overlapBack = cMaxZ - col.minZ;
    const overlapFront = col.maxZ - cMinZ;
    const minOverlap = Math.min(overlapLeft, overlapRight, overlapBack, overlapFront);

    if (minOverlap === overlapLeft) {
      crate.position.x = col.minX - h;
      if (crate.velocity.x > 0) crate.velocity.x = 0;
    } else if (minOverlap === overlapRight) {
      crate.position.x = col.maxX + h;
      if (crate.velocity.x < 0) crate.velocity.x = 0;
    } else if (minOverlap === overlapBack) {
      crate.position.z = col.minZ - h;
      if (crate.velocity.z > 0) crate.velocity.z = 0;
    } else {
      crate.position.z = col.maxZ + h;
      if (crate.velocity.z < 0) crate.velocity.z = 0;
    }
  };

  if (grid) {
    grid.forEachInBounds(
      crate.position.x - h - 0.5,
      crate.position.x + h + 0.5,
      crate.position.z - h - 0.5,
      crate.position.z + h + 0.5,
      resolveBox,
    );
  } else {
    for (let i = 0; i < staticColliders.length; i++) {
      resolveBox(staticColliders[i]);
    }
  }
}

export function syncCrateCollider(crate: PushCrate): void {
  const h = crate.halfSize;
  crate.collider.minX = crate.position.x - h;
  crate.collider.maxX = crate.position.x + h;
  crate.collider.minY = crate.position.y;
  crate.collider.maxY = crate.position.y + h * 2;
  crate.collider.minZ = crate.position.z - h;
  crate.collider.maxZ = crate.position.z + h;
  crate.mesh.position.copy(crate.position);
}

/**
 * Integrates pushable crate momentum with wall collision and track deck clamping.
 */
export function stepCrates(
  dt: number,
  crates: PushCrate[],
  staticColliders: AabbCollider[],
  ramps: RampCollider[],
  grid?: StaticColliderGrid,
): void {
  const decay = Math.exp(-8.5 * dt);
  for (let i = 0; i < crates.length; i++) {
    const crate = crates[i];
    if (crate.velocity.lengthSq() <= 0.0004) continue;

    const prevX = crate.position.x;
    const prevZ = crate.position.z;
    const nextX = prevX + crate.velocity.x * dt;
    const nextZ = prevZ + crate.velocity.z * dt;

    // Axis-separated track-edge clamping so crates never drop off raised track decks
    if (isCrateSupportedAt(nextX, crate.position.y, prevZ, crate.halfSize, staticColliders, ramps)) {
      crate.position.x = nextX;
    } else {
      crate.velocity.x = 0;
    }

    if (
      isCrateSupportedAt(
        crate.position.x,
        crate.position.y,
        nextZ,
        crate.halfSize,
        staticColliders,
        ramps,
      )
    ) {
      crate.position.z = nextZ;
    } else {
      crate.velocity.z = 0;
    }

    resolveCrateAgainstStaticBoxes(crate, staticColliders, grid);
    crate.velocity.multiplyScalar(decay);
    syncCrateCollider(crate);
  }
}

// Pre-allocated scratch vectors for zero-GC simulation loop
const _wishDir = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _dashVec = new THREE.Vector3();

/**
 * Unity CharacterController-inspired 3D swept capsule/cylinder physics solver.
 * Supports:
 * - Speed-based sub-stepping to prevent high-velocity tunneling
 * - Uniform-grid broadphase for static AABB colliders
 * - Smooth AABB wall sliding without corner snagging
 * - StepOffset stair/curb climbing with smooth visual offset telemetry
 * - Walkable RampCollider surface projection & MovingPlatform carrier delta
 * - Coyote time (0.12s), Jump buffering (0.14s), Clearance-gated Double jump, and Dash
 * - Dynamic PushCrate impulse + static wall/track clamping
 */
export class CharacterController {
  public position = new THREE.Vector3(0, 0.2, 12);
  public velocity = new THREE.Vector3(0, 0, 0);
  public yaw = Math.PI; // Facing -Z down the start straightaway

  // Capsule dimensions (pivot at bottom-center chassis base)
  public readonly radius = PHYSICS_CONSTANTS.RADIUS;
  public readonly height = PHYSICS_CONSTANTS.HEIGHT;
  public readonly stepOffset = PHYSICS_CONSTANTS.STEP_OFFSET;
  public steerDelta = 0;

  // Tuning constants (meters/sec)
  public readonly walkSpeed = PHYSICS_CONSTANTS.WALK_SPEED;
  public readonly sprintSpeed = PHYSICS_CONSTANTS.SPRINT_SPEED;
  public readonly groundAccel = PHYSICS_CONSTANTS.GROUND_ACCEL;
  public readonly groundFriction = PHYSICS_CONSTANTS.GROUND_FRICTION;
  public readonly airAccel = PHYSICS_CONSTANTS.AIR_ACCEL;
  public readonly gravity = PHYSICS_CONSTANTS.GRAVITY;
  public readonly jumpSpeed = PHYSICS_CONSTANTS.JUMP_SPEED;
  public readonly doubleJumpSpeed = PHYSICS_CONSTANTS.DOUBLE_JUMP_SPEED;
  public readonly dashSpeed = PHYSICS_CONSTANTS.DASH_SPEED;
  public readonly dashDuration = PHYSICS_CONSTANTS.DASH_DURATION;
  public readonly dashCooldownMax = PHYSICS_CONSTANTS.DASH_COOLDOWN_MAX;

  public grounded = false;
  public coyoteTimer = 0;
  public jumpBufferTimer = 0;
  public canDoubleJump = true;
  public dashTimer = 0;
  public dashCooldown = 0;
  public dashDir = new THREE.Vector3(0, 0, -1);
  public isDrifting = false;
  public driftDir = 0; // -1 = left drift, +1 = right drift, 0 = none
  public driftChargeTime = 0;
  public driftTier: 0 | 1 | 2 | 3 = 0;
  public driftSlipAngle = 0;
  public miniTurboTimer = 0;
  public miniTurboTier: 0 | 1 | 2 | 3 = 0;
  public activePlatform: MovingPlatformState | null = null;
  public groundY = 0;

  // Reused per-step state (zero closure / zero object allocations)
  private readonly events: PhysicsStepEvents = {
    jumped: false,
    doubleJumped: false,
    landedImpactSpeed: 0,
    wallImpactSpeed: 0,
    dashed: false,
    steppedUp: false,
    steppedUpHeight: 0,
    driftTierUp: 0,
    miniTurboTriggered: 0,
  };
  private readonly grid = new StaticColliderGrid();
  private cachedCollidersRef: AabbCollider[] | null = null;
  private cachedCollidersLen = -1;

  // Scratch fields updated during substep callbacks
  private substepWasGrounded = false;
  private substepMaxWallImpact = 0;
  private substepHighestSupportY = -Infinity;
  private substepSupportPlatform: MovingPlatformState | null = null;
  private activePlatformProbe: MovingPlatformState | null = null;
  private supportQueryHighestY = -Infinity;

  public reset(pos: THREE.Vector3, yaw: number): void {
    this.position.copy(pos);
    this.velocity.set(0, 0, 0);
    this.yaw = yaw;
    this.grounded = true;
    this.coyoteTimer = PHYSICS_CONSTANTS.COYOTE_TIME;
    this.jumpBufferTimer = 0;
    this.canDoubleJump = true;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.isDrifting = false;
    this.driftDir = 0;
    this.driftChargeTime = 0;
    this.driftTier = 0;
    this.driftSlipAngle = 0;
    this.miniTurboTimer = 0;
    this.miniTurboTier = 0;
    this.steerDelta = 0;
    this.activePlatform = null;
    this.groundY = pos.y;
  }

  public rebuildBroadphase(staticColliders: AabbCollider[]): void {
    this.grid.rebuild(staticColliders);
    this.cachedCollidersRef = staticColliders;
    this.cachedCollidersLen = staticColliders.length;
  }

  private ensureBroadphase(staticColliders: AabbCollider[]): void {
    if (
      this.cachedCollidersRef !== staticColliders ||
      this.cachedCollidersLen !== staticColliders.length
    ) {
      this.rebuildBroadphase(staticColliders);
    }
  }

  private readonly resolveHorizontalBoxBound = (col: AabbCollider): void => {
    const playerBottom = this.position.y;
    const playerTop = this.position.y + this.height;
    if (playerBottom >= col.maxY - 0.02 || playerTop <= col.minY + 0.02) {
      return;
    }

    const closestX = THREE.MathUtils.clamp(this.position.x, col.minX, col.maxX);
    const closestZ = THREE.MathUtils.clamp(this.position.z, col.minZ, col.maxZ);
    const dx = this.position.x - closestX;
    const dz = this.position.z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq >= this.radius * this.radius) return;

    // StepOffset climb when grounded and obstacle top is within stepOffset
    const stepHeight = col.maxY - playerBottom;
    if (
      (this.grounded || this.substepWasGrounded) &&
      stepHeight > 0 &&
      stepHeight <= this.stepOffset &&
      this.velocity.y <= 2.0
    ) {
      this.position.y = col.maxY;
      this.events.steppedUp = true;
      this.events.steppedUpHeight += stepHeight;
      return;
    }

    let nx = 0;
    let nz = 0;
    let penetration = 0;

    if (distSq > 1e-7) {
      const dist = Math.sqrt(distSq);
      nx = dx / dist;
      nz = dz / dist;
      penetration = this.radius - dist;
    } else {
      const leftPen = Math.abs(this.position.x - col.minX);
      const rightPen = Math.abs(col.maxX - this.position.x);
      const backPen = Math.abs(this.position.z - col.minZ);
      const frontPen = Math.abs(col.maxZ - this.position.z);
      const minPen = Math.min(leftPen, rightPen, backPen, frontPen);
      if (minPen === leftPen) nx = -1;
      else if (minPen === rightPen) nx = 1;
      else if (minPen === backPen) nz = -1;
      else nz = 1;
      penetration = minPen + this.radius;
    }

    this.position.x += nx * penetration;
    this.position.z += nz * penetration;

    const vn = this.velocity.x * nx + this.velocity.z * nz;
    if (vn < 0) {
      const impact = -vn;
      if (impact > 4.2) {
        this.substepMaxWallImpact = Math.max(this.substepMaxWallImpact, impact);
      }
      const bounce = col.bouncy ? col.bouncy : 0;
      this.velocity.x -= (1 + bounce) * vn * nx;
      this.velocity.z -= (1 + bounce) * vn * nz;
    }
  };

  private readonly checkVerticalBoxBound = (col: AabbCollider): void => {
    if (
      this.position.x + this.radius * 0.72 <= col.minX ||
      this.position.x - this.radius * 0.72 >= col.maxX ||
      this.position.z + this.radius * 0.72 <= col.minZ ||
      this.position.z - this.radius * 0.72 >= col.maxZ
    ) {
      return;
    }

    if (this.position.y >= col.maxY - 0.62 && col.maxY > this.substepHighestSupportY) {
      this.substepHighestSupportY = col.maxY;
      this.substepSupportPlatform = this.activePlatformProbe;
    }

    if (
      this.velocity.y > 0 &&
      this.position.y + this.height > col.minY &&
      this.position.y < col.minY
    ) {
      this.position.y = col.minY - this.height;
      this.velocity.y = -0.5;
    }
  };

  private readonly checkSupportOnlyBoxBound = (col: AabbCollider): void => {
    if (
      this.position.x + this.radius * 0.72 <= col.minX ||
      this.position.x - this.radius * 0.72 >= col.maxX ||
      this.position.z + this.radius * 0.72 <= col.minZ ||
      this.position.z - this.radius * 0.72 >= col.maxZ
    ) {
      return;
    }
    if (this.position.y >= col.maxY - 0.62 && col.maxY > this.supportQueryHighestY) {
      this.supportQueryHighestY = col.maxY;
    }
  };

  private computeSupportYAtCurrentPos(
    ramps: RampCollider[],
    movingPlatforms: MovingPlatformState[],
    crates: PushCrate[],
  ): number {
    this.supportQueryHighestY = groundHeightAt(this.position.x, this.position.z);

    for (let i = 0; i < ramps.length; i++) {
      const ramp = ramps[i];
      if (
        this.position.x + this.radius * 0.6 >= ramp.minX &&
        this.position.x - this.radius * 0.6 <= ramp.maxX &&
        this.position.z + this.radius * 0.6 >= ramp.minZ &&
        this.position.z - this.radius * 0.6 <= ramp.maxZ
      ) {
        const t = this.evalRampProgress(ramp);
        const rampY = THREE.MathUtils.lerp(ramp.baseY, ramp.topY, t);
        if (this.position.y >= rampY - 0.65 && rampY > this.supportQueryHighestY) {
          this.supportQueryHighestY = rampY;
        }
      }
    }

    this.grid.forEachInBounds(
      this.position.x - this.radius,
      this.position.x + this.radius,
      this.position.z - this.radius,
      this.position.z + this.radius,
      this.checkSupportOnlyBoxBound,
    );

    for (let i = 0; i < movingPlatforms.length; i++) {
      this.checkSupportOnlyBoxBound(movingPlatforms[i].collider);
    }
    for (let i = 0; i < crates.length; i++) {
      this.checkSupportOnlyBoxBound(crates[i].collider);
    }

    return this.supportQueryHighestY;
  }

  private evalRampProgress(ramp: RampCollider): number {
    let t = 0;
    if (ramp.direction === '-z') {
      t = (ramp.maxZ - this.position.z) / (ramp.maxZ - ramp.minZ);
    } else if (ramp.direction === '+z') {
      t = (this.position.z - ramp.minZ) / (ramp.maxZ - ramp.minZ);
    } else if (ramp.direction === '+x') {
      t = (this.position.x - ramp.minX) / (ramp.maxX - ramp.minX);
    } else {
      t = (ramp.maxX - this.position.x) / (ramp.maxX - ramp.minX);
    }
    return THREE.MathUtils.clamp(t, 0, 1);
  }

  public step(
    dt: number,
    input: CharacterInput,
    cameraYaw: number,
    staticColliders: AabbCollider[],
    ramps: RampCollider[],
    movingPlatforms: MovingPlatformState[],
    crates: PushCrate[],
    surfaceFrictionFactor = 1.0,
  ): PhysicsStepEvents {
    const events = this.events;
    events.jumped = false;
    events.doubleJumped = false;
    events.landedImpactSpeed = 0;
    events.wallImpactSpeed = 0;
    events.dashed = false;
    events.steppedUp = false;
    events.steppedUpHeight = 0;
    events.driftTierUp = 0;
    events.miniTurboTriggered = 0;

    this.ensureBroadphase(staticColliders);

    const wasGrounded = this.grounded;
    const preLandingVelY = this.velocity.y;

    // 1. Carry player along with moving platform from previous frame
    if (wasGrounded && this.activePlatform) {
      this.position.add(this.activePlatform.deltaPos);
    }

    // 2. Cooldowns & Input Timers
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (this.miniTurboTimer > 0) {
      this.miniTurboTimer = Math.max(0, this.miniTurboTimer - dt);
      if (this.miniTurboTimer === 0) this.miniTurboTier = 0;
    }
    if (this.jumpBufferTimer > 0) this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    if (input.jumpPressed) this.jumpBufferTimer = PHYSICS_CONSTANTS.JUMP_BUFFER_TIME;

    if (this.grounded) {
      this.coyoteTimer = PHYSICS_CONSTANTS.COYOTE_TIME;
      this.canDoubleJump = true;
    } else if (this.coyoteTimer > 0) {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    // 3. Camera-relative wish direction on XZ plane
    _camForward.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
    _camRight.set(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
    _wishDir
      .set(0, 0, 0)
      .addScaledVector(_camRight, input.moveX)
      .addScaledVector(_camForward, input.moveZ);
    const wishMag = _wishDir.length();
    const traction = THREE.MathUtils.clamp(surfaceFrictionFactor, 0.55, 1.0);
    const steerRate = 8.0 + 5.0 * traction;

    if (wishMag > 0.001) {
      _wishDir.divideScalar(Math.max(1, wishMag));
      const targetYaw = Math.atan2(_wishDir.x, _wishDir.z);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.steerDelta = THREE.MathUtils.clamp(diff, -1, 1);
      const effectiveSteerRate = this.isDrifting ? steerRate * 1.18 : steerRate;
      this.yaw += diff * (1 - Math.exp(-effectiveSteerRate * dt));
    } else {
      this.steerDelta = 0;
    }

    // 3b. Handbrake Drift & 3-Tier Mini-Turbo charge/release
    const preHorizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const driftHeld = Boolean(input.driftHeld);
    if (this.grounded && driftHeld && this.dashTimer <= 0) {
      if (!this.isDrifting) {
        if (
          preHorizSpeed >= PHYSICS_CONSTANTS.DRIFT_MIN_SPEED &&
          (Math.abs(input.moveX) > 0.08 || Math.abs(this.steerDelta) > 0.04)
        ) {
          this.isDrifting = true;
          this.driftDir =
            Math.abs(input.moveX) > 0.08
              ? input.moveX > 0
                ? 1
                : -1
              : this.steerDelta < 0
                ? 1
                : -1;
          this.driftChargeTime = 0;
          this.driftTier = 0;
        }
      } else if (preHorizSpeed < PHYSICS_CONSTANTS.DRIFT_CANCEL_SPEED) {
        this.isDrifting = false;
        this.driftDir = 0;
        this.driftChargeTime = 0;
        this.driftTier = 0;
      } else {
        // Charge mini-turbo faster when leaning deeply into the slide direction
        const steerBonus = 1.0 + 0.35 * Math.min(1, Math.abs(input.moveX));
        this.driftChargeTime += dt * steerBonus;
        const prevTier = this.driftTier;
        if (this.driftChargeTime >= PHYSICS_CONSTANTS.DRIFT_TIER3_TIME) {
          this.driftTier = 3;
        } else if (this.driftChargeTime >= PHYSICS_CONSTANTS.DRIFT_TIER2_TIME) {
          this.driftTier = 2;
        } else if (this.driftChargeTime >= PHYSICS_CONSTANTS.DRIFT_TIER1_TIME) {
          this.driftTier = 1;
        }
        if (this.driftTier > prevTier) {
          events.driftTierUp = this.driftTier;
        }
      }
    } else if (this.isDrifting) {
      // Release drift -> fire mini-turbo exit burst if charged >= Tier 1
      if (this.driftTier >= 1) {
        const tier = this.driftTier;
        const boostSpeed =
          tier === 3
            ? PHYSICS_CONSTANTS.MINI_TURBO_SPEED_3
            : tier === 2
              ? PHYSICS_CONSTANTS.MINI_TURBO_SPEED_2
              : PHYSICS_CONSTANTS.MINI_TURBO_SPEED_1;
        const boostDur =
          tier === 3
            ? PHYSICS_CONSTANTS.MINI_TURBO_DUR_3
            : tier === 2
              ? PHYSICS_CONSTANTS.MINI_TURBO_DUR_2
              : PHYSICS_CONSTANTS.MINI_TURBO_DUR_1;
        this.miniTurboTier = tier;
        this.miniTurboTimer = boostDur;
        events.miniTurboTriggered = tier;
        const dirX = Math.sin(this.yaw);
        const dirZ = Math.cos(this.yaw);
        const nextSpeed = Math.max(preHorizSpeed, boostSpeed);
        this.velocity.x = dirX * nextSpeed;
        this.velocity.z = dirZ * nextSpeed;
      }
      this.isDrifting = false;
      this.driftDir = 0;
      this.driftChargeTime = 0;
      this.driftTier = 0;
    }

    const targetSlip = this.isDrifting ? -this.driftDir * 0.36 : 0;
    this.driftSlipAngle = THREE.MathUtils.damp(this.driftSlipAngle, targetSlip, 12, dt);

    // 4. Dash activation
    if (input.dashPressed && this.dashCooldown <= 0 && this.dashTimer <= 0) {
      this.dashTimer = this.dashDuration;
      this.dashCooldown = this.dashCooldownMax;
      if (wishMag > 0.1) {
        this.dashDir.copy(_wishDir).normalize();
      } else {
        this.dashDir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).normalize();
      }
      this.velocity.x = this.dashDir.x * this.dashSpeed;
      this.velocity.z = this.dashDir.z * this.dashSpeed;
      this.velocity.y = Math.max(this.velocity.y, 1.8);
      events.dashed = true;
    }

    // 5. Horizontal Velocity Integration
    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      _dashVec.copy(this.dashDir).multiplyScalar(this.dashSpeed);
      this.velocity.x = _dashVec.x;
      this.velocity.z = _dashVec.z;
    } else {
      const miniTurboSpeed =
        this.miniTurboTimer > 0
          ? this.miniTurboTier === 3
            ? PHYSICS_CONSTANTS.MINI_TURBO_SPEED_3
            : this.miniTurboTier === 2
              ? PHYSICS_CONSTANTS.MINI_TURBO_SPEED_2
              : PHYSICS_CONSTANTS.MINI_TURBO_SPEED_1
          : 0;
      const baseTarget = input.sprintHeld ? this.sprintSpeed : this.walkSpeed;
      const targetSpeed = Math.max(baseTarget, miniTurboSpeed);
      const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);

      if (this.grounded) {
        if (this.isDrifting) {
          // Drift physics: preserve forward speed while loosening lateral grip for sweeping controlled slides
          const fwdX = Math.sin(this.yaw);
          const fwdZ = Math.cos(this.yaw);
          const rightX = -Math.cos(this.yaw);
          const rightZ = Math.sin(this.yaw);
          let vFwd = this.velocity.x * fwdX + this.velocity.z * fwdZ;
          let vLat = this.velocity.x * rightX + this.velocity.z * rightZ;

          const desiredFwd = wishMag > 0.05 ? Math.max(targetSpeed * 0.92, vFwd) : vFwd;
          vFwd = THREE.MathUtils.lerp(vFwd, desiredFwd, 1 - Math.exp(-3.8 * dt));
          vFwd *= Math.max(0, 1 - 1.15 * dt);
          // Controlled tail-out slip opposite the turn direction, gently damped
          vLat += -this.driftDir * 3.8 * dt;
          vLat *= Math.exp(-PHYSICS_CONSTANTS.DRIFT_LATERAL_GRIP * traction * dt);

          this.velocity.x = fwdX * vFwd + rightX * vLat;
          this.velocity.z = fwdZ * vFwd + rightZ * vLat;
        } else {
          const effectiveFriction =
            this.miniTurboTimer > 0 ? this.groundFriction * 0.08 : this.groundFriction * traction;
          const effectiveAccel =
            this.groundAccel * (this.miniTurboTimer > 0 ? 1.5 : 0.55 + 0.45 * traction);

          if (horizSpeed > 0.01) {
            const drop = horizSpeed * effectiveFriction * dt;
            const newSpeed = Math.max(0, horizSpeed - drop);
            const ratio = newSpeed / horizSpeed;
            this.velocity.x *= ratio;
            this.velocity.z *= ratio;
          }
          if (wishMag > 0.05 || this.miniTurboTimer > 0) {
            const driveDirX = wishMag > 0.05 ? _wishDir.x : Math.sin(this.yaw);
            const driveDirZ = wishMag > 0.05 ? _wishDir.z : Math.cos(this.yaw);
            const desiredX = driveDirX * targetSpeed;
            const desiredZ = driveDirZ * targetSpeed;
            const accelStep = effectiveAccel * dt;
            const dx = desiredX - this.velocity.x;
            const dz = desiredZ - this.velocity.z;
            const dLen = Math.hypot(dx, dz);
            if (dLen > 0.001) {
              const stepScale = Math.min(1, accelStep / dLen);
              this.velocity.x += dx * stepScale;
              this.velocity.z += dz * stepScale;
            }
          }
        }
      } else if (wishMag > 0.05) {
        const desiredX = _wishDir.x * targetSpeed;
        const desiredZ = _wishDir.z * targetSpeed;
        const airStep = this.airAccel * dt;
        const dx = desiredX - this.velocity.x;
        const dz = desiredZ - this.velocity.z;
        const dLen = Math.hypot(dx, dz);
        if (dLen > 0.001) {
          const stepScale = Math.min(1, airStep / dLen);
          this.velocity.x += dx * stepScale;
          this.velocity.z += dz * stepScale;
        }
      }
    }

    // 6. Jump Execution (Coyote Time + Ground Buffer + Clearance-Gated Double Jump)
    if (this.jumpBufferTimer > 0) {
      if (this.coyoteTimer > 0) {
        this.velocity.y = this.jumpSpeed;
        this.grounded = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.activePlatform = null;
        events.jumped = true;
      } else if (!this.grounded && this.canDoubleJump) {
        const supportY = this.computeSupportYAtCurrentPos(ramps, movingPlatforms, crates);
        this.groundY = supportY;
        const clearance = this.position.y - supportY;
        // Require > 0.6 m ground clearance so presses shortly before landing stay buffered as a ground jump
        if (clearance > PHYSICS_CONSTANTS.DOUBLE_JUMP_MIN_CLEARANCE) {
          this.velocity.y = this.doubleJumpSpeed;
          this.canDoubleJump = false;
          this.jumpBufferTimer = 0;
          events.doubleJumped = true;
        }
      }
    }

    // Variable jump height: release early for snappier hop
    if (!input.jumpHeld && this.velocity.y > 5.0 && this.dashTimer <= 0) {
      this.velocity.y -= 28.0 * dt;
    }

    // 7. Gravity
    if (this.dashTimer <= 0) {
      this.velocity.y += this.gravity * dt;
      if (this.velocity.y < -42) this.velocity.y = -42;
    }

    // 8. Speed-proportional sub-stepping to prevent wall tunneling at dash speed (28 m/s)
    const speed3D = Math.hypot(this.velocity.x, this.velocity.y, this.velocity.z);
    const subSteps = Math.max(
      1,
      Math.min(32, Math.ceil((speed3D * dt) / (this.radius * 0.5))),
    );
    const subDt = dt / subSteps;

    this.substepMaxWallImpact = 0;
    this.substepWasGrounded = wasGrounded;
    let landedOnThisStep = false;
    let resolvedPlatform: MovingPlatformState | null = null;

    for (let s = 0; s < subSteps; s++) {
      // --- Horizontal Move (XZ) ---
      this.position.x += this.velocity.x * subDt;
      this.position.z += this.velocity.z * subDt;

      // Pushable crate interactions (player yields 40%, crate moves 60% clamped to track & walls)
      for (let i = 0; i < crates.length; i++) {
        const crate = crates[i];
        const col = crate.collider;
        if (this.position.y >= col.maxY - 0.05 || this.position.y + this.height <= col.minY + 0.05) {
          continue;
        }
        const closestX = THREE.MathUtils.clamp(this.position.x, col.minX, col.maxX);
        const closestZ = THREE.MathUtils.clamp(this.position.z, col.minZ, col.maxZ);
        const dx = this.position.x - closestX;
        const dz = this.position.z - closestZ;
        const distSq = dx * dx + dz * dz;
        if (distSq < this.radius * this.radius && distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const nz = dz / dist;
          const penetration = this.radius - dist;
          const prevCrateX = crate.position.x;
          const prevCrateZ = crate.position.z;
          const pushX = -nx * penetration * 0.6;
          const pushZ = -nz * penetration * 0.6;

          if (
            isCrateSupportedAt(
              prevCrateX + pushX,
              crate.position.y,
              prevCrateZ,
              crate.halfSize,
              staticColliders,
              ramps,
            )
          ) {
            crate.position.x = prevCrateX + pushX;
          }
          if (
            isCrateSupportedAt(
              crate.position.x,
              crate.position.y,
              prevCrateZ + pushZ,
              crate.halfSize,
              staticColliders,
              ramps,
            )
          ) {
            crate.position.z = prevCrateZ + pushZ;
          }
          resolveCrateAgainstStaticBoxes(crate, staticColliders, this.grid);
          syncCrateCollider(crate);

          // Push player cleanly outside final resolved crate bounds
          const fClosestX = THREE.MathUtils.clamp(this.position.x, col.minX, col.maxX);
          const fClosestZ = THREE.MathUtils.clamp(this.position.z, col.minZ, col.maxZ);
          const fdx = this.position.x - fClosestX;
          const fdz = this.position.z - fClosestZ;
          const fDistSq = fdx * fdx + fdz * fdz;
          if (fDistSq < this.radius * this.radius) {
            if (fDistSq > 1e-8) {
              const fDist = Math.sqrt(fDistSq);
              const remPen = this.radius - fDist;
              this.position.x += (fdx / fDist) * remPen;
              this.position.z += (fdz / fDist) * remPen;
            } else {
              this.position.x += nx * penetration;
              this.position.z += nz * penetration;
            }
          }

          crate.velocity.x += -nx * 7.5;
          crate.velocity.z += -nz * 7.5;
          this.substepMaxWallImpact = Math.max(this.substepMaxWallImpact, 4.5);
        }
      }

      // Broadphase-queried Static AABBs + Moving Platforms horizontally (with StepOffset)
      this.grid.forEachInBounds(
        this.position.x - this.radius - 0.5,
        this.position.x + this.radius + 0.5,
        this.position.z - this.radius - 0.5,
        this.position.z + this.radius + 0.5,
        this.resolveHorizontalBoxBound,
      );
      for (let i = 0; i < movingPlatforms.length; i++) {
        this.resolveHorizontalBoxBound(movingPlatforms[i].collider);
      }

      // --- Vertical Move (Y) ---
      this.position.y += this.velocity.y * subDt;
      this.substepHighestSupportY = groundHeightAt(this.position.x, this.position.z);
      this.substepSupportPlatform = null;

      // Check Ramps
      for (let i = 0; i < ramps.length; i++) {
        const ramp = ramps[i];
        if (
          this.position.x + this.radius * 0.6 >= ramp.minX &&
          this.position.x - this.radius * 0.6 <= ramp.maxX &&
          this.position.z + this.radius * 0.6 >= ramp.minZ &&
          this.position.z - this.radius * 0.6 <= ramp.maxZ
        ) {
          const t = this.evalRampProgress(ramp);
          const rampY = THREE.MathUtils.lerp(ramp.baseY, ramp.topY, t);
          if (this.position.y >= rampY - 0.65 && rampY > this.substepHighestSupportY) {
            this.substepHighestSupportY = rampY;
          }
        }
      }

      this.activePlatformProbe = null;
      this.grid.forEachInBounds(
        this.position.x - this.radius,
        this.position.x + this.radius,
        this.position.z - this.radius,
        this.position.z + this.radius,
        this.checkVerticalBoxBound,
      );
      for (let i = 0; i < movingPlatforms.length; i++) {
        this.activePlatformProbe = movingPlatforms[i];
        this.checkVerticalBoxBound(movingPlatforms[i].collider);
      }
      this.activePlatformProbe = null;
      for (let i = 0; i < crates.length; i++) {
        this.checkVerticalBoxBound(crates[i].collider);
      }

      this.groundY = this.substepHighestSupportY;

      // Ground Snap & Landing
      const snapAllowance = this.substepWasGrounded && this.velocity.y <= 0 ? 0.28 : 0.04;
      if (this.position.y <= this.substepHighestSupportY + snapAllowance && this.velocity.y <= 0.5) {
        if (!wasGrounded && preLandingVelY < -4.0) {
          landedOnThisStep = true;
        }
        this.position.y = this.substepHighestSupportY;
        this.velocity.y = 0;
        this.grounded = true;
        this.substepWasGrounded = true;
        resolvedPlatform = this.substepSupportPlatform;
      } else if (this.position.y <= this.substepHighestSupportY) {
        this.position.y = this.substepHighestSupportY;
        this.velocity.y = Math.max(0, this.velocity.y);
        this.grounded = true;
        this.substepWasGrounded = true;
        resolvedPlatform = this.substepSupportPlatform;
      } else {
        this.grounded = false;
        this.substepWasGrounded = false;
        resolvedPlatform = null;
      }
    }

    this.activePlatform = resolvedPlatform;
    if (landedOnThisStep) {
      events.landedImpactSpeed = Math.abs(preLandingVelY);
    }
    events.wallImpactSpeed = this.substepMaxWallImpact;

    // If a jump was buffered shortly before landing and we touched down this step, fire the buffered ground jump immediately
    if (!wasGrounded && this.grounded && this.jumpBufferTimer > 0) {
      this.velocity.y = this.jumpSpeed;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.canDoubleJump = true;
      this.activePlatform = null;
      events.jumped = true;
    }

    return events;
  }
}
