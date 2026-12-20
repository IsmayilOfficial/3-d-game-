import { GhostFrame, LeaderboardEntry, SubmitLapPayload, TrackId } from '../game/types';

export interface LeaderboardFetchResult {
  entries: LeaderboardEntry[];
  source: 'server' | 'fallback';
}

export interface LeaderboardSubmitResult {
  entry: LeaderboardEntry;
  entries: LeaderboardEntry[];
  rank: number;
  madeTop10: boolean;
  source: 'server' | 'fallback';
}

const FALLBACK_STORAGE_KEY_PREFIX = 'apex_strider_global_leaderboard_fallback';
const UNICODE_NAME_DISALLOWED = /[^\p{L}\p{N} ._-]/gu;

function getFallbackStorageKey(trackId: TrackId): string {
  return trackId === 'canyon'
    ? FALLBACK_STORAGE_KEY_PREFIX
    : `${FALLBACK_STORAGE_KEY_PREFIX}_${trackId}`;
}

const DEFAULT_FALLBACK_ENTRIES: LeaderboardEntry[] = [
  {
    id: 'fb-1',
    playerName: 'K. TAKAHASHI',
    lapTime: 18.42,
    weather: 'clear',
    bestCombo: 9,
    score: 8450,
    recordedAt: '2026-11-12T10:15:00.000Z',
  },
  {
    id: 'fb-2',
    playerName: 'N. ROSSI',
    lapTime: 19.18,
    weather: 'rain',
    bestCombo: 8,
    score: 7920,
    recordedAt: '2026-11-14T14:30:00.000Z',
  },
  {
    id: 'fb-3',
    playerName: 'M. VANCE',
    lapTime: 20.04,
    weather: 'clear',
    bestCombo: 7,
    score: 7180,
    recordedAt: '2026-11-15T09:05:00.000Z',
  },
  {
    id: 'fb-4',
    playerName: 'S. LINDQVIST',
    lapTime: 21.37,
    weather: 'fog',
    bestCombo: 6,
    score: 6540,
    recordedAt: '2026-11-16T18:45:00.000Z',
  },
  {
    id: 'fb-5',
    playerName: 'A. BENNETT',
    lapTime: 22.85,
    weather: 'clear',
    bestCombo: 6,
    score: 6100,
    recordedAt: '2026-11-18T11:20:00.000Z',
  },
  {
    id: 'fb-6',
    playerName: 'D. KOWALSKI',
    lapTime: 24.12,
    weather: 'rain',
    bestCombo: 5,
    score: 5420,
    recordedAt: '2026-11-20T16:10:00.000Z',
  },
  {
    id: 'fb-7',
    playerName: 'R. MENDEZ',
    lapTime: 25.96,
    weather: 'fog',
    bestCombo: 4,
    score: 4890,
    recordedAt: '2026-11-22T20:00:00.000Z',
  },
  {
    id: 'fb-8',
    playerName: 'E. CHEN',
    lapTime: 27.64,
    weather: 'clear',
    bestCombo: 4,
    score: 4310,
    recordedAt: '2026-11-25T08:40:00.000Z',
  },
];

const DEFAULT_OBSIDIAN_FALLBACK_ENTRIES: LeaderboardEntry[] = [
  {
    id: 'obs-fb-1',
    playerName: 'V. MOROZOV',
    lapTime: 20.14,
    weather: 'sunset',
    bestCombo: 8,
    score: 8820,
    recordedAt: '2026-12-01T17:20:00.000Z',
    trackId: 'obsidian_ridge',
  },
  {
    id: 'obs-fb-2',
    playerName: 'H. SATO',
    lapTime: 21.05,
    weather: 'clear',
    bestCombo: 7,
    score: 7940,
    recordedAt: '2026-12-02T12:10:00.000Z',
    trackId: 'obsidian_ridge',
  },
  {
    id: 'obs-fb-3',
    playerName: 'L. FERREIRA',
    lapTime: 22.38,
    weather: 'rain',
    bestCombo: 7,
    score: 7260,
    recordedAt: '2026-12-04T09:40:00.000Z',
    trackId: 'obsidian_ridge',
  },
  {
    id: 'obs-fb-4',
    playerName: 'T. ALVAREZ',
    lapTime: 24.19,
    weather: 'fog',
    bestCombo: 6,
    score: 6410,
    recordedAt: '2026-12-05T19:05:00.000Z',
    trackId: 'obsidian_ridge',
  },
  {
    id: 'obs-fb-5',
    playerName: 'K. NOVAK',
    lapTime: 25.84,
    weather: 'sunset',
    bestCombo: 5,
    score: 5790,
    recordedAt: '2026-12-06T16:30:00.000Z',
    trackId: 'obsidian_ridge',
  },
  {
    id: 'obs-fb-6',
    playerName: 'J. PARK',
    lapTime: 27.62,
    weather: 'clear',
    bestCombo: 4,
    score: 4980,
    recordedAt: '2026-12-07T08:15:00.000Z',
    trackId: 'obsidian_ridge',
  },
];

function sortEntries(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  return [...entries].sort((a, b) => {
    if (a.lapTime !== b.lapTime) return a.lapTime - b.lapTime;
    return b.score - a.score;
  });
}

function readFallbackEntries(trackId: TrackId): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(getFallbackStorageKey(trackId));
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        return sortEntries(parsed as LeaderboardEntry[]);
      }
    }
  } catch {
    // Ignore storage access errors
  }
  const seed =
    trackId === 'obsidian_ridge' ? DEFAULT_OBSIDIAN_FALLBACK_ENTRIES : DEFAULT_FALLBACK_ENTRIES;
  return sortEntries(seed);
}

function writeFallbackEntries(trackId: TrackId, entries: LeaderboardEntry[]): void {
  try {
    localStorage.setItem(getFallbackStorageKey(trackId), JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function compactGhostFrames(frames?: GhostFrame[]): GhostFrame[] | undefined {
  if (!Array.isArray(frames) || frames.length === 0) return undefined;
  return frames.map((f) => ({
    t: round3(f.t),
    x: round3(f.x),
    y: round3(f.y),
    z: round3(f.z),
    yaw: round3(f.yaw),
    pitch: round3(f.pitch),
    roll: round3(f.roll),
    steer: round3(f.steer),
    wheelSpin: round3(f.wheelSpin),
  }));
}

export function sanitizeCallsign(name: string): string {
  return name.replace(UNICODE_NAME_DISALLOWED, '').trim().slice(0, 18);
}

export async function fetchGlobalLeaderboard(
  trackId: TrackId = 'canyon',
): Promise<LeaderboardFetchResult> {
  try {
    const res = await fetch(`/api/leaderboard?trackId=${encodeURIComponent(trackId)}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = (await res.json()) as { entries?: LeaderboardEntry[] };
    if (!Array.isArray(data.entries)) {
      throw new Error('Malformed leaderboard response');
    }
    return {
      entries: data.entries.slice(0, 10),
      source: 'server',
    };
  } catch {
    return {
      entries: readFallbackEntries(trackId).slice(0, 10),
      source: 'fallback',
    };
  }
}

export async function submitLapResult(
  payload: SubmitLapPayload,
): Promise<LeaderboardSubmitResult> {
  const sanitizedName = sanitizeCallsign(payload.playerName);

  if (sanitizedName.length < 2) {
    throw new Error('Driver callsign must be 2 to 18 characters.');
  }

  try {
    const res = await fetch('/api/leaderboard', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        ...payload,
        playerName: sanitizedName,
        ghostFrames: compactGhostFrames(payload.ghostFrames),
      }),
    });

    const data = (await res.json()) as {
      error?: string;
      entry?: LeaderboardEntry;
      entries?: LeaderboardEntry[];
      rank?: number;
      madeTop10?: boolean;
    };

    if (!res.ok) {
      throw new Error(data.error || `Submission failed (HTTP ${res.status})`);
    }
    if (!data.entry || !Array.isArray(data.entries)) {
      throw new Error('Invalid leaderboard submission response.');
    }

    return {
      entry: data.entry,
      entries: data.entries.slice(0, 10),
      rank: typeof data.rank === 'number' ? data.rank : 1,
      madeTop10: Boolean(data.madeTop10),
      source: 'server',
    };
  } catch (err) {
    if (err instanceof TypeError || (err instanceof Error && err.message.includes('Failed to fetch'))) {
      const targetTrack: TrackId = payload.trackId === 'obsidian_ridge' ? 'obsidian_ridge' : 'canyon';
      const current = readFallbackEntries(targetTrack);
      const entry: LeaderboardEntry = {
        id: `local-${Date.now()}`,
        playerName: sanitizedName,
        lapTime: Math.round(payload.lapTime * 100) / 100,
        weather: payload.weather,
        bestCombo: payload.bestCombo,
        score: payload.score,
        recordedAt: new Date().toISOString(),
        trackId: targetTrack,
      };
      const sorted = sortEntries([...current, entry]).slice(0, 50);
      writeFallbackEntries(targetTrack, sorted);
      const rank = sorted.findIndex((item) => item.id === entry.id) + 1;
      return {
        entry,
        entries: sorted.slice(0, 10),
        rank,
        madeTop10: rank <= 10,
        source: 'fallback',
      };
    }
    throw err;
  }
}
