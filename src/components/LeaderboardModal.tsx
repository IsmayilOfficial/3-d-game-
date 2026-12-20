import { FormEvent, useCallback, useEffect, useState } from 'react';
import { CloudFog, CloudRain, RefreshCw, Sun, Sunset, Trophy, X } from 'lucide-react';
import { TRACK_DEFINITIONS, TRACK_ORDER } from '../game/tracks';
import { GhostFrame, LeaderboardEntry, TrackId, WeatherType } from '../game/types';
import { fetchGlobalLeaderboard, submitLapResult } from '../services/leaderboardApi';

interface LeaderboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  submittableLapTime: number | null;
  ghostFrames?: GhostFrame[];
  weather: WeatherType;
  trackId?: TrackId;
  bestCombo: number;
  score: number;
  onSubmitted?: (lapTime: number) => void;
}

const CALLSIGN_KEY = 'apex_strider_driver_callsign';

function formatLapTime(seconds: number): string {
  const totalCs = Math.max(0, Math.round(seconds * 100));
  const mins = Math.floor(totalCs / 6000);
  const secs = Math.floor((totalCs % 6000) / 100);
  const hundredths = totalCs % 100;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(
    hundredths,
  ).padStart(2, '0')}`;
}

function WeatherCell({ weather }: { weather: WeatherType }) {
  if (weather === 'rain') {
    return (
      <span className="inline-flex items-center gap-1 text-sky-300">
        <CloudRain className="h-3.5 w-3.5" />
        <span>Rain</span>
      </span>
    );
  }
  if (weather === 'fog') {
    return (
      <span className="inline-flex items-center gap-1 text-slate-300">
        <CloudFog className="h-3.5 w-3.5" />
        <span>Fog</span>
      </span>
    );
  }
  if (weather === 'sunset') {
    return (
      <span className="inline-flex items-center gap-1 text-orange-300">
        <Sunset className="h-3.5 w-3.5" />
        <span>Sunset</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-amber-300">
      <Sun className="h-3.5 w-3.5" />
      <span>Clear</span>
    </span>
  );
}

export function LeaderboardModal({
  isOpen,
  onClose,
  submittableLapTime,
  ghostFrames,
  weather,
  trackId,
  bestCombo,
  score,
  onSubmitted,
}: LeaderboardModalProps) {
  const activeTrackId: TrackId = trackId === 'obsidian_ridge' ? 'obsidian_ridge' : 'canyon';
  const [selectedTrack, setSelectedTrack] = useState<TrackId>(activeTrackId);
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [callsign, setCallsign] = useState(() => {
    try {
      return localStorage.getItem(CALLSIGN_KEY) || 'APEX DRIVER';
    } catch {
      return 'APEX DRIVER';
    }
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<{
    message: string;
    highlightId: string | null;
    isError: boolean;
  } | null>(null);

  const loadLeaderboard = useCallback(async (targetTrack: TrackId) => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchGlobalLeaderboard(targetTrack);
      setEntries(result.entries);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load global leaderboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedTrack(activeTrackId);
    setSubmitStatus(null);
  }, [isOpen, activeTrackId]);

  useEffect(() => {
    if (!isOpen) return;
    void loadLeaderboard(selectedTrack);
  }, [isOpen, selectedTrack, loadLeaderboard]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittableLapTime === null || submitting) return;

    setSubmitting(true);
    setSubmitStatus(null);
    try {
      const trimmed = callsign.trim();
      try {
        localStorage.setItem(CALLSIGN_KEY, trimmed);
      } catch {
        // Ignore storage errors
      }
      const res = await submitLapResult({
        playerName: trimmed,
        lapTime: submittableLapTime,
        weather,
        trackId: activeTrackId,
        bestCombo,
        score,
        ghostFrames,
      });
      setEntries(res.entries);
      setSubmitStatus({
        message: res.madeTop10
          ? `Ranked #${res.rank} on ${TRACK_DEFINITIONS[activeTrackId].name} Top 10`
          : `Lap recorded at #${res.rank} on ${TRACK_DEFINITIONS[activeTrackId].name}`,
        highlightId: res.entry.id,
        isError: false,
      });
      onSubmitted?.(submittableLapTime);
    } catch (err) {
      setSubmitStatus({
        message: err instanceof Error ? err.message : 'Failed to submit lap time.',
        highlightId: null,
        isError: true,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leaderboard-title"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-slate-700/90 bg-slate-950/98 p-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-400">
              <Trophy className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold tracking-widest text-amber-400 uppercase">
                Global Time Trials
              </div>
              <h2 id="leaderboard-title" className="text-xl font-black tracking-tight text-white">
                TOP 10 FASTEST LAPS
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadLeaderboard(selectedTrack)}
              disabled={loading}
              aria-label="Refresh leaderboard"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-200 transition-colors hover:border-sky-400 hover:text-sky-300 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close leaderboard"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-200 transition-colors hover:border-amber-400 hover:text-amber-300"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Circuit Tabs */}
        <div
          role="tablist"
          aria-label="Circuit leaderboard tabs"
          className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 p-1"
        >
          {TRACK_ORDER.map((id) => {
            const active = selectedTrack === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setSubmitStatus(null);
                  setSelectedTrack(id);
                }}
                className={`rounded-lg px-3 py-2 text-xs font-extrabold tracking-wide uppercase transition-colors ${
                  active
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {TRACK_DEFINITIONS[id].name}
              </button>
            );
          })}
        </div>

        {/* Submit Fastest Lap Bar (shown when a valid completed lap matches the viewed circuit) */}
        {submittableLapTime !== null && selectedTrack === activeTrackId && (
          <form
            onSubmit={handleSubmit}
            className="mt-4 flex flex-col gap-3 rounded-xl border border-sky-500/35 bg-slate-900/90 p-3.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-baseline gap-2.5 tabular-nums">
              <span className="text-xs font-bold tracking-wider text-sky-300 uppercase">
                Your Best Lap
              </span>
              <span className="text-lg font-black text-white">{formatLapTime(submittableLapTime)}</span>
              <span className="text-xs text-slate-400">·</span>
              <span className="text-xs font-semibold text-amber-300">
                {bestCombo > 0 ? `${Math.min(10, bestCombo)}x Max Combo` : 'Clean Run'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={callsign}
                onChange={(e) => setCallsign(e.target.value)}
                maxLength={18}
                placeholder="Driver Callsign"
                aria-label="Driver Callsign"
                className="w-40 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm font-semibold text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={submitting || callsign.trim().length < 2}
                className="rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-extrabold tracking-wide text-slate-950 uppercase transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {submitting ? 'Submitting...' : 'Submit Lap'}
              </button>
            </div>
          </form>
        )}

        {submitStatus && (
          <div
            className={`mt-3 rounded-lg border px-3.5 py-2 text-xs font-bold ${
              submitStatus.isError
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
            }`}
          >
            {submitStatus.message}
          </div>
        )}

        {/* Standings Table */}
        <div className="mt-4 overflow-hidden rounded-xl border border-slate-800 bg-slate-900/60">
          {loading && entries.length === 0 ? (
            <div className="py-12 text-center text-sm font-medium text-slate-400">
              Loading global lap standings...
            </div>
          ) : error ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <p className="text-sm font-medium text-rose-300">{error}</p>
              <button
                type="button"
                onClick={() => void loadLeaderboard(selectedTrack)}
                className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-1.5 text-xs font-bold text-slate-200 hover:border-sky-400"
              >
                Retry
              </button>
            </div>
          ) : entries.length === 0 ? (
            <div className="py-12 text-center text-sm font-medium text-slate-400">
              No global lap times recorded yet. Complete a lap to claim #1.
            </div>
          ) : (
            <div className="max-h-[420px] overflow-y-auto">
              <table className="w-full border-collapse text-left text-xs tabular-nums">
                <thead className="sticky top-0 border-b border-slate-800 bg-slate-950 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Pos</th>
                    <th className="px-3 py-2.5">Driver</th>
                    <th className="px-3 py-2.5">Lap Time</th>
                    <th className="px-3 py-2.5">Weather</th>
                    <th className="px-3 py-2.5 text-right">Combo</th>
                    <th className="px-4 py-2.5 text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {entries.slice(0, 10).map((entry, idx) => {
                    const rank = idx + 1;
                    const isHighlighted = submitStatus?.highlightId === entry.id;
                    const rankColor =
                      rank === 1
                        ? 'text-amber-300'
                        : rank === 2
                          ? 'text-slate-200'
                          : rank === 3
                            ? 'text-orange-400'
                            : 'text-slate-400';

                    return (
                      <tr
                        key={entry.id}
                        className={
                          isHighlighted
                            ? 'bg-sky-500/15 font-semibold text-white'
                            : 'text-slate-200 hover:bg-slate-800/40'
                        }
                      >
                        <td className={`px-4 py-2.5 font-black ${rankColor}`}>#{rank}</td>
                        <td className="px-3 py-2.5 font-bold tracking-wide text-white">
                          {entry.playerName}
                        </td>
                        <td className="px-3 py-2.5 font-extrabold text-emerald-300">
                          {formatLapTime(entry.lapTime)}
                        </td>
                        <td className="px-3 py-2.5">
                          <WeatherCell weather={entry.weather} />
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold text-amber-300">
                          {entry.bestCombo > 0 ? `${Math.min(10, entry.bestCombo)}x` : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold text-sky-300">
                          {entry.score.toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between text-[11px] text-slate-400">
          <span>
            {TRACK_DEFINITIONS[selectedTrack].name} Top 10 single-lap times across all weather conditions.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-1.5 text-xs font-bold text-slate-200 hover:border-sky-400 whitespace-nowrap shrink-0"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
