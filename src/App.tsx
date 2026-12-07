import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ArrowLeft,
  Camera,
  CloudFog,
  CloudRain,
  Download,
  Eye,
  EyeOff,
  Film,
  Gauge,
  Ghost,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Sun,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { LeaderboardModal } from './components/LeaderboardModal';
import { Minimap } from './components/Minimap';
import { SettingsModal } from './components/SettingsModal';
import { Speedometer } from './components/Speedometer';
import { StriderGameEngine } from './game/engine';
import { HudEmitter } from './game/hudEmitter';
import {
  formatKeyCodeLabel,
  GameSettings,
  loadSettings,
  saveSettings,
} from './game/settings';
import { ReplayCameraPreset } from './game/types';

function formatTime(seconds: number): string {
  const totalCs = Math.max(0, Math.round(seconds * 100));
  const mins = Math.floor(totalCs / 6000);
  const secs = Math.floor((totalCs % 6000) / 100);
  const hundredths = totalCs % 100;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(
    hundredths,
  ).padStart(2, '0')}`;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<StriderGameEngine | null>(null);
  const hudEmitter = useMemo(() => new HudEmitter(), []);

  const hud = useSyncExternalStore(hudEmitter.subscribe, hudEmitter.getSnapshot);
  const staticHud = useSyncExternalStore(hudEmitter.subscribe, hudEmitter.getStaticData);

  const [initError, setInitError] = useState<string | null>(null);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [replayHudHidden, setReplayHudHidden] = useState(false);
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [lastSubmittedLap, setLastSubmittedLap] = useState<number | null>(null);

  useEffect(() => {
    if (hud.phase !== 'replay') {
      setReplayHudHidden(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.code === 'KeyH') {
        setReplayHudHidden((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hud.phase]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    try {
      const engine = new StriderGameEngine(container, hudEmitter);
      engineRef.current = engine;
      setSettings(engine.getSettings());
      setInitError(null);

      return () => {
        engine.dispose();
        engineRef.current = null;
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to initialize 3D WebGL context.';
      setInitError(message);
      return undefined;
    }
  }, [hudEmitter]);

  const handleSettingsChange = (next: GameSettings) => {
    setSettings(next);
    if (engineRef.current) {
      engineRef.current.updateSettings(next);
    } else {
      saveSettings(next);
    }
  };

  const sprintKeyLabel = formatKeyCodeLabel(settings.keybindings.sprint);
  const dashKeyLabel = formatKeyCodeLabel(settings.keybindings.dash);
  const jumpKeyLabel = formatKeyCodeLabel(settings.keybindings.jump);
  const respawnKeyLabel = formatKeyCodeLabel(settings.keybindings.respawn);
  const ghostKeyLabel = formatKeyCodeLabel(settings.keybindings.ghost);
  const camKeyLabel = formatKeyCodeLabel(settings.keybindings.cameraMode);

  const submittableLapTime = (() => {
    const candidate = hud.bestRunLapTime ?? hud.bestLapTime;
    if (candidate === null) return null;
    if (lastSubmittedLap !== null && Math.abs(lastSubmittedLap - candidate) < 0.005) {
      return null;
    }
    return candidate;
  })();

  const submittableGhostFrames = engineRef.current?.getSubmittableGhostFrames();

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#9dd5f3] font-sans text-slate-100 select-none">
      {/* Isolated WebGL Viewport Container */}
      <div ref={mountRef} className="absolute inset-0" />

      {initError && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/90 p-6">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 text-center shadow-2xl">
            <h2 className="text-lg font-bold text-white">3D Renderer Unavailable</h2>
            <p className="mt-2 text-xs text-slate-300">{initError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400"
            >
              Reload App
            </button>
          </div>
        </div>
      )}

      {/* TITLE SCREEN OVERLAY */}
      {!initError && hud.phase === 'title' && (
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-6 sm:p-10">
          <div className="flex items-center justify-between">
            <div className="rounded-lg border border-slate-900/20 bg-slate-950/85 px-3 py-1.5 text-xs font-semibold tracking-wider text-sky-300 uppercase">
              3D Stunt Car &amp; Collision Circuit
            </div>
            <div className="pointer-events-auto flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                aria-label="Open settings"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-950/88 text-slate-200 transition-colors hover:border-sky-400 hover:text-sky-300"
              >
                <Settings className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.toggleMute()}
                aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-950/88 text-slate-200 transition-colors hover:border-sky-400 hover:text-sky-300"
              >
                {hud.muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
              </button>
            </div>
          </div>

          <div className="my-auto flex max-w-xl flex-col items-start gap-5">
            <svg
              viewBox="0 0 540 128"
              className="w-full max-w-[480px] drop-shadow-[0_6px_18px_rgba(15,23,42,0.55)]"
              role="img"
              aria-label="APEX STRIDER 3D"
            >
              <defs>
                <linearGradient id="apexGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#f8fafc" />
                  <stop offset="55%" stopColor="#e2e8f0" />
                  <stop offset="100%" stopColor="#38bdf8" />
                </linearGradient>
                <linearGradient id="emberGrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#f59e0b" />
                  <stop offset="100%" stopColor="#f97316" />
                </linearGradient>
              </defs>
              <polygon points="12,96 42,20 76,20 46,96" fill="url(#emberGrad)" />
              <polygon points="54,96 76,42 98,42 76,96" fill="#38bdf8" />
              <text
                x="114"
                y="62"
                fill="url(#apexGrad)"
                fontFamily="system-ui, -apple-system, sans-serif"
                fontWeight="900"
                fontStyle="italic"
                fontSize="50"
                letterSpacing="2"
              >
                APEX STRIDER
              </text>
              <rect x="116" y="76" width="290" height="4" rx="2" fill="url(#emberGrad)" />
              <text
                x="116"
                y="102"
                fill="#0f172a"
                fontFamily="system-ui, -apple-system, sans-serif"
                fontWeight="800"
                fontSize="16"
                letterSpacing="4.5"
              >
                CANYON SKYWAY TRIALS · 3D
              </text>
            </svg>

            <div className="pointer-events-auto flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => engineRef.current?.startGame()}
                className="flex items-center gap-2.5 rounded-xl bg-amber-500 px-7 py-3.5 text-base font-extrabold tracking-wide text-slate-950 shadow-lg transition-transform hover:scale-[1.03] hover:bg-amber-400 active:scale-[0.98]"
              >
                <Play className="h-5 w-5 fill-slate-950" />
                START RUN
              </button>
              <button
                type="button"
                onClick={() => setLeaderboardOpen(true)}
                className="flex items-center gap-2 rounded-xl border border-slate-700/85 bg-slate-950/90 px-5 py-3.5 text-sm font-extrabold tracking-wide text-slate-100 shadow-lg transition-colors hover:border-sky-400 hover:text-sky-300"
              >
                <Trophy className="h-4 w-4 text-amber-400" />
                GLOBAL TOP 10
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="flex items-center gap-2 rounded-xl border border-slate-700/85 bg-slate-950/90 px-4 py-3.5 text-sm font-extrabold tracking-wide text-slate-200 shadow-lg transition-colors hover:border-sky-400 hover:text-sky-300"
              >
                <Settings className="h-4 w-4 text-sky-300" />
                SETTINGS
              </button>
            </div>

            {(hud.bestTime !== null || hud.bestLapTime !== null) && (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-700/70 bg-slate-950/88 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-amber-300 tabular-nums">
                {hud.bestTime !== null && <span>BEST SUMMIT TIME: {formatTime(hud.bestTime)}</span>}
                {hud.bestTime !== null && hud.bestLapTime !== null && (
                  <span className="text-slate-600" aria-hidden="true">·</span>
                )}
                {hud.bestLapTime !== null && (
                  <span className="text-sky-300">GHOST BEST LAP: {formatTime(hud.bestLapTime)}</span>
                )}
              </div>
            )}
          </div>

          <div className="flex justify-center">
            <div className="rounded-lg border border-slate-800/80 bg-slate-950/88 px-4 py-2 text-center text-xs font-medium tracking-wide text-slate-200">
              WASD / Arrows Drive &nbsp;·&nbsp; {sprintKeyLabel} Sprint &nbsp;·&nbsp; {dashKeyLabel} Nitro Dash &nbsp;·&nbsp; {jumpKeyLabel} Jump (Double Jump) &nbsp;·&nbsp; Drag / Q-E Camera &nbsp;·&nbsp; Esc Pause
            </div>
          </div>
        </div>
      )}

      {/* ACTIVE GAMEPLAY & COUNTDOWN PERIMETER HUD */}
      {(hud.phase === 'playing' || hud.phase === 'countdown') && (
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4 sm:p-5">
          {/* Top Perimeter Row */}
          <div className="flex items-start justify-between gap-4">
            {/* Top-Left: Integrity + Sector / Checkpoints */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-3 rounded-xl border border-slate-700/80 bg-slate-950/88 px-3.5 py-2">
                <div
                  className="flex items-center gap-1.5"
                  aria-label={`Integrity ${hud.health} of ${staticHud.maxHealth}`}
                >
                  {Array.from({ length: staticHud.maxHealth }).map((_, idx) => {
                    const active = idx < hud.health;
                    return (
                      <svg key={idx} viewBox="0 0 24 24" className="h-5 w-5">
                        <polygon
                          points="12,2 21,6.5 21,15.5 12,22 3,15.5 3,6.5"
                          fill={active ? '#f97316' : '#1e293b'}
                          stroke={active ? '#fdba74' : '#475569'}
                          strokeWidth="1.8"
                        />
                      </svg>
                    );
                  })}
                </div>
                <div className="h-4 w-px bg-slate-700" />
                <div className="text-xs font-bold tracking-wider text-sky-300 tabular-nums">
                  GATE {hud.checkpointIndex}/{staticHud.totalCheckpoints}
                </div>
                <div className="h-4 w-px bg-slate-700" />
                <div className="text-xs font-bold tracking-wider text-emerald-300 tabular-nums">
                  CIRCUITS {hud.circuitsCompleted}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="w-fit rounded-lg border border-slate-800/80 bg-slate-950/82 px-3 py-1 text-[11px] font-bold tracking-widest text-amber-300 uppercase">
                  {hud.sectorName}
                </div>
                <div
                  className={`flex w-fit items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold tracking-wider uppercase ${
                    hud.weather === 'rain'
                      ? 'border-sky-400/50 bg-slate-950/88 text-sky-300'
                      : hud.weather === 'fog'
                        ? 'border-slate-400/50 bg-slate-950/88 text-slate-200'
                        : 'border-slate-800/80 bg-slate-950/82 text-slate-300'
                  }`}
                >
                  {hud.weather === 'rain' ? (
                    <>
                      <CloudRain className="h-3.5 w-3.5 text-sky-300" />
                      <span>LIGHT RAIN · WET GRIP</span>
                    </>
                  ) : hud.weather === 'fog' ? (
                    <>
                      <CloudFog className="h-3.5 w-3.5 text-slate-200" />
                      <span>CANYON FOG · DAMP GRIP</span>
                    </>
                  ) : (
                    <>
                      <Sun className="h-3.5 w-3.5 text-amber-300" />
                      <span>CLEAR SKY</span>
                    </>
                  )}
                </div>
                {hud.bestLapTime !== null && (
                  <div className="w-fit rounded-lg border border-slate-800/80 bg-slate-950/82 px-3 py-1 text-[11px] font-bold tracking-wider text-sky-300 tabular-nums uppercase">
                    BEST LAP {formatTime(hud.bestLapTime)}
                    {hud.ghostEnabled ? ' · GHOST ON' : ' · GHOST OFF'}
                  </div>
                )}
              </div>

              {hud.combo > 0 && (
                <div className="w-fit rounded-xl border border-amber-500/50 bg-slate-950/90 px-3.5 py-2 shadow-lg tabular-nums">
                  <div className="flex items-baseline gap-2.5">
                    <span
                      className={`text-2xl leading-none font-black tracking-tight ${
                        hud.comboMultiplier >= 5
                          ? 'text-orange-400'
                          : hud.comboMultiplier >= 3
                            ? 'text-amber-300'
                            : 'text-sky-300'
                      }`}
                    >
                      {hud.comboMultiplier}x
                    </span>
                    <div className="flex flex-col">
                      <span className="text-[10px] font-extrabold tracking-wider text-amber-300 uppercase">
                        {hud.comboEventLabel || 'COMBO CHAIN'}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-400">
                        {hud.combo} STUNT{hud.combo === 1 ? '' : 'S'}
                      </span>
                    </div>
                  </div>
                  <div className="mt-1.5 h-1.5 w-36 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full transition-all duration-75"
                      style={{
                        width: `${Math.round(hud.comboTimerRatio * 100)}%`,
                        backgroundColor: hud.comboMultiplier >= 5 ? '#f97316' : '#f59e0b',
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Top-Right: Timer, Current Lap, Orbs, Utility Buttons & Canvas Mini-Map */}
            <div className="flex flex-col items-end gap-2">
              <div className="flex items-start gap-2.5">
                <div className="flex items-center gap-4 rounded-xl border border-slate-700/80 bg-slate-950/88 px-4 py-2 tabular-nums">
                  <div className="flex flex-col items-end">
                    <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                      Time
                    </span>
                    <span className="text-base font-extrabold text-slate-100">
                      {formatTime(hud.elapsedTime)}
                    </span>
                  </div>
                  <div className="h-6 w-px bg-slate-800" />
                  <div className="flex flex-col items-end">
                    <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                      Current Lap
                    </span>
                    <span className="text-base font-extrabold text-emerald-400">
                      {hud.currentLap}/{staticHud.totalLaps}
                    </span>
                  </div>
                  <div className="h-6 w-px bg-slate-800" />
                  <div className="flex flex-col items-end">
                    <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                      Cores
                    </span>
                    <span className="text-base font-extrabold text-amber-400">
                      {hud.orbsCollected}/{staticHud.totalOrbs}
                    </span>
                  </div>
                  <div className="h-6 w-px bg-slate-800" />
                  <div className="flex flex-col items-end">
                    <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                      Score
                    </span>
                    <span className="text-base font-extrabold text-sky-300">
                      {hud.score.toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="pointer-events-auto flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleGhost()}
                    title={`Toggle Ghost Replay (${ghostKeyLabel})`}
                    aria-label={hud.ghostEnabled ? 'Hide ghost replay' : 'Show ghost replay'}
                    className={`flex h-10 w-10 items-center justify-center rounded-xl border bg-slate-950/88 transition-colors ${
                      hud.ghostEnabled && hud.ghostAvailable
                        ? 'border-sky-400/80 text-sky-300 hover:border-sky-300'
                        : hud.ghostEnabled
                          ? 'border-slate-700/80 text-slate-200 hover:border-sky-400 hover:text-sky-300'
                          : 'border-slate-800 text-slate-500 hover:border-slate-600 hover:text-slate-300'
                    }`}
                  >
                    <Ghost className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleCameraMode()}
                    title={`Toggle Camera Mode (${camKeyLabel})`}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-950/88 text-slate-200 transition-colors hover:border-sky-400 hover:text-sky-300"
                  >
                    <Camera className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleMute()}
                    aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-950/88 text-slate-200 transition-colors hover:border-sky-400 hover:text-sky-300"
                  >
                    {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    aria-label="Open settings"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-950/88 text-slate-200 transition-colors hover:border-sky-400 hover:text-sky-300"
                  >
                    <Settings className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.pauseGame()}
                    aria-label="Pause game"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-950/88 text-slate-200 transition-colors hover:border-amber-400 hover:text-amber-300"
                  >
                    <Pause className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <Minimap staticData={staticHud} minimap={hud.minimap} />
            </div>
          </div>

          {/* Centered 3-2-1-GO Start Sequence Overlay */}
          {(hud.phase === 'countdown' || hud.goBannerActive) && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-700/80 bg-slate-950/88 px-10 py-6 shadow-2xl">
                {hud.phase === 'countdown' && (
                  <>
                    <div className="flex items-center gap-2.5" aria-hidden="true">
                      {[3, 2, 1].map((light) => {
                        const lit = (hud.countdownValue ?? 0) <= light;
                        return (
                          <span
                            key={light}
                            className={`h-3.5 w-3.5 rounded-full border ${
                              lit
                                ? 'border-amber-300 bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.75)]'
                                : 'border-slate-700 bg-slate-800'
                            }`}
                          />
                        );
                      })}
                    </div>
                    <div
                      className="text-6xl leading-none font-black tracking-tight text-amber-400 tabular-nums"
                      role="status"
                      aria-live="assertive"
                    >
                      {hud.countdownValue}
                    </div>
                    <div className="text-xs font-bold tracking-widest text-slate-300 uppercase">
                      Hold Position · Controls Armed on GO
                    </div>
                  </>
                )}
                {hud.goBannerActive && hud.phase === 'playing' && (
                  <div
                    className="text-6xl leading-none font-black tracking-tight text-emerald-400"
                    role="status"
                    aria-live="assertive"
                  >
                    GO!
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Bottom Perimeter: Nitro Bar, Controls Hint & Canvas Speedometer */}
          <div className="flex items-end justify-between gap-4">
            <div className="hidden w-[128px] shrink-0 md:block" />
            <div className="flex items-center gap-3 rounded-xl border border-slate-700/80 bg-slate-950/88 px-4 py-2">
              <span className="text-[11px] font-bold tracking-wider text-sky-300 uppercase">
                Nitro ({dashKeyLabel})
              </span>
              <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full transition-all duration-75"
                  style={{
                    width: `${Math.round((1 - hud.dashCooldownRatio) * 100)}%`,
                    backgroundColor: hud.dashCooldownRatio <= 0.01 ? '#38bdf8' : '#f59e0b',
                  }}
                />
              </div>
              <span className="hidden text-[11px] font-semibold text-slate-400 sm:inline">
                {sprintKeyLabel} Sprint &nbsp;·&nbsp; {respawnKeyLabel} Respawn &nbsp;·&nbsp; {ghostKeyLabel} Ghost &nbsp;·&nbsp; {camKeyLabel} Cam ({hud.cameraMode === 'chase' ? 'Manual' : 'Auto'}) &nbsp;·&nbsp; Esc Pause
              </span>
            </div>
            <Speedometer speed={hud.speed} reduceMotion={settings.reduceMotion} />
          </div>
        </div>
      )}

      {/* PAUSE / VICTORY / GAMEOVER MODAL */}
      {(hud.phase === 'paused' || hud.phase === 'victory' || hud.phase === 'gameover') && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-700/90 bg-slate-950/96 p-7 shadow-2xl">
            <div className="mb-5">
              <div className="text-xs font-bold tracking-widest text-amber-400 uppercase">
                {hud.phase === 'paused'
                  ? 'Simulation Paused'
                  : hud.phase === 'victory'
                    ? 'Circuit Complete'
                    : 'Integrity Depleted'}
              </div>
              <h2 className="mt-1 text-3xl font-black tracking-tight text-white">
                {hud.phase === 'paused'
                  ? 'RUN PAUSED'
                  : hud.phase === 'victory'
                    ? 'SUMMIT REACHED'
                    : 'SYSTEM CRASH'}
              </h2>
            </div>

            <div className="mb-4 grid grid-cols-4 gap-2 rounded-xl border border-slate-800 bg-slate-900/90 p-3.5 text-center tabular-nums">
              <div>
                <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                  Time
                </div>
                <div className="mt-0.5 text-base font-bold text-white">
                  {formatTime(hud.elapsedTime)}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                  Current Lap
                </div>
                <div className="mt-0.5 text-base font-bold text-emerald-400">
                  {hud.currentLap}/{staticHud.totalLaps}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                  Score
                </div>
                <div className="mt-0.5 text-base font-bold text-sky-400">
                  {hud.score.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                  Max Combo
                </div>
                <div className="mt-0.5 text-base font-bold text-amber-400">
                  {hud.bestCombo > 0 ? `${Math.min(10, hud.bestCombo)}x` : '—'}
                </div>
              </div>
            </div>

            {(hud.bestTime !== null || hud.bestLapTime !== null) && (
              <div className="mb-5 flex flex-col gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-center text-xs font-bold tracking-wide text-amber-300 tabular-nums">
                {hud.bestTime !== null && <div>PERSONAL BEST CIRCUIT: {formatTime(hud.bestTime)}</div>}
                {hud.bestLapTime !== null && (
                  <div className="text-sky-300">BEST LAP (GHOST): {formatTime(hud.bestLapTime)}</div>
                )}
              </div>
            )}

            <div className="flex flex-col gap-2.5">
              {hud.phase === 'paused' && (
                <button
                  type="button"
                  onClick={() => engineRef.current?.resumeGame()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 text-sm font-extrabold tracking-wide text-slate-950 hover:bg-amber-400"
                >
                  <Play className="h-4 w-4 fill-slate-950" />
                  RESUME RUN
                </button>
              )}

              <button
                type="button"
                onClick={() => engineRef.current?.startGame()}
                className={`flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-extrabold tracking-wide ${
                  hud.phase === 'paused'
                    ? 'border border-slate-700 bg-slate-900 text-slate-200 hover:border-sky-400'
                    : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                }`}
              >
                <RotateCcw className="h-4 w-4" />
                {hud.phase === 'paused' ? 'RESTART CIRCUIT' : 'PLAY AGAIN'}
              </button>

              {(hud.phase === 'victory' || hud.phase === 'gameover') && hud.replayAvailable && (
                <button
                  type="button"
                  onClick={() => engineRef.current?.startReplay()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-sky-400/75 bg-sky-500/15 py-3 text-sm font-extrabold tracking-wide text-sky-200 transition-colors hover:border-sky-300 hover:bg-sky-500/25 hover:text-white"
                >
                  <Film className="h-4 w-4 text-sky-300" />
                  WATCH CINEMATIC REPLAY
                </button>
              )}

              <button
                type="button"
                onClick={() => setLeaderboardOpen(true)}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900/90 py-3 text-sm font-extrabold tracking-wide text-sky-300 hover:border-sky-400 hover:text-sky-200"
              >
                <Trophy className="h-4 w-4 text-amber-400" />
                GLOBAL TOP 10 LEADERBOARD
              </button>

              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900/90 py-3 text-sm font-extrabold tracking-wide text-slate-200 hover:border-sky-400 hover:text-sky-200"
              >
                <Settings className="h-4 w-4 text-sky-300" />
                SETTINGS
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CINEMATIC REPLAY HUD OVERLAY (completely hidden in Photo Mode) */}
      {!initError && hud.phase === 'replay' && !hud.replayPhotoMode && (
        <div
          data-testid="replay-hud"
          className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4 sm:p-5"
        >
          {/* Top Perimeter Broadcast Header */}
          <div className="flex items-start justify-between gap-4">
            {!replayHudHidden ? (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-950/88 px-3.5 py-2">
                <Film className="h-4 w-4 text-sky-300" />
                <span className="text-xs font-extrabold tracking-widest text-white uppercase">
                  CINEMATIC REPLAY
                </span>
                <span className="h-3.5 w-px bg-slate-700" />
                <span className="text-[11px] font-bold tracking-wider text-amber-300 uppercase">
                  {hud.replayCameraPreset === 'auto'
                    ? 'AUTO DIRECTOR'
                    : hud.replayCameraPreset === 'trackside'
                      ? 'TRACKSIDE CAM'
                      : hud.replayCameraPreset === 'helicopter'
                        ? 'HELICOPTER CAM'
                        : hud.replayCameraPreset === 'hood'
                          ? 'HOOD CAM'
                          : 'CHASE CAM'}
                </span>
                <span className="h-3.5 w-px bg-slate-700" />
                <span className="text-[11px] font-bold text-sky-300 tabular-nums">
                  {hud.speed} KM/H
                </span>
                {hud.replaySpeed === 0.25 && (
                  <>
                    <span className="h-3.5 w-px bg-slate-700" />
                    <span className="text-[11px] font-extrabold tracking-wider text-amber-300 uppercase">
                      SLOW-MO 0.25x
                    </span>
                  </>
                )}
              </div>
            ) : (
              <div />
            )}

            <div className="pointer-events-auto flex items-center gap-2">
              <button
                type="button"
                onClick={() => engineRef.current?.enterPhotoMode()}
                aria-label="Photo Mode"
                title="Enter Photo Mode (Pause & Hide HUD)"
                className="flex items-center gap-1.5 rounded-xl border border-sky-400/70 bg-slate-950/88 px-3 py-2 text-xs font-extrabold tracking-wide text-sky-200 transition-colors hover:border-sky-300 hover:bg-sky-500/15 hover:text-white"
              >
                <Camera className="h-4 w-4 text-sky-300" />
                <span>PHOTO MODE</span>
              </button>

              <button
                type="button"
                onClick={() => setReplayHudHidden((prev) => !prev)}
                aria-label={replayHudHidden ? 'Show replay controls' : 'Hide replay controls'}
                title="Toggle Cinema HUD (H)"
                className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950/88 px-3 py-2 text-xs font-bold tracking-wide text-slate-200 transition-colors hover:border-sky-400 hover:text-sky-300"
              >
                {replayHudHidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                <span className="hidden sm:inline">{replayHudHidden ? 'SHOW HUD' : 'CINEMA VIEW'}</span>
              </button>

              <button
                type="button"
                onClick={() => engineRef.current?.toggleMute()}
                aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-950/88 text-slate-200 transition-colors hover:border-sky-400 hover:text-sky-300"
              >
                {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={() => engineRef.current?.exitReplay()}
                className="flex items-center gap-1.5 rounded-xl border border-amber-400/70 bg-slate-950/92 px-3.5 py-2 text-xs font-extrabold tracking-wide text-amber-300 transition-colors hover:border-amber-300 hover:bg-amber-500/15 hover:text-amber-200"
              >
                <ArrowLeft className="h-4 w-4" />
                BACK TO RESULTS
              </button>
            </div>
          </div>

          {/* Collapsible Bottom Transport Dock */}
          {!replayHudHidden && (
            <div className="flex items-end justify-between gap-4">
              <div className="hidden w-[112px] shrink-0 md:block" />

              <div className="pointer-events-auto mx-auto flex w-full max-w-[780px] flex-col gap-2.5 rounded-2xl border border-slate-700/85 bg-slate-950/92 px-4 py-3 shadow-2xl">
                {/* Timeline Scrubber */}
                <div className="flex items-center gap-3 tabular-nums">
                  <span className="w-16 text-xs font-bold text-sky-300">
                    {formatTime(hud.replayTime)}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0.1, hud.replayDuration)}
                    step={0.05}
                    value={Math.min(hud.replayTime, Math.max(0.1, hud.replayDuration))}
                    onChange={(e) => engineRef.current?.seekReplay(parseFloat(e.target.value))}
                    aria-label="Replay timeline scrubber"
                    className="h-1.5 flex-1 cursor-pointer accent-amber-400"
                  />
                  <span className="w-16 text-right text-xs font-bold text-slate-400">
                    {formatTime(hud.replayDuration)}
                  </span>
                </div>

                {/* Transport Buttons & Camera Angles */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => engineRef.current?.toggleReplayPause()}
                      aria-label={hud.replayPaused ? 'Play replay' : 'Pause replay'}
                      className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-extrabold tracking-wide text-slate-950 hover:bg-amber-400"
                    >
                      {hud.replayPaused ? (
                        <>
                          <Play className="h-3.5 w-3.5 fill-slate-950" />
                          PLAY
                        </>
                      ) : (
                        <>
                          <Pause className="h-3.5 w-3.5 fill-slate-950" />
                          PAUSE
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => engineRef.current?.restartReplay()}
                      aria-label="Restart replay from beginning"
                      className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:border-sky-400 hover:text-sky-300"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      REWIND
                    </button>

                    <div className="ml-1 flex items-center rounded-lg border border-slate-800 bg-slate-900/90 p-0.5">
                      {[0.5, 1, 2].map((spd) => (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => engineRef.current?.setReplaySpeed(spd)}
                          className={`rounded-md px-2 py-1 text-[11px] font-extrabold tabular-nums transition-colors ${
                            hud.replaySpeed === spd
                              ? 'bg-sky-500 text-slate-950'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {spd}x
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => engineRef.current?.toggleReplaySlowMo()}
                      aria-pressed={hud.replaySpeed === 0.25}
                      aria-label="Toggle Slow-Mo 0.25x"
                      title="Toggle 0.25x Slow-Mo highlight playback"
                      className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-extrabold tracking-wide uppercase transition-colors ${
                        hud.replaySpeed === 0.25
                          ? 'border-amber-400 bg-amber-500 text-slate-950'
                          : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-400 hover:text-amber-300'
                      }`}
                    >
                      <Gauge className="h-3.5 w-3.5" />
                      <span>SLOW-MO</span>
                      <span className="tabular-nums opacity-85">0.25x</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        { id: 'auto', label: 'Auto' },
                        { id: 'chase', label: 'Chase' },
                        { id: 'trackside', label: 'Trackside' },
                        { id: 'helicopter', label: 'Chopper' },
                        { id: 'hood', label: 'Hood' },
                      ] as { id: ReplayCameraPreset; label: string }[]
                    ).map((cam) => (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => engineRef.current?.setReplayCameraPreset(cam.id)}
                        className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold tracking-wide uppercase transition-colors ${
                          hud.replayCameraPreset === cam.id
                            ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                            : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-600 hover:text-white'
                        }`}
                      >
                        {cam.id === 'auto' && <Camera className="h-3 w-3" />}
                        {cam.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="hidden md:block">
                <Speedometer speed={hud.speed} reduceMotion={settings.reduceMotion} />
              </div>
            </div>
          )}
        </div>
      )}

      {/* PHOTO MODE SHUTTER BAR (HUD hidden; canvas.toDataURL captures pure 3D WebGL frame) */}
      {!initError && hud.phase === 'replay' && hud.replayPhotoMode && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center px-4">
          <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-950/88 px-3 py-2 shadow-xl">
            <button
              type="button"
              onClick={() => engineRef.current?.captureScreenshot()}
              aria-label="Capture screenshot"
              className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-extrabold tracking-wide text-slate-950 hover:bg-amber-400"
            >
              <Download className="h-3.5 w-3.5" />
              CAPTURE SCREENSHOT
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.exitPhotoMode()}
              aria-label="Exit Photo Mode"
              className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:border-sky-400 hover:text-sky-300"
            >
              <X className="h-3.5 w-3.5" />
              EXIT
            </button>
          </div>
        </div>
      )}

      <LeaderboardModal
        isOpen={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
        submittableLapTime={submittableLapTime}
        ghostFrames={submittableGhostFrames}
        weather={hud.weather}
        bestCombo={hud.bestCombo}
        score={hud.score}
        onSubmitted={(lapTime) => setLastSubmittedLap(lapTime)}
      />

      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onChange={handleSettingsChange}
      />
    </div>
  );
}
