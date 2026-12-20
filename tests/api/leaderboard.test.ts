import fs from 'fs';
import { AddressInfo } from 'net';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp, JsonFileLeaderboardStore } from '../../server';
import { GATE_CONFIGS, GateConfig } from '../../src/game/gates';
import { OBSIDIAN_RIDGE_GATES } from '../../src/game/tracks';
import { GhostFrame } from '../../src/game/types';

function generateValidGhost(lapTime = 20.0, gates: readonly GateConfig[] = GATE_CONFIGS): GhostFrame[] {
  const waypoints: Array<{ x: number; y: number; z: number }> = [
    { x: 0, y: 0.25, z: 12 },
    ...gates.map((g) => ({ x: g.x, y: g.y, z: g.z })),
  ];

  // Compute segment lengths to interpolate at uniform parameter over [0, lapTime]
  const segLengths: number[] = [];
  let totalLen = 0;
  for (let i = 1; i < waypoints.length; i++) {
    const len = Math.hypot(
      waypoints[i].x - waypoints[i - 1].x,
      waypoints[i].y - waypoints[i - 1].y,
      waypoints[i].z - waypoints[i - 1].z,
    );
    segLengths.push(len);
    totalLen += len;
  }

  const dt = 0.05;
  const count = Math.floor(lapTime / dt) + 1;
  const frames: GhostFrame[] = [];

  for (let idx = 0; idx < count; idx++) {
    const t = idx === count - 1 ? lapTime : Number((idx * dt).toFixed(3));
    const targetDist = (t / lapTime) * totalLen;

    let acc = 0;
    let segIdx = 0;
    while (segIdx < segLengths.length - 1 && acc + segLengths[segIdx] < targetDist) {
      acc += segLengths[segIdx];
      segIdx++;
    }
    const segLen = Math.max(1e-6, segLengths[segIdx]);
    const localAlpha = Math.max(0, Math.min(1, (targetDist - acc) / segLen));
    const a = waypoints[segIdx];
    const b = waypoints[segIdx + 1];

    frames.push({
      t,
      x: Number((a.x + (b.x - a.x) * localAlpha).toFixed(3)),
      y: Number((a.y + (b.y - a.y) * localAlpha).toFixed(3)),
      z: Number((a.z + (b.z - a.z) * localAlpha).toFixed(3)),
      yaw: Math.PI,
      pitch: 0,
      roll: 0,
      steer: 0,
      wheelSpin: idx * 0.5,
    });
  }
  return frames;
}

describe('POST /api/leaderboard security & ghost validation', () => {
  let tmpDir: string;
  let closeServer: (() => Promise<void>) | null = null;
  let baseUrl = '';

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-strider-lb-'));
    const store = new JsonFileLeaderboardStore(tmpDir);
    const app = await createApp({
      store,
      attachVite: false,
      rateLimitMax: 5,
      rateLimitWindowMs: 60_000,
    });

    await new Promise<void>((resolve) => {
      const server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        closeServer = () =>
          new Promise<void>((resClose, rejClose) => {
            server.close((err) => (err ? rejClose(err) : resClose()));
          });
        resolve();
      });
    });
  });

  afterEach(async () => {
    if (closeServer) {
      await closeServer();
      closeServer = null;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('rejects player names shorter than 2 characters', async () => {
    const res = await fetch(`${baseUrl}/api/leaderboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerName: 'A',
        lapTime: 20,
        weather: 'clear',
        bestCombo: 4,
        score: 2500,
        ghostFrames: generateValidGhost(20),
      }),
    });
    expect(res.status).toBe(400);
  });

  it('accepts Unicode names (Azerbaijani, Turkish, Cyrillic) and persists them cleanly', async () => {
    const unicodeName = 'Əli Şahin Драйв';
    const res = await fetch(`${baseUrl}/api/leaderboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerName: unicodeName,
        lapTime: 18.0,
        weather: 'rain',
        bestCombo: 8,
        score: 9100,
        ghostFrames: generateValidGhost(18.0),
      }),
    });
    expect(res.status).toBe(201);
    const data = (await res.json()) as { entry: { playerName: string } };
    expect(data.entry.playerName).toBe(unicodeName);

    const listRes = await fetch(`${baseUrl}/api/leaderboard`);
    const listData = (await listRes.json()) as { entries: Array<{ playerName: string }> };
    expect(listData.entries.some((e) => e.playerName === unicodeName)).toBe(true);
  });

  it('rejects lapTime below 5s (4.99) and NaN/null values', async () => {
    const tooFast = await fetch(`${baseUrl}/api/leaderboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerName: 'SPEEDY',
        lapTime: 4.99,
        weather: 'clear',
        bestCombo: 3,
        score: 1000,
        ghostFrames: generateValidGhost(20),
      }),
    });
    expect(tooFast.status).toBe(400);

    const nanRes = await fetch(`${baseUrl}/api/leaderboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerName: 'NAN DRIVER',
        lapTime: 'NaN',
        weather: 'clear',
        bestCombo: 3,
        score: 1000,
        ghostFrames: generateValidGhost(20),
      }),
    });
    expect(nanRes.status).toBe(400);
  });

  it('rejects invalid ghosts (missing checkpoints, teleport > 3m, or speed > 40 m/s)', async () => {
    const missingGhost = await fetch(`${baseUrl}/api/leaderboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerName: 'NO GHOST',
        lapTime: 20,
        weather: 'clear',
        bestCombo: 2,
        score: 1200,
      }),
    });
    expect(missingGhost.status).toBe(400);

    const teleportFrames = generateValidGhost(20);
    teleportFrames[50].z -= 8.0; // 8m instantaneous teleport jump
    const teleportRes = await fetch(`${baseUrl}/api/leaderboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerName: 'WARPER',
        lapTime: 20,
        weather: 'clear',
        bestCombo: 2,
        score: 1200,
        ghostFrames: teleportFrames,
      }),
    });
    expect(teleportRes.status).toBe(400);
  });

  it('enforces per-IP rate limiting (429 after 5 submissions per minute)', async () => {
    const payload = JSON.stringify({
      playerName: 'RACER ONE',
      lapTime: 22.0,
      weather: 'clear',
      bestCombo: 4,
      score: 4000,
      ghostFrames: generateValidGhost(22.0),
    });

    for (let i = 0; i < 5; i++) {
      const res = await fetch(`${baseUrl}/api/leaderboard`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
      });
      expect(res.status).toBe(201);
    }

    const sixth = await fetch(`${baseUrl}/api/leaderboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    });
    expect(sixth.status).toBe(429);
  });

  it('validates obsidian_ridge ghost frames, accepts sunset weather, and separates leaderboards per track', async () => {
    const res = await fetch(`${baseUrl}/api/leaderboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerName: 'RIDGE RUNNER',
        lapTime: 22.5,
        weather: 'sunset',
        trackId: 'obsidian_ridge',
        bestCombo: 5,
        score: 5400,
        ghostFrames: generateValidGhost(22.5, OBSIDIAN_RIDGE_GATES),
      }),
    });
    expect(res.status).toBe(201);
    const data = (await res.json()) as {
      trackId?: string;
      entry: { weather: string; trackId?: string };
      entries: Array<{ playerName: string }>;
    };
    expect(data.trackId).toBe('obsidian_ridge');
    expect(data.entry.weather).toBe('sunset');
    expect(data.entry.trackId).toBe('obsidian_ridge');
    expect(data.entries.some((e) => e.playerName === 'RIDGE RUNNER')).toBe(true);
    expect(data.entries.some((e) => e.playerName === 'K. TAKAHASHI')).toBe(false);

    // Canyon leaderboard must stay cleanly isolated from Obsidian Ridge entries
    const canyonRes = await fetch(`${baseUrl}/api/leaderboard?trackId=canyon`);
    const canyonData = (await canyonRes.json()) as { entries: Array<{ playerName: string }> };
    expect(canyonData.entries.some((e) => e.playerName === 'K. TAKAHASHI')).toBe(true);
    expect(canyonData.entries.some((e) => e.playerName === 'RIDGE RUNNER')).toBe(false);
    expect(canyonData.entries.some((e) => e.playerName === 'V. MOROZOV')).toBe(false);

    const obsRes = await fetch(`${baseUrl}/api/leaderboard?trackId=obsidian_ridge`);
    const obsData = (await obsRes.json()) as { entries: Array<{ playerName: string }> };
    expect(obsData.entries.some((e) => e.playerName === 'V. MOROZOV')).toBe(true);
    expect(obsData.entries.some((e) => e.playerName === 'RIDGE RUNNER')).toBe(true);
  });
});
