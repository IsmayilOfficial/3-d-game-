import * as THREE from 'three';
import { AabbCollider, HazardEntity, PushCrate } from './types';

export interface ScoreAwardResult {
  pointsAdded: number;
  combo: number;
  multiplier: number;
  label: string;
  burstColor: number;
  playNearMissChime: boolean;
}

const JUMP_DIMINISHING_WINDOW = 3.0;
const BOOST_CHAIN_WINDOW = 6.0;

/**
 * Handles combo multiplier chains, diminishing returns on repeated jump farming,
 * near-miss risk detection, and boost-pad chaining.
 */
export class ScoringManager {
  public score = 0;
  public combo = 0;
  public comboTimer = 0;
  public readonly comboDuration = 4.5;
  public bestCombo = 0;
  public comboEventLabel = '';

  // Anti-farming diminishing returns state for jump rewards
  private jumpStreakInWindow = 0;
  private jumpDiminishingTimer = 0;

  // Boost-pad chaining risk bonus state
  private lastBoostPadId = '';
  private boostChainCount = 0;
  private boostChainTimer = 0;

  private readonly nearMissCooldowns = new Map<string, number>();

  public reset(): void {
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.bestCombo = 0;
    this.comboEventLabel = '';
    this.jumpStreakInWindow = 0;
    this.jumpDiminishingTimer = 0;
    this.lastBoostPadId = '';
    this.boostChainCount = 0;
    this.boostChainTimer = 0;
    this.nearMissCooldowns.clear();
  }

  public breakCombo(): void {
    this.combo = 0;
    this.comboTimer = 0;
    this.comboEventLabel = '';
    this.boostChainCount = 0;
    this.boostChainTimer = 0;
  }

  public getMultiplier(): number {
    return this.combo <= 0 ? 1 : Math.min(10, this.combo);
  }

  public getComboTimerRatio(): number {
    return this.combo > 0 ? Math.max(0, Math.min(1, this.comboTimer / this.comboDuration)) : 0;
  }

  public updateTimers(dt: number): boolean {
    let comboExpired = false;

    if (this.jumpDiminishingTimer > 0) {
      this.jumpDiminishingTimer -= dt;
      if (this.jumpDiminishingTimer <= 0) {
        this.jumpDiminishingTimer = 0;
        this.jumpStreakInWindow = 0;
      }
    }

    if (this.boostChainTimer > 0) {
      this.boostChainTimer -= dt;
      if (this.boostChainTimer <= 0) {
        this.boostChainTimer = 0;
        this.boostChainCount = 0;
        this.lastBoostPadId = '';
      }
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.breakCombo();
        comboExpired = true;
      }
    }

    this.nearMissCooldowns.forEach((remaining, key) => {
      const next = remaining - dt;
      if (next <= 0) this.nearMissCooldowns.delete(key);
      else this.nearMissCooldowns.set(key, next);
    });

    return comboExpired;
  }

  public refreshComboOnLanding(): void {
    if (this.combo > 0) {
      this.comboTimer = Math.max(this.comboTimer, this.comboDuration * 0.75);
    }
  }

  public awardJump(isDoubleJump: boolean, horizSpeed: number): ScoreAwardResult | null {
    if (!isDoubleJump && horizSpeed <= 3.2 && this.combo <= 0) {
      return null;
    }
    const basePoints = isDoubleJump ? 150 : 100;
    const scale = Math.pow(0.5, this.jumpStreakInWindow);
    const scaledBase = Math.floor(basePoints * scale);

    this.jumpStreakInWindow++;
    this.jumpDiminishingTimer = JUMP_DIMINISHING_WINDOW;

    if (scaledBase <= 0) {
      // Refresh timer modestly without incrementing multiplier once diminished to 0
      if (this.combo > 0) {
        this.comboEventLabel = 'DIMINISHED HOP';
      }
      return null;
    }

    const label = isDoubleJump
      ? 'DOUBLE JUMP'
      : this.combo > 0
        ? 'CONSECUTIVE JUMP'
        : 'AIR JUMP';

    return this.awardCombo(scaledBase, label, 0x38bdf8, false);
  }

  public awardBoostPad(padId: string): ScoreAwardResult {
    if (this.boostChainTimer > 0 && this.lastBoostPadId !== '' && this.lastBoostPadId !== padId) {
      this.boostChainCount++;
    } else if (this.lastBoostPadId !== padId || this.boostChainTimer <= 0) {
      this.boostChainCount = 1;
    }
    this.lastBoostPadId = padId;
    this.boostChainTimer = BOOST_CHAIN_WINDOW;

    if (this.boostChainCount >= 2) {
      return this.awardCombo(
        150 * this.boostChainCount,
        `BOOST CHAIN x${this.boostChainCount}`,
        0x38bdf8,
        true,
      );
    }

    // First pad keeps existing combo chain warm or starts a modest surge score
    if (this.combo > 0) {
      this.comboTimer = this.comboDuration;
      const pts = 100 * this.getMultiplier();
      this.score += pts;
      return {
        pointsAdded: pts,
        combo: this.combo,
        multiplier: this.getMultiplier(),
        label: this.comboEventLabel,
        burstColor: 0x38bdf8,
        playNearMissChime: false,
      };
    }

    return this.awardCombo(100, 'BOOST SURGE', 0x38bdf8, false);
  }

  public awardDriftBoost(tier: 1 | 2 | 3): ScoreAwardResult {
    if (tier === 3) {
      return this.awardCombo(550, 'APEX DRIFT!', 0xf43f5e, true);
    }
    if (tier === 2) {
      return this.awardCombo(350, 'SUPER DRIFT', 0xfbbf24, true);
    }
    return this.awardCombo(200, 'DRIFT BOOST', 0x38bdf8, false);
  }

  public awardCombo(
    basePoints: number,
    label: string,
    burstColor: number,
    playNearMissChime: boolean,
  ): ScoreAwardResult {
    this.combo++;
    if (this.combo > this.bestCombo) {
      this.bestCombo = this.combo;
    }
    this.comboTimer = this.comboDuration;
    this.comboEventLabel = label;
    const mult = this.getMultiplier();
    const pointsAdded = basePoints * mult;
    this.score += pointsAdded;

    return {
      pointsAdded,
      combo: this.combo,
      multiplier: mult,
      label,
      burstColor,
      playNearMissChime,
    };
  }

  public checkNearMisses(
    pos: THREE.Vector3,
    playerRadius: number,
    playerHeight: number,
    horizSpeed: number,
    invulnActive: boolean,
    collidedThisFrame: boolean,
    hazards: HazardEntity[],
    staticColliders: AabbCollider[],
    crates: PushCrate[],
  ): ScoreAwardResult | null {
    if (collidedThisFrame || invulnActive || horizSpeed < 5.8) {
      return null;
    }

    // 1. Sentinel Drones & Rotating Sweepers (primary risk reward)
    for (let i = 0; i < hazards.length; i++) {
      const hz = hazards[i];
      if (hz.hitCooldown > 0 || this.nearMissCooldowns.has(hz.id)) continue;

      if (hz.type === 'drone') {
        const dx = pos.x - hz.position.x;
        const dz = pos.z - hz.position.z;
        const dy = pos.y + 0.8 - (hz.position.y + 1.0);
        const dSq = dx * dx + dz * dz + dy * dy;
        const hitR = hz.radius + playerRadius;
        const nearR = hitR + 1.85;
        if (dSq >= hitR * hitR && dSq <= nearR * nearR) {
          this.nearMissCooldowns.set(hz.id, 2.2);
          return this.awardCombo(250, 'DRONE NEAR MISS', 0x38bdf8, true);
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
        const dSq = distX * distX + distZ * distZ;
        const hitR = 0.45 + playerRadius;
        const nearR = hitR + 1.65;
        if (dy > -0.6 && dy < 2.2 && dSq >= hitR * hitR && dSq <= nearR * nearR) {
          this.nearMissCooldowns.set(hz.id, 2.2);
          return this.awardCombo(300, 'SWEEPER NEAR MISS', 0xfbbf24, true);
        }
      }
    }

    if (horizSpeed < 8.0) return null;

    // 2. Track pillars
    for (let i = 0; i < staticColliders.length; i++) {
      const col = staticColliders[i];
      if (col.tag !== 'pillar' || this.nearMissCooldowns.has(col.id)) continue;
      if (pos.y + playerHeight < col.minY - 0.3 || pos.y > col.maxY + 0.5) continue;

      const closestX = THREE.MathUtils.clamp(pos.x, col.minX, col.maxX);
      const closestZ = THREE.MathUtils.clamp(pos.z, col.minZ, col.maxZ);
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const dSq = dx * dx + dz * dz;
      const minR = playerRadius + 0.05;
      const nearR = playerRadius + 1.35;
      if (dSq >= minR * minR && dSq <= nearR * nearR) {
        this.nearMissCooldowns.set(col.id, 2.4);
        return this.awardCombo(200, 'PILLAR NEAR MISS', 0x38bdf8, true);
      }
    }

    // 3. Pushable crates
    for (let i = 0; i < crates.length; i++) {
      const crate = crates[i];
      const col = crate.collider;
      if (this.nearMissCooldowns.has(crate.id)) continue;
      if (pos.y + playerHeight < col.minY - 0.2 || pos.y > col.maxY + 0.6) continue;

      const closestX = THREE.MathUtils.clamp(pos.x, col.minX, col.maxX);
      const closestZ = THREE.MathUtils.clamp(pos.z, col.minZ, col.maxZ);
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const dSq = dx * dx + dz * dz;
      const minR = playerRadius + 0.08;
      const nearR = playerRadius + 1.25;
      if (dSq >= minR * minR && dSq <= nearR * nearR) {
        this.nearMissCooldowns.set(crate.id, 2.4);
        return this.awardCombo(180, 'CRATE NEAR MISS', 0x38bdf8, true);
      }
    }

    return null;
  }
}
