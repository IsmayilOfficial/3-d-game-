/**
 * Deterministic Mulberry32 PRNG so gameplay runs, weather rolls, and effects are reproducible.
 */
export class SeededRng {
  private state: number;

  constructor(initialSeed = 0x41504558) {
    this.state = initialSeed >>> 0 || 1;
  }

  public setSeed(seed: number): void {
    const normalized = Math.floor(Number.isFinite(seed) ? seed : 1) >>> 0;
    this.state = normalized === 0 ? 1 : normalized;
  }

  public getState(): number {
    return this.state >>> 0;
  }

  /** Returns a pseudo-random float in [0, 1). */
  public next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  public range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }
}
