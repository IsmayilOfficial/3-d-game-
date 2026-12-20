import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createReplayCarSample, GhostManager } from '../../src/game/ghost';
import { CharacterController, CharacterInput } from '../../src/game/physics';
import { ScoringManager } from '../../src/game/scoring';
import {
  computeMedalTier,
  getBestTimeKey,
  getGhostStorageKey,
  isValidTrackId,
} from '../../src/game/tracks';
import { AabbCollider, GhostFrame, RampCollider } from '../../src/game/types';

function makeInput(overrides: Partial<CharacterInput> = {}): CharacterInput {
  return {
    moveX: 0,
    moveZ: 0,
    jumpPressed: false,
    jumpHeld: false,
    dashPressed: false,
    sprintHeld: false,
    ...overrides,
  };
}

const flatGround: AabbCollider = {
  id: 'floor',
  minX: -50,
  maxX: 50,
  minY: -2,
  maxY: 0,
  minZ: -50,
  maxZ: 50,
  tag: 'ground',
};

describe('CharacterController physics', () => {
  it('prevents tunneling at dt = 0.05 with dash speed against a thin wall', () => {
    const ctrl = new CharacterController();
    ctrl.reset(new THREE.Vector3(0, 0, 1.5), Math.PI);

    const thinWall: AabbCollider = {
      id: 'thin-wall',
      minX: -10,
      maxX: 10,
      minY: 0,
      maxY: 3,
      minZ: -0.1,
      maxZ: 0.1,
      tag: 'wall',
    };

    const colliders = [flatGround, thinWall];
    // Dash forward (-Z) at 28 m/s across a 0.2m thin wall at z = 0
    const events = ctrl.step(
      0.05,
      makeInput({ moveZ: 1, dashPressed: true }),
      0,
      colliders,
      [],
      [],
      [],
    );

    expect(events.dashed).toBe(true);
    // Player must stay on the +Z side of the wall (>= 0.1 + radius - tolerance)
    expect(ctrl.position.z).toBeGreaterThanOrEqual(0.1 + ctrl.radius - 0.05);
  });

  it('buffers a jump pressed shortly before landing as a ground jump without consuming double jump', () => {
    const ctrl = new CharacterController();
    ctrl.reset(new THREE.Vector3(0, 0.35, 0), Math.PI);
    ctrl.grounded = false;
    ctrl.coyoteTimer = 0;
    ctrl.canDoubleJump = true;
    ctrl.velocity.set(0, -10, 0);

    // 0.35m off the ground (< 0.6m double-jump clearance): press jump right before touchdown
    const events = ctrl.step(
      0.05,
      makeInput({ jumpPressed: true, jumpHeld: true }),
      0,
      [flatGround],
      [],
      [],
      [],
    );

    expect(events.doubleJumped).toBe(false);
    expect(events.jumped).toBe(true);
    expect(ctrl.canDoubleJump).toBe(true);
    expect(ctrl.velocity.y).toBeGreaterThan(10);
  });

  it('allows double jump only when airborne more than 0.6m above ground', () => {
    const ctrl = new CharacterController();
    ctrl.reset(new THREE.Vector3(0, 0.4, 0), Math.PI);
    ctrl.grounded = false;
    ctrl.coyoteTimer = 0;
    ctrl.canDoubleJump = true;
    ctrl.velocity.set(0, 2.0, 0);

    // Within 0.6m -> double jump must NOT trigger
    const nearGroundEvents = ctrl.step(
      1 / 120,
      makeInput({ jumpPressed: true, jumpHeld: true }),
      0,
      [flatGround],
      [],
      [],
      [],
    );
    expect(nearGroundEvents.doubleJumped).toBe(false);
    expect(ctrl.canDoubleJump).toBe(true);

    // Now place high in the air (> 0.6m clearance) -> double jump MUST trigger
    ctrl.position.y = 1.6;
    ctrl.jumpBufferTimer = 0;
    const airborneEvents = ctrl.step(
      1 / 120,
      makeInput({ jumpPressed: true, jumpHeld: true }),
      0,
      [flatGround],
      [],
      [],
      [],
    );
    expect(airborneEvents.doubleJumped).toBe(true);
    expect(ctrl.canDoubleJump).toBe(false);
    expect(ctrl.velocity.y).toBeCloseTo(ctrl.doubleJumpSpeed + ctrl.gravity * (1 / 120), 3);
  });

  it('steps smoothly onto a 0.4m curb when driving into it', () => {
    const ctrl = new CharacterController();
    ctrl.reset(new THREE.Vector3(0, 0, 1.3), Math.PI);

    const curb: AabbCollider = {
      id: 'curb-04',
      minX: -4,
      maxX: 4,
      minY: 0,
      maxY: 0.4,
      minZ: -3,
      maxZ: 0.5,
      tag: 'wall',
    };

    let stepped = false;
    for (let i = 0; i < 30; i++) {
      const ev = ctrl.step(
        1 / 60,
        makeInput({ moveZ: 1 }),
        0,
        [flatGround, curb],
        [],
        [],
        [],
      );
      if (ev.steppedUp) stepped = true;
    }

    expect(stepped).toBe(true);
    expect(ctrl.position.y).toBeGreaterThanOrEqual(0.39);
  });

  it('climbs a ramp smoothly from baseY to topY', () => {
    const ctrl = new CharacterController();
    ctrl.reset(new THREE.Vector3(0, 0, 1.0), Math.PI);

    const ramp: RampCollider = {
      id: 'ramp-test',
      minX: -5,
      maxX: 5,
      minZ: -10,
      maxZ: 0,
      baseY: 0,
      topY: 3.0,
      direction: '-z',
    };

    for (let i = 0; i < 90; i++) {
      ctrl.step(1 / 60, makeInput({ moveZ: 1 }), 0, [flatGround], [ramp], [], []);
    }

    expect(ctrl.position.z).toBeLessThan(-4);
    expect(ctrl.position.y).toBeGreaterThan(1.2);
    expect(ctrl.grounded).toBe(true);
  });
});

describe('ScoringManager anti-farming & chaining', () => {
  it('applies 0.5x diminishing returns on consecutive jumps within 3s and resets after 3s', () => {
    const scoring = new ScoringManager();
    const r1 = scoring.awardJump(false, 10);
    const r2 = scoring.awardJump(false, 10);
    const r3 = scoring.awardJump(false, 10);

    expect(r1?.pointsAdded).toBe(100); // 100 * 1x
    expect(r2?.pointsAdded).toBe(100); // floor(100*0.5)=50 * 2x
    expect(r3?.pointsAdded).toBe(75); // floor(100*0.25)=25 * 3x

    // Advance > 3s so jump diminishing window resets while 4.5s combo remains alive (4x * 100 base = 400)
    scoring.updateTimers(3.2);
    const r4 = scoring.awardJump(false, 10);
    expect(r4?.pointsAdded).toBe(400);
  });

  it('awards escalating boost-pad chain bonus when chaining distinct boost pads', () => {
    const scoring = new ScoringManager();
    const b1 = scoring.awardBoostPad('boost-1');
    const b2 = scoring.awardBoostPad('boost-2');
    expect(b1.label).toBe('BOOST SURGE');
    expect(b2.label).toBe('BOOST CHAIN x2');
    expect(b2.pointsAdded).toBeGreaterThan(b1.pointsAdded);
  });
});

describe('GhostManager replay sampling', () => {
  it('interpolates vehicle pose and speed smoothly and snaps cleanly across lap-reset teleports', () => {
    const frames: GhostFrame[] = [
      { t: 0.0, x: 0, y: 0.25, z: 12, yaw: Math.PI, pitch: 0, roll: 0, steer: 0, wheelSpin: 0 },
      { t: 0.5, x: 0, y: 0.25, z: 2, yaw: Math.PI, pitch: -0.05, roll: 0.04, steer: 0.1, wheelSpin: 2 },
      // Sudden lap reset teleport (> 10m jump: 2 -> -20)
      { t: 0.55, x: 0, y: 0.25, z: -20, yaw: Math.PI, pitch: 0, roll: 0, steer: 0, wheelSpin: 2 },
    ];
    const sample = createReplayCarSample();

    GhostManager.sampleFrameAt(frames, 0.25, sample, 0);
    expect(sample.z).toBeCloseTo(7, 4);
    expect(sample.speed).toBeCloseTo(20, 4);

    // During teleport interval, snap cleanly instead of smearing velocity
    GhostManager.sampleFrameAt(frames, 0.54, sample, 0);
    expect(sample.z).toBe(-20);
    expect(sample.speed).toBe(0);
  });
});

describe('Track definitions & medal tiers', () => {
  it('validates track IDs and preserves legacy storage keys for canyon', () => {
    expect(isValidTrackId('canyon')).toBe(true);
    expect(isValidTrackId('obsidian_ridge')).toBe(true);
    expect(isValidTrackId('unknown')).toBe(false);

    expect(getBestTimeKey('canyon')).toBe('apex_strider_best_time');
    expect(getGhostStorageKey('canyon')).toBe('apex_strider_best_lap_ghost');
    expect(getBestTimeKey('obsidian_ridge')).toBe('apex_strider_obsidian_ridge_best_time');
    expect(getGhostStorageKey('obsidian_ridge')).toBe('apex_strider_obsidian_ridge_best_lap_ghost');
  });

  it('computes Bronze, Silver, and Gold medal tiers per track', () => {
    expect(computeMedalTier(null, 'canyon')).toBe('none');
    expect(computeMedalTier(19.5, 'canyon')).toBe('gold');
    expect(computeMedalTier(22.0, 'canyon')).toBe('silver');
    expect(computeMedalTier(30.0, 'canyon')).toBe('bronze');
    expect(computeMedalTier(40.0, 'canyon')).toBe('none');

    expect(computeMedalTier(21.0, 'obsidian_ridge')).toBe('gold');
    expect(computeMedalTier(26.5, 'obsidian_ridge')).toBe('silver');
    expect(computeMedalTier(35.9, 'obsidian_ridge')).toBe('bronze');
    expect(computeMedalTier(37.0, 'obsidian_ridge')).toBe('none');
  });
});

describe('Handbrake drift & mini-turbo mechanics', () => {
  it('charges drift tiers while steering at speed and fires mini-turbo on release', () => {
    const ctrl = new CharacterController();
    ctrl.reset(new THREE.Vector3(0, 0, 0), Math.PI);
    ctrl.velocity.set(0, 0, -16);

    const seenTiers: number[] = [];
    for (let i = 0; i < 160; i++) {
      const ev = ctrl.step(
        1 / 60,
        makeInput({ moveX: 1, moveZ: 1, sprintHeld: true, driftHeld: true }),
        0,
        [flatGround],
        [],
        [],
        [],
      );
      if (ev.driftTierUp > 0) seenTiers.push(ev.driftTierUp);
    }

    expect(ctrl.isDrifting).toBe(true);
    expect(ctrl.driftTier).toBeGreaterThanOrEqual(2);
    expect(seenTiers).toContain(1);
    expect(seenTiers).toContain(2);

    // Release drift -> triggers mini-turbo speed burst along heading
    const releaseEv = ctrl.step(
      1 / 60,
      makeInput({ moveZ: 1, sprintHeld: true, driftHeld: false }),
      0,
      [flatGround],
      [],
      [],
      [],
    );

    expect(releaseEv.miniTurboTriggered).toBeGreaterThanOrEqual(2);
    expect(ctrl.isDrifting).toBe(false);
    expect(ctrl.miniTurboTimer).toBeGreaterThan(0);
    expect(Math.hypot(ctrl.velocity.x, ctrl.velocity.z)).toBeGreaterThan(25);
  });

  it('awards escalating combo scores for drift boost tiers 1, 2, and 3', () => {
    const scoring = new ScoringManager();
    const t1 = scoring.awardDriftBoost(1);
    const t2 = scoring.awardDriftBoost(2);
    const t3 = scoring.awardDriftBoost(3);
    expect(t1.label).toBe('DRIFT BOOST');
    expect(t2.label).toBe('SUPER DRIFT');
    expect(t3.label).toBe('APEX DRIFT!');
    expect(t3.pointsAdded).toBeGreaterThan(t2.pointsAdded);
    expect(t2.pointsAdded).toBeGreaterThan(t1.pointsAdded);
  });
});
