import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type WeatherCondition = 'clear' | 'rain' | 'fog';

interface StoredLeaderboardEntry {
  id: string;
  playerName: string;
  lapTime: number;
  weather: WeatherCondition;
  bestCombo: number;
  score: number;
  recordedAt: string;
}

const STORE_PATH = '/tmp/apex_strider_leaderboard_v1.json';

const SEED_ENTRIES: StoredLeaderboardEntry[] = [
  {
    id: 'seed-1',
    playerName: 'K. TAKAHASHI',
    lapTime: 18.42,
    weather: 'clear',
    bestCombo: 9,
    score: 8450,
    recordedAt: '2026-11-12T10:15:00.000Z',
  },
  {
    id: 'seed-2',
    playerName: 'N. ROSSI',
    lapTime: 19.18,
    weather: 'rain',
    bestCombo: 8,
    score: 7920,
    recordedAt: '2026-11-14T14:30:00.000Z',
  },
  {
    id: 'seed-3',
    playerName: 'M. VANCE',
    lapTime: 20.04,
    weather: 'clear',
    bestCombo: 7,
    score: 7180,
    recordedAt: '2026-11-15T09:05:00.000Z',
  },
  {
    id: 'seed-4',
    playerName: 'S. LINDQVIST',
    lapTime: 21.37,
    weather: 'fog',
    bestCombo: 6,
    score: 6540,
    recordedAt: '2026-11-16T18:45:00.000Z',
  },
  {
    id: 'seed-5',
    playerName: 'A. BENNETT',
    lapTime: 22.85,
    weather: 'clear',
    bestCombo: 6,
    score: 6100,
    recordedAt: '2026-11-18T11:20:00.000Z',
  },
  {
    id: 'seed-6',
    playerName: 'D. KOWALSKI',
    lapTime: 24.12,
    weather: 'rain',
    bestCombo: 5,
    score: 5420,
    recordedAt: '2026-11-20T16:10:00.000Z',
  },
  {
    id: 'seed-7',
    playerName: 'R. MENDEZ',
    lapTime: 25.96,
    weather: 'fog',
    bestCombo: 4,
    score: 4890,
    recordedAt: '2026-11-22T20:00:00.000Z',
  },
  {
    id: 'seed-8',
    playerName: 'E. CHEN',
    lapTime: 27.64,
    weather: 'clear',
    bestCombo: 4,
    score: 4310,
    recordedAt: '2026-11-25T08:40:00.000Z',
  },
];

function sortEntries(list: StoredLeaderboardEntry[]): StoredLeaderboardEntry[] {
  return [...list].sort((a, b) => {
    if (a.lapTime !== b.lapTime) return a.lapTime - b.lapTime;
    return b.score - a.score;
  });
}

function loadStore(): StoredLeaderboardEntry[] {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        return sortEntries(parsed as StoredLeaderboardEntry[]);
      }
    }
  } catch {
    // Fallback to seed data if store is unreadable
  }
  return sortEntries(SEED_ENTRIES);
}

function saveStore(entries: StoredLeaderboardEntry[]): void {
  try {
    fs.writeFileSync(STORE_PATH, JSON.stringify(entries, null, 2), 'utf8');
  } catch {
    // Ignore transient fs errors in read-only environments
  }
}

let leaderboardStore: StoredLeaderboardEntry[] = loadStore();

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '32kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, entries: leaderboardStore.length });
  });

  app.get('/api/leaderboard', (_req, res) => {
    const sorted = sortEntries(leaderboardStore);
    res.json({
      entries: sorted.slice(0, 10),
      totalEntries: sorted.length,
    });
  });

  app.post('/api/leaderboard', (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid request payload.' });
      return;
    }

    const rawName = typeof body.playerName === 'string' ? body.playerName : '';
    const cleanedName = rawName
      .replace(/[^a-zA-Z0-9 ._-]/g, '')
      .trim()
      .slice(0, 18);

    if (cleanedName.length < 2) {
      res.status(400).json({ error: 'Driver callsign must be 2 to 18 characters.' });
      return;
    }

    const lapTimeNum = Number(body.lapTime);
    if (!Number.isFinite(lapTimeNum) || lapTimeNum < 5 || lapTimeNum > 600) {
      res.status(400).json({ error: 'Lap time must be between 5.00s and 600.00s.' });
      return;
    }

    const rawWeather = body.weather;
    const weather: WeatherCondition =
      rawWeather === 'rain' || rawWeather === 'fog' || rawWeather === 'clear'
        ? rawWeather
        : 'clear';

    const bestCombo = Math.max(0, Math.min(99, Math.floor(Number(body.bestCombo) || 0)));
    const score = Math.max(0, Math.min(9999999, Math.floor(Number(body.score) || 0)));

    const newEntry: StoredLeaderboardEntry = {
      id: `lap-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      playerName: cleanedName.toUpperCase(),
      lapTime: Math.round(lapTimeNum * 100) / 100,
      weather,
      bestCombo,
      score,
      recordedAt: new Date().toISOString(),
    };

    const sorted = sortEntries([...leaderboardStore, newEntry]).slice(0, 50);
    leaderboardStore = sorted;
    saveStore(leaderboardStore);

    const rankIndex = sorted.findIndex((item) => item.id === newEntry.id);
    const rank = rankIndex >= 0 ? rankIndex + 1 : sorted.length + 1;

    res.status(201).json({
      entry: newEntry,
      entries: sorted.slice(0, 10),
      rank,
      madeTop10: rank <= 10,
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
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

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Apex Strider 3D server running on http://0.0.0.0:${port}`);
  });
}

void startServer();
