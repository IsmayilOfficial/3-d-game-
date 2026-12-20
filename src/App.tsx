import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  Aperture,
  ArrowLeft,
  Award,
  Camera,
  CloudFog,
  CloudRain,
  Download,
  Eye,
  EyeOff,
  Film,
  Flag,
  Gauge,
  Ghost,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Sun,
  Sunset,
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
  CAR_PAINT_PRESETS,
  CarPaintId,
  formatKeyCodeLabel,
  GameSettings,
  getCarPaintPreset,
  loadSettings,
  saveSettings,
} from './game/settings';
import { TRACK_DEFINITIONS, TRACK_ORDER } from './game/tracks';
import { MedalTier, ReplayCameraPreset, TrackId, WeatherMode } from './game/types';

const WEATHER_MODE_OPTIONS: ReadonlyArray<{ id: WeatherMode; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'clear', label: 'Clear' },
  { id: 'rain', label: 'Rain' },
  { id: 'fog', label: 'Fog' },
  { id: 'sunset', label: 'Sunset' },
];

const SPEED_LINE_RAYS = Array.from({ length: 28 }, (_, i) => {
  const angle = (i / 28) * Math.PI * 2 + (i % 2 === 0 ? 0.04 : -0.03);
  const inner = 36 + (i % 3) * 5;
  const outer = 72;
  const x1 = 50 + Math.cos(angle) * inner;
  const y1 = 50 + Math.sin(angle) * inner;
  const x2 = 50 + Math.cos(angle) * outer;
  const y2 = 50 + Math.sin(angle) * outer;
  return { id: i, x1, y1, x2, y2, width: i % 3 === 0 ? 0.48 : 0.28 };
});

function formatTime(seconds: number): string {
  const totalCs = Math.max(0, Math.round(seconds * 100));
  const mins = Math.floor(totalCs / 6000);
  const secs = Math.floor((totalCs % 6000) / 100);
  const hundredths = totalCs % 100;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(
    hundredths,
  ).padStart(2, '0')}`;
}

function formatDelta(delta: number): string {
  const sign = delta > 0.004 ? '+' : delta < -0.004 ? '-' : '';
  return `${sign}${Math.abs(delta).toFixed(2)}s`;
}

function getMedalMeta(tier: MedalTier): {
  label: string;
  badgeClass: string;
  iconClass: string;
} {
  if (tier === 'gold') {
    return {
      label: 'GOLD',
      badgeClass: 'border-amber-400/80 bg-amber-500/20 text-amber-300',
      iconClass: 'text-amber-300',
    };
  }
  if (tier === 'silver') {
    return {
      label: 'SILVER',
      badgeClass: 'border-slate-300/75 bg-slate-200/15 text-slate-100',
      iconClass: 'text-slate-200',
    };
  }
  if (tier === 'bronze') {
    return {
      label: 'BRONZE',
      badgeClass: 'border-orange-500/75 bg-orange-500/20 text-orange-300',
      iconClass: 'text-orange-300',
    };
  }
  return {
    label: 'NO MEDAL',
    badgeClass: 'border-slate-700 bg-slate-900/90 text-slate-400',
    iconClass: 'text-slate-500',
  };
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

  const handleSelectTrack = (trackId: TrackId) => {
    setSettings((prev) => ({ ...prev, trackId }));
    setLastSubmittedLap(null);
    engineRef.current?.setTrack(trackId);
  };

  const handleSelectWeatherMode = (weatherMode: WeatherMode) => {
    setSettings((prev) => ({ ...prev, weatherMode }));
    engineRef.current?.setWeatherMode(weatherMode);
  };

  const handleSelectCarPaint = (carPaint: CarPaintId) => {
    setSettings((prev) => ({ ...prev, carPaint }));
    engineRef.current?.setCarPaint(carPaint);
  };

  const activePaintPreset = getCarPaintPreset(settings.carPaint);
  const bestMedalMeta = getMedalMeta(hud.bestMedal);
  const earnedMedalMeta = getMedalMeta(
    hud.lastLapMedal !== 'none' ? hud.lastLapMedal : hud.bestMedal,
  );
  const splitBreakdown =
    hud.bestRunLapSplits.length > 0 ? hud.bestRunLapSplits : hud.currentLapSplits;

  const sprintKeyLabel = formatKeyCodeLabel(settings.keybindings.sprint);
  const dashKeyLabel = formatKeyCodeLabel(settings.keybindings.dash);
  const driftKeyLabel = formatKeyCodeLabel(settings.keybindings.drift);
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
                {staticHud.trackName.toUpperCase()} · 3D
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

            {/* Pre-Race Setup Strip: Circuit, Weather & Paint */}
            <div
              data-testid="pre-race-setup"
              className="pointer-events-auto flex w-full max-w-lg flex-col gap-3 rounded-2xl border border-slate-700/80 bg-slate-950/90 p-3.5 shadow-xl"
            >
              {/* Circuit Picker */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[10px] font-extrabold tracking-widest text-slate-400 uppercase">
                  <span className="flex items-center gap-1.5">
                    <Flag className="h-3 w-3 text-amber-400" />
                    Circuit
                  </span>
                  <span className="text-slate-300 tabular-nums">
                    G {staticHud.medalTargets.gold.toFixed(1)}s · S{' '}
                    {staticHud.medalTargets.silver.toFixed(1)}s · B{' '}
                    {staticHud.medalTargets.bronze.toFixed(1)}s
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {TRACK_ORDER.map((id) => {
                    const def = TRACK_DEFINITIONS[id];
                    const active = hud.trackId === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => handleSelectTrack(id)}
                        aria-pressed={active}
                        className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition-colors ${
                          active
                            ? 'border-amber-400 bg-amber-500/15 text-white'
                            : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-sky-400/70'
                        }`}
                      >
                        <span className="text-xs font-extrabold tracking-wide uppercase">
                          {def.name}
                        </span>
                        <span className="mt-0.5 text-[10px] font-medium text-slate-400">
                          {def.tagline}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-[1.25fr_1fr]">
                {/* Weather & Lighting Selector */}
                <div className="flex flex-col gap-1.5">
                  <span className="flex items-center gap-1.5 text-[10px] font-extrabold tracking-widest text-slate-400 uppercase">
                    <Sunset className="h-3 w-3 text-orange-400" />
                    Weather &amp; Lighting
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {WEATHER_MODE_OPTIONS.map((opt) => {
                      const active = hud.weatherMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleSelectWeatherMode(opt.id)}
                          aria-pressed={active}
                          className={`rounded-lg border px-2 py-1 text-[10px] font-extrabold tracking-wide uppercase transition-colors ${
                            active
                              ? 'border-amber-400 bg-amber-500 text-slate-950'
                              : 'border-slate-800 bg-slate-900/90 text-slate-300 hover:border-sky-400'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Car Paint Swatches */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[10px] font-extrabold tracking-widest text-slate-400 uppercase">
                    <span className="flex items-center gap-1.5">
                      <Palette className="h-3 w-3 text-sky-300" />
                      Paint
                    </span>
                    <span className="text-slate-200">{activePaintPreset.label}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {CAR_PAINT_PRESETS.map((preset) => {
                      const active = settings.carPaint === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleSelectCarPaint(preset.id)}
                          aria-label={`Paint: ${preset.label}`}
                          aria-pressed={active}
                          title={preset.label}
                          className={`h-6 w-6 rounded-full border-2 transition-transform hover:scale-110 ${
                            active
                              ? 'scale-110 border-amber-400 ring-2 ring-amber-400/50'
                              : 'border-slate-600 hover:border-slate-300'
                          }`}
                          style={{ backgroundColor: preset.css }}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {(hud.bestTime !== null || hud.bestLapTime !== null || hud.bestMedal !== 'none') && (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-700/70 bg-slate-950/88 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-amber-300 tabular-nums">
                {hud.bestMedal !== 'none' && (
                  <span
                    className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-extrabold ${bestMedalMeta.badgeClass}`}
                  >
                    <Award className={`h-3 w-3 ${bestMedalMeta.iconClass}`} />
                    {bestMedalMeta.label}
                  </span>
                )}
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
              WASD / Arrows Drive &nbsp;·&nbsp; {sprintKeyLabel} Sprint &nbsp;·&nbsp; {driftKeyLabel} Drift &nbsp;·&nbsp; {dashKeyLabel} Nitro Dash &nbsp;·&nbsp; {jumpKeyLabel} Jump (Double Jump) &nbsp;·&nbsp; Drag / Q-E Camera &nbsp;·&nbsp; Esc Pause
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
                        : hud.weather === 'sunset'
                          ? 'border-orange-400/60 bg-slate-950/88 text-orange-300'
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
                  ) : hud.weather === 'sunset' ? (
                    <>
                      <Sunset className="h-3.5 w-3.5 text-orange-300" />
                      <span>GOLDEN SUNSET · HIGH GRIP</span>
                    </>
                  ) : (
                    <>
                      <Sun className="h-3.5 w-3.5 text-amber-300" />
                      <span>CLEAR SKY</span>
                    </>
                  )}
                </div>
                <div
                  className={`flex w-fit items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold tracking-wider uppercase tabular-nums ${
                    hud.bestMedal !== 'none'
                      ? bestMedalMeta.badgeClass
                      : 'border-slate-800/80 bg-slate-950/82 text-amber-300'
                  }`}
                >
                  <Award
                    className={`h-3.5 w-3.5 ${
                      hud.bestMedal !== 'none' ? bestMedalMeta.iconClass : 'text-amber-400'
                    }`}
                  />
                  <span>
                    {hud.bestMedal === 'none'
                      ? `GOLD ${staticHud.medalTargets.gold.toFixed(1)}S`
                      : `PB ${bestMedalMeta.label}`}
                  </span>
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
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-base font-extrabold text-slate-100">
                        {formatTime(hud.elapsedTime)}
                      </span>
                      {hud.lastSplitDelta !== null && (
                        <span
                          className={`text-[11px] font-extrabold tabular-nums ${
                            hud.lastSplitDelta < -0.004
                              ? 'text-emerald-400'
                              : hud.lastSplitDelta > 0.004
                                ? 'text-rose-400'
                                : 'text-sky-300'
                          }`}
                        >
                          {formatDelta(hud.lastSplitDelta)}
                        </span>
                      )}
                    </div>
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

          {/* Live Sector Split Delta Popup */}
          {hud.phase === 'playing' && hud.splitBanner && (
            <div
              data-testid="split-delta-banner"
              className="pointer-events-none absolute top-20 left-1/2 -translate-x-1/2"
            >
              <div
                className={`flex items-center gap-3 rounded-xl border px-4 py-2 shadow-xl tabular-nums ${
                  hud.splitBanner.delta === null
                    ? 'border-sky-400/70 bg-slate-950/92 text-sky-200'
                    : hud.splitBanner.delta < -0.004
                      ? 'border-emerald-400/80 bg-slate-950/92 text-emerald-300'
                      : hud.splitBanner.delta > 0.004
                        ? 'border-rose-400/80 bg-slate-950/92 text-rose-300'
                        : 'border-sky-400/70 bg-slate-950/92 text-sky-200'
                }`}
              >
                <span className="text-[11px] font-extrabold tracking-widest text-slate-300 uppercase">
                  GATE {hud.splitBanner.gateIndex}
                </span>
                <span className="text-sm font-black text-white">
                  {formatTime(hud.splitBanner.time)}
                </span>
                <span className="text-sm font-black">
                  {hud.splitBanner.delta === null
                    ? 'SPLIT SET'
                    : formatDelta(hud.splitBanner.delta)}
                </span>
              </div>
            </div>
          )}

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

          {/* Radial Nitro Speed Lines Overlay (outer edge only; disabled with Reduce Motion) */}
          {!settings.reduceMotion && hud.nitroSpeedLinesIntensity > 0.05 && (
            <svg
              data-testid="speed-lines-overlay"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="pointer-events-none fixed inset-0 h-full w-full"
              style={{ opacity: Math.min(0.82, hud.nitroSpeedLinesIntensity * 0.78) }}
            >
              {SPEED_LINE_RAYS.map((ray) => (
                <line
                  key={ray.id}
                  x1={ray.x1}
                  y1={ray.y1}
                  x2={ray.x2}
                  y2={ray.y2}
                  stroke={ray.id % 4 === 0 ? '#38bdf8' : '#f8fafc'}
                  strokeWidth={ray.width}
                  strokeLinecap="round"
                />
              ))}
            </svg>
          )}

          {/* Bottom Perimeter: Drift Gauge, Nitro Bar, Controls Hint & Canvas Speedometer */}
          <div className="flex items-end justify-between gap-4">
            <div className="hidden w-[128px] shrink-0 md:block" />
            <div className="flex flex-col items-center gap-2">
              {(hud.isDrifting || hud.miniTurboActive) && (
                <div
                  data-testid="drift-gauge"
                  className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-1.5 shadow-lg tabular-nums ${
                    hud.miniTurboActive
                      ? 'border-rose-400/80 bg-slate-950/92 text-rose-300'
                      : hud.driftTier === 3
                        ? 'border-rose-400/85 bg-slate-950/92 text-rose-300'
                        : hud.driftTier === 2
                          ? 'border-amber-400/85 bg-slate-950/92 text-amber-300'
                          : hud.driftTier === 1
                            ? 'border-sky-400/85 bg-slate-950/92 text-sky-300'
                            : 'border-slate-700/80 bg-slate-950/90 text-slate-300'
                  }`}
                >
                  <span className="text-[11px] font-black tracking-widest uppercase">
                    {hud.miniTurboActive
                      ? 'MINI-TURBO!'
                      : hud.driftTier === 3
                        ? 'APEX DRIFT T3'
                        : hud.driftTier === 2
                          ? 'SUPER DRIFT T2'
                          : hud.driftTier === 1
                            ? 'DRIFT T1'
                            : 'DRIFT CHARGING'}
                  </span>
                  {!hud.miniTurboActive && (
                    <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full transition-all duration-75"
                        style={{
                          width: `${Math.round(hud.driftChargeRatio * 100)}%`,
                          backgroundColor:
                            hud.driftTier === 3
                              ? '#f43f5e'
                              : hud.driftTier === 2
                                ? '#fbbf24'
                                : hud.driftTier === 1
                                  ? '#38bdf8'
                                  : '#cbd5e1',
                        }}
                      />
                    </div>
                  )}
                </div>
              )}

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
                  {sprintKeyLabel} Sprint &nbsp;·&nbsp; {driftKeyLabel} Drift &nbsp;·&nbsp; {respawnKeyLabel} Respawn &nbsp;·&nbsp; {ghostKeyLabel} Ghost &nbsp;·&nbsp; {camKeyLabel} Cam ({hud.cameraMode === 'chase' ? 'Manual' : 'Auto'}) &nbsp;·&nbsp; Esc Pause
                </span>
              </div>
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

            {(hud.phase === 'victory' || hud.phase === 'gameover') && (
              <div className="mb-4 flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/90 px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <Award className={`h-5 w-5 ${earnedMedalMeta.iconClass}`} />
                  <div className="flex flex-col">
                    <span className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                      {staticHud.trackName} Medal
                    </span>
                    <span className="text-sm font-black tracking-wide text-white">
                      {hud.lastLapMedal !== 'none'
                        ? earnedMedalMeta.label
                        : hud.bestMedal !== 'none'
                          ? `PB ${bestMedalMeta.label}`
                          : 'NO MEDAL YET'}
                    </span>
                  </div>
                </div>
                <div className="text-right text-[10px] font-bold tracking-wide text-slate-400 tabular-nums uppercase">
                  <div>G {staticHud.medalTargets.gold.toFixed(1)}s</div>
                  <div>S {staticHud.medalTargets.silver.toFixed(1)}s · B {staticHud.medalTargets.bronze.toFixed(1)}s</div>
                </div>
              </div>
            )}

            {(hud.phase === 'victory' || hud.phase === 'gameover') && splitBreakdown.length > 0 && (
              <div className="mb-4 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                <div className="mb-2 flex items-center justify-between text-[10px] font-extrabold tracking-widest text-slate-400 uppercase">
                  <span>Sector Splits</span>
                  <span>vs. PB Ghost</span>
                </div>
                <div className="grid max-h-28 grid-cols-2 gap-1.5 overflow-y-auto tabular-nums">
                  {splitBreakdown.map((sp) => (
                    <div
                      key={sp.gateIndex}
                      className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/85 px-2.5 py-1 text-[11px]"
                    >
                      <span className="font-bold text-slate-400">G{sp.gateIndex}</span>
                      <span className="font-extrabold text-slate-100">{sp.time.toFixed(2)}s</span>
                      <span
                        className={`min-w-[44px] text-right font-extrabold ${
                          sp.delta === null
                            ? 'text-slate-500'
                            : sp.delta < -0.004
                              ? 'text-emerald-400'
                              : sp.delta > 0.004
                                ? 'text-rose-400'
                                : 'text-sky-300'
                        }`}
                      >
                        {sp.delta === null ? '—' : formatDelta(sp.delta)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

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
        <div
          data-testid="photo-mode-bar"
          className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center px-4"
        >
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-3 rounded-xl border border-slate-700/80 bg-slate-950/90 px-3.5 py-2 shadow-xl">
            <label className="flex items-center gap-2 text-[11px] font-bold tracking-wider text-slate-300 uppercase">
              <span>FOV</span>
              <input
                type="range"
                min={28}
                max={105}
                step={1}
                value={hud.photoFov}
                onChange={(e) => engineRef.current?.setPhotoFov(Number(e.target.value))}
                aria-label="Camera Field of View"
                className="h-1.5 w-24 cursor-pointer accent-sky-400"
              />
              <span className="w-9 text-right font-extrabold text-sky-300 tabular-nums">
                {hud.photoFov}°
              </span>
            </label>

            <span className="hidden h-5 w-px bg-slate-700 sm:block" aria-hidden="true" />

            <label className="flex items-center gap-2 text-[11px] font-bold tracking-wider text-slate-300 uppercase">
              <span>Depth of Field</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={hud.photoDof}
                onChange={(e) => engineRef.current?.setPhotoDof(Number(e.target.value))}
                aria-label="Depth of Field"
                className="h-1.5 w-24 cursor-pointer accent-amber-400"
              />
              <span className="w-9 text-right font-extrabold text-amber-300 tabular-nums">
                {hud.photoDof <= 0.001 ? 'OFF' : `${Math.round(hud.photoDof * 100)}%`}
              </span>
            </label>

            <span className="hidden h-5 w-px bg-slate-700 sm:block" aria-hidden="true" />

            <button
              type="button"
              onClick={() => engineRef.current?.togglePhotoVignette()}
              aria-pressed={hud.photoVignette}
              aria-label="Toggle Vignette"
              title="Toggle cinematic corner vignette"
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-extrabold tracking-wide uppercase transition-colors ${
                hud.photoVignette
                  ? 'border-amber-400 bg-amber-500 text-slate-950'
                  : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-400 hover:text-amber-300'
              }`}
            >
              <Aperture className="h-3.5 w-3.5" />
              <span>VIGNETTE</span>
            </button>

            <span className="hidden h-5 w-px bg-slate-700 sm:block" aria-hidden="true" />

            <div className="flex items-center gap-2">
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
        trackId={hud.trackId}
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
