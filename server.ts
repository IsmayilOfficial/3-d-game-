import express, { Express, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GATE_CONFIGS } from './src/game/gates';
import { getTrackDefinition, isValidTrackId } from './src/game/tracks';
import { GhostFrame, TrackId, WeatherType } from './src/game/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface StoredLeaderboardEntry {
  id: string;
  playerName: string;
  lapTime: number;
  weather: WeatherType;
  bestCombo: number;
  score: number;
  recordedAt: string;
  trackId?: TrackId;
}

export interface LeaderboardStore {
  getAll(): StoredLeaderboardEntry[];
  replaceAll(entries: StoredLeaderboardEntry[]): void;
}

const UNICODE_NAME_DISALLOWED = /[^\p{L}\p{N} ._-]/gu;
const GHOST_SAMPLE_HZ = 20;
const MAX_GHOST_JUMP_METERS = 3.0;
const MAX_GHOST_HORIZ_SPEED = 40.0;

export const SEED_ENTRIES: StoredLeaderboardEntry[] = [
  {
    id: 'seed-1',
    playerName: 'K. TAKAHASHI',
    lapTime: 18.42,
    weather: 'clear',
    bestCombo: 9,
    score: 8450,
    recordedAt: '2026-11-12T10:15:00.000Z',
    trackId: 'canyon',
  },
  {
    id: 'seed-2',
    playerName: 'N. ROSSI',
    lapTime: 19.18,
    weather: 'rain',
    bestCombo: 8,
    score: 7920,
    recordedAt: '2026-11-14T14:30:00.000Z',
    trackId: 'canyon',
  },
  {
    id: 'seed-3',
    playerName: 'M. VANCE',
    lapTime: 20.04,
    weather: 'clear',
    bestCombo: 7,
    score: 7180,
    recordedAt: '2026-11-15T09:05:00.000Z',
    trackId: 'canyon',
  },
  {
    id: 'seed-4',
    playerName: 'S. LINDQVIST',
    lapTime: 21.37,
    weather: 'fog',
    bestCombo: 6,
    score: 6540,
    recordedAt: '2026-11-16T18:45:00.000Z',
    trackId: 'canyon',
  },
  {
    id: 'seed-5',
    playerName: 'A. BENNETT',
    lapTime: 22.85,
    weather: 'clear',
    bestCombo: 6,
    score: 6100,
    recordedAt: '2026-11-18T11:20:00.000Z',
    trackId: 'canyon',
  },
  {
    id: 'seed-6',
    playerName: 'D. KOWALSKI',
    lapTime: 24.12,
    weather: 'rain',
    bestCombo: 5,
    score: 5420,
    recordedAt: '2026-11-20T16:10:00.000Z',
    trackId: 'canyon',
  },
  {
    id: 'seed-7',
    playerName: 'R. MENDEZ',
    lapTime: 25.96,
    weather: 'fog',
    bestCombo: 4,
    score: 4890,
    recordedAt: '2026-11-22T20:00:00.000Z',
    trackId: 'canyon',
  },
  {
    id: 'seed-8',
    playerName: 'E. CHEN',
    lapTime: 27.64,
    weather: 'clear',
    bestCombo: 4,
    score: 4310,
    recordedAt: '2026-11-25T08:40:00.000Z',
    trackId: 'canyon',
  },
];

export const OBSIDIAN_SEED_ENTRIES: StoredLeaderboardEntry[] = [
  {
    id: 'obs-seed-1',
    playerName: 'V. MOROZOV',
    lapTime: 20.14,
    weather: 'sunset',
    bestCombo: 8,
    score: 8820,
    recordedAt: '2026-12-01T17:20:00.000Z',
    trackId: 'obsidian_ridge',
  },
  {
    id: 'obs-seed-2',
    playerName: 'H. SATO',
    lapTime: 21.05,
    weather: 'clear',
    bestCombo: 7,
    score: 7940,
    recordedAt: '2026-12-02T12:10:00.000Z',
    trackId: 'obsidian_ridge',
  },
  {
    id: 'obs-seed-3',
    playerName: 'L. FERREIRA',
    lapTime: 22.38,
    weather: 'rain',
    bestCombo: 7,
    score: 7260,
    recordedAt: '2026-12-04T09:40:00.000Z',
    trackId: 'obsidian_ridge',
  },
  {
    id: 'obs-seed-4',
    playerName: 'T. ALVAREZ',
    lapTime: 24.19,
    weather: 'fog',
    bestCombo: 6,
    score: 6410,
    recordedAt: '2026-12-05T19:05:00.000Z',
    trackId: 'obsidian_ridge',
  },
  {
    id: 'obs-seed-5',
    playerName: 'K. NOVAK',
    lapTime: 25.84,
    weather: 'sunset',
    bestCombo: 5,
    score: 5790,
    recordedAt: '2026-12-06T16:30:00.000Z',
    trackId: 'obsidian_ridge',
  },
  {
    id: 'obs-seed-6',
    playerName: 'J. PARK',
    lapTime: 27.62,
    weather: 'clear',
    bestCombo: 4,
    score: 4980,
    recordedAt: '2026-12-07T08:15:00.000Z',
    trackId: 'obsidian_ridge',
  },
];

function getEntryTrackId(entry: StoredLeaderboardEntry): TrackId {
  return entry.trackId === 'obsidian_ridge' ? 'obsidian_ridge' : 'canyon';
}

function sortEntries(list: StoredLeaderboardEntry[]): StoredLeaderboardEntry[] {
  return [...list].sort((a, b) => {
    if (a.lapTime !== b.lapTime) return a.lapTime - b.lapTime;
    return b.score - a.score;
  });
}

export class JsonFileLeaderboardStore implements LeaderboardStore {
  private readonly filePath: string;
  private cache: StoredLeaderboardEntry[];

  constructor(dataDir: string = process.env.DATA_DIR || './data') {
    const resolvedDir = path.resolve(dataDir);
    this.filePath = path.join(resolvedDir, 'leaderboard.json');
    this.cache = this.loadFromDisk();
  }

  private loadFromDisk(): StoredLeaderboardEntry[] {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed) && parsed.length > 0) {
          const loaded = (parsed as StoredLeaderboardEntry[]).map((e) => ({
            ...e,
            trackId: getEntryTrackId(e),
          }));
          const hasObsidian = loaded.some((e) => getEntryTrackId(e) === 'obsidian_ridge');
          if (!hasObsidian) {
            const upgraded = sortEntries([...loaded, ...OBSIDIAN_SEED_ENTRIES]);
            this.writeToDisk(upgraded);
            return upgraded;
          }
          return sortEntries(loaded);
        }
      }
    } catch {
      // Fallback to seed data if store is unreadable
    }
    const seeded = sortEntries([...SEED_ENTRIES, ...OBSIDIAN_SEED_ENTRIES]);
    this.writeToDisk(seeded);
    return seeded;
  }

  private writeToDisk(entries: StoredLeaderboardEntry[]): void {
    try {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(entries, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.filePath);
    } catch {
      // Ignore transient fs errors in read-only environments
    }
  }

  public getAll(): StoredLeaderboardEntry[] {
    return this.cache;
  }

  public replaceAll(entries: StoredLeaderboardEntry[]): void {
    this.cache = sortEntries(entries);
    this.writeToDisk(this.cache);
  }
}

export interface GhostValidationResult {
  valid: boolean;
  error?: string;
}

function segmentPassesGateXZ(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  gx: number,
  gz: number,
  radius: number,
): boolean {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  let t = 0;
  if (lenSq > 1e-8) {
    t = ((gx - ax) * vx + (gz - az) * vz) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const cx = ax + vx * t;
  const cz = az + vz * t;
  const dx = cx - gx;
  const dz = cz - gz;
  const allowedR = radius + 0.75;
  return dx * dx + dz * dz <= allowedR * allowedR;
}

export function validateGhostTelemetry(
  rawFrames: unknown,
  lapTime: number,
  trackId: TrackId = 'canyon',
): GhostValidationResult {
  const gates = getTrackDefinition(trackId).gates ?? GATE_CONFIGS;
  if (!Array.isArray(rawFrames) || rawFrames.length < 2) {
    return { valid: false, error: 'Lap telemetry ghost frames are required.' };
  }
  if (rawFrames.length > 15000) {
    return { valid: false, error: 'Ghost telemetry exceeds maximum frame limit.' };
  }

  const expectedFrames = Math.max(2, lapTime * GHOST_SAMPLE_HZ + 1);
  const minAllowedFrames = Math.floor(expectedFrames * 0.95);
  const maxAllowedFrames = Math.ceil(expectedFrames * 1.05);
  if (rawFrames.length < minAllowedFrames || rawFrames.length > maxAllowedFrames) {
    return {
      valid: false,
      error: `Ghost frame count (${rawFrames.length}) inconsistent with lap time (${lapTime.toFixed(2)}s).`,
    };
  }

  const frames: GhostFrame[] = [];
  for (let i = 0; i < rawFrames.length; i++) {
    const item = rawFrames[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') {
      return { valid: false, error: `Malformed ghost frame at index ${i}.` };
    }
    const t = Number(item.t);
    const x = Number(item.x);
    const y = Number(item.y);
    const z = Number(item.z);
    if (!Number.isFinite(t) || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      return { valid: false, error: `Non-finite coordinates in ghost frame ${i}.` };
    }
    frames.push({
      t,
      x,
      y,
      z,
      yaw: Number(item.yaw) || 0,
      pitch: Number(item.pitch) || 0,
      roll: Number(item.roll) || 0,
      steer: Number(item.steer) || 0,
      wheelSpin: Number(item.wheelSpin) || 0,
    });
  }

  const lastT = frames[frames.length - 1].t;
  if (Math.abs(lastT - lapTime) > Math.max(0.25, lapTime * 0.05)) {
    return {
      valid: false,
      error: 'Ghost telemetry duration does not match submitted lap time.',
    };
  }

  let nextCheckpoint = 0;
  const checkGateAt = (prev: GhostFrame, curr: GhostFrame) => {
    while (nextCheckpoint < gates.length) {
      const gate = gates[nextCheckpoint];
      const avgY = (prev.y + curr.y) * 0.5;
      if (
        Math.abs(avgY - gate.y) <= 5.0 &&
        segmentPassesGateXZ(prev.x, prev.z, curr.x, curr.z, gate.x, gate.z, gate.radius)
      ) {
        nextCheckpoint++;
      } else {
        break;
      }
    }
  };

  checkGateAt(frames[0], frames[0]);

  for (let i = 1; i < frames.length; i++) {
    const prev = frames[i - 1];
    const curr = frames[i];
    const dt = curr.t - prev.t;
    if (dt < -1e-4) {
      return { valid: false, error: 'Ghost frame timestamps must be monotonic.' };
    }

    const dx = curr.x - prev.x;
    const dy = curr.y - prev.y;
    const dz = curr.z - prev.z;
    const dist3D = Math.hypot(dx, dy, dz);
    if (dist3D > MAX_GHOST_JUMP_METERS) {
      return {
        valid: false,
        error: `Invalid position jump (${dist3D.toFixed(2)}m) detected between ghost frames.`,
      };
    }

    const horizDist = Math.hypot(dx, dz);
    if (dt > 1e-4) {
      const horizSpeed = horizDist / dt;
      if (horizSpeed > MAX_GHOST_HORIZ_SPEED) {
        return {
          valid: false,
          error: `Max horizontal speed exceeded (${horizSpeed.toFixed(1)} m/s > ${MAX_GHOST_HORIZ_SPEED} m/s).`,
        };
      }
    } else if (horizDist > 0.05) {
      return { valid: false, error: 'Zero-dt displacement detected in ghost telemetry.' };
    }

    checkGateAt(prev, curr);
  }

  if (nextCheckpoint < gates.length) {
    return {
      valid: false,
      error: `Ghost telemetry missed checkpoint ${nextCheckpoint + 1} of ${gates.length} in sequence.`,
    };
  }

  return { valid: true };
}

export interface CreateAppOptions {
  store?: LeaderboardStore;
  rateLimitMax?: number;
  rateLimitWindowMs?: number;
  attachVite?: boolean;
  isProd?: boolean;
}

export async function createApp(options: CreateAppOptions = {}): Promise<Express> {
  const store = options.store ?? new JsonFileLeaderboardStore();
  const rateLimitMax = options.rateLimitMax ?? 5;
  const rateLimitWindowMs = options.rateLimitWindowMs ?? 60_000;
  const attachVite = options.attachVite ?? true;
  const isProd = options.isProd ?? process.env.NODE_ENV === 'production';

  const ipSubmissions = new Map<string, number[]>();

  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, entries: store.getAll().length });
  });

  app.get('/api/leaderboard', (req: Request, res: Response) => {
    const queryTrack = req.query.trackId;
    const trackId: TrackId = isValidTrackId(queryTrack) ? queryTrack : 'canyon';
    const filtered = store.getAll().filter((e) => getEntryTrackId(e) === trackId);
    const sorted = sortEntries(filtered);
    res.json({
      trackId,
      entries: sorted.slice(0, 10),
      totalEntries: sorted.length,
    });
  });

  app.post('/api/leaderboard', (req: Request, res: Response) => {
    const clientIp = (req.ip || req.socket.remoteAddress || 'unknown').replace(/^::ffff:/, '');
    const now = Date.now();
    const recent = (ipSubmissions.get(clientIp) ?? []).filter((ts) => now - ts < rateLimitWindowMs);
    if (recent.length >= rateLimitMax) {
      const oldest = recent[0];
      const retrySec = Math.max(1, Math.ceil((rateLimitWindowMs - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({
        error: `Rate limit exceeded: max ${rateLimitMax} submissions per minute. Retry in ${retrySec}s.`,
      });
      return;
    }
    recent.push(now);
    ipSubmissions.set(clientIp, recent);

    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid request payload.' });
      return;
    }

    const rawName = typeof body.playerName === 'string' ? body.playerName : '';
    const cleanedName = rawName.replace(UNICODE_NAME_DISALLOWED, '').trim().slice(0, 18);

    if (cleanedName.length < 2) {
      res.status(400).json({ error: 'Driver callsign must be 2 to 18 characters.' });
      return;
    }

    if (typeof body.lapTime !== 'number' && typeof body.lapTime !== 'string') {
      res.status(400).json({ error: 'Lap time must be a valid number.' });
      return;
    }
    const lapTimeNum = typeof body.lapTime === 'number' ? body.lapTime : Number(body.lapTime);
    if (!Number.isFinite(lapTimeNum) || lapTimeNum < 5 || lapTimeNum > 600) {
      res.status(400).json({ error: 'Lap time must be between 5.00s and 600.00s.' });
      return;
    }

    const trackId: TrackId = isValidTrackId(body.trackId) ? body.trackId : 'canyon';

    const ghostCheck = validateGhostTelemetry(body.ghostFrames, lapTimeNum, trackId);
    if (!ghostCheck.valid) {
      res.status(400).json({ error: ghostCheck.error || 'Invalid ghost telemetry.' });
      return;
    }

    const rawWeather = body.weather;
    const weather: WeatherType =
      rawWeather === 'rain' ||
      rawWeather === 'fog' ||
      rawWeather === 'sunset' ||
      rawWeather === 'clear'
        ? rawWeather
        : 'clear';

    const bestCombo = Math.max(0, Math.min(99, Math.floor(Number(body.bestCombo) || 0)));
    const score = Math.max(0, Math.min(9999999, Math.floor(Number(body.score) || 0)));

    const newEntry: StoredLeaderboardEntry = {
      id: `lap-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      playerName: cleanedName,
      lapTime: Math.round(lapTimeNum * 100) / 100,
      weather,
      bestCombo,
      score,
      recordedAt: new Date().toISOString(),
      trackId,
    };

    const existing = store.getAll();
    const sameTrackSorted = sortEntries([
      ...existing.filter((item) => getEntryTrackId(item) === trackId),
      newEntry,
    ]).slice(0, 50);
    const otherTracks = existing.filter((item) => getEntryTrackId(item) !== trackId);
    store.replaceAll([...sameTrackSorted, ...otherTracks]);

    const rankIndex = sameTrackSorted.findIndex((item) => item.id === newEntry.id);
    const rank = rankIndex >= 0 ? rankIndex + 1 : sameTrackSorted.length + 1;

    res.status(201).json({
      trackId,
      entry: newEntry,
      entries: sameTrackSorted.slice(0, 10),
      rank,
      madeTop10: rank <= 10,
    });
  });

  if (attachVite) {
    if (isProd) {
      const distDir = path.resolve(__dirname, 'dist');
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: false,
          ws: false,
        },
        appType: 'spa',
        plugins: [
          {
            name: 'disable-vite-client-ws',
            enforce: 'post',
            transform(code, id) {
              if (
                id.endsWith('/dist/client/client.mjs') ||
                id.endsWith('\\dist\\client\\client.mjs')
              ) {
                return {
                  code: code.replace(
                    'transport.connect(createHMRHandler(handleMessage));',
                    '/* Vite WebSocket transport disabled (HMR off) */',
                  ),
                  map: null,
                };
              }
              return null;
            },
          },
        ],
      });
      app.use(vite.middlewares);
    }
  }

  return app;
}

const isEntrypoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isEntrypoint && !process.env.VITEST) {
  createApp()
    .then((app) => {
      const port = Number(process.env.PORT) || 3000;
      app.listen(port, '0.0.0.0', () => {
        console.log(`Apex Strider 3D server running on http://0.0.0.0:${port}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start Apex Strider 3D server:', err);
      process.exit(1);
    });
}
