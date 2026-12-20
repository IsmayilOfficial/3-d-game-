import { useEffect, useState } from 'react';
import { CloudFog, CloudRain, Gamepad2, Palette, RotateCcw, Settings, Sun, Sunset, Volume2, X } from 'lucide-react';
import {
  BindableAction,
  CAR_PAINT_PRESETS,
  formatKeyCodeLabel,
  GameSettings,
  getDefaultSettings,
  QualityPreset,
} from '../game/settings';
import { WeatherMode } from '../game/types';

const WEATHER_OPTIONS: Array<{ id: WeatherMode; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'clear', label: 'Clear' },
  { id: 'rain', label: 'Rain' },
  { id: 'fog', label: 'Fog' },
  { id: 'sunset', label: 'Sunset' },
];

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
}

const ACTION_ROWS: Array<{ action: BindableAction; label: string }> = [
  { action: 'forward', label: 'Accelerate / Forward' },
  { action: 'backward', label: 'Brake / Reverse' },
  { action: 'left', label: 'Steer Left' },
  { action: 'right', label: 'Steer Right' },
  { action: 'sprint', label: 'Sprint' },
  { action: 'dash', label: 'Nitro Dash' },
  { action: 'drift', label: 'Handbrake Drift' },
  { action: 'jump', label: 'Jump / Double Jump' },
  { action: 'respawn', label: 'Respawn at Gate' },
  { action: 'cameraMode', label: 'Toggle Camera' },
  { action: 'ghost', label: 'Toggle Ghost Replay' },
];

export function SettingsModal({ isOpen, onClose, settings, onChange }: SettingsModalProps) {
  const [listeningAction, setListeningAction] = useState<BindableAction | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setListeningAction(null);
      return;
    }

    const handleKey = (e: KeyboardEvent) => {
      if (listeningAction) {
        e.preventDefault();
        e.stopPropagation();
        if (e.code === 'Escape') {
          setListeningAction(null);
          return;
        }
        onChange({
          ...settings,
          keybindings: {
            ...settings.keybindings,
            [listeningAction]: e.code,
          },
        });
        setListeningAction(null);
        return;
      }

      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [isOpen, listeningAction, settings, onChange, onClose]);

  if (!isOpen) return null;

  const updateVolume = (field: 'masterVolume' | 'musicVolume' | 'sfxVolume', value: number) => {
    onChange({
      ...settings,
      [field]: value,
    });
  };

  const resetAll = () => {
    setListeningAction(null);
    onChange(getDefaultSettings());
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700/90 bg-slate-950/98 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-500/40 bg-sky-500/15 text-sky-300">
              <Settings className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold tracking-widest text-sky-300 uppercase">
                Controls &amp; Preferences
              </div>
              <h2 id="settings-title" className="text-xl font-black tracking-tight text-white">
                SETTINGS
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetAll}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 transition-colors hover:border-amber-400 hover:text-amber-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Defaults
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-200 transition-colors hover:border-amber-400 hover:text-amber-300"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex flex-col gap-6 overflow-y-auto p-6">
          {/* Audio Mixer */}
          <section>
            <div className="mb-3 flex items-center gap-2 text-xs font-extrabold tracking-widest text-amber-400 uppercase">
              <Volume2 className="h-4 w-4" />
              <span>Audio Mixer</span>
            </div>
            <div className="grid gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4 sm:grid-cols-3">
              {[
                { key: 'masterVolume' as const, label: 'Master' },
                { key: 'musicVolume' as const, label: 'Ambience / Rain' },
                { key: 'sfxVolume' as const, label: 'SFX & Engine' },
              ].map((slider) => (
                <label key={slider.key} className="flex flex-col gap-1.5 text-xs">
                  <div className="flex items-center justify-between font-bold text-slate-200">
                    <span>{slider.label}</span>
                    <span className="text-sky-300 tabular-nums">
                      {Math.round(settings[slider.key] * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(settings[slider.key] * 100)}
                    onChange={(e) => updateVolume(slider.key, Number(e.target.value) / 100)}
                    className="h-2 w-full cursor-pointer accent-amber-500"
                  />
                </label>
              ))}
            </div>
          </section>

          {/* Accessibility & Visual Quality */}
          <section className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div>
                <div className="text-xs font-extrabold tracking-wider text-slate-100 uppercase">
                  Reduce Motion
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Disables screen shake, hitstop freeze frames, FOV surge, and speedometer needle lag.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.reduceMotion}
                onClick={() => onChange({ ...settings, reduceMotion: !settings.reduceMotion })}
                className={`w-fit rounded-lg border px-4 py-1.5 text-xs font-extrabold tracking-wide uppercase transition-colors ${
                  settings.reduceMotion
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                    : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                }`}
              >
                {settings.reduceMotion ? 'Enabled' : 'Disabled'}
              </button>
            </div>

            <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div>
                <div className="text-xs font-extrabold tracking-wider text-slate-100 uppercase">
                  Graphics Quality
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Controls shadow resolution, pixel ratio scaling, and weather particle count.
                </p>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['low', 'medium', 'high'] as QualityPreset[]).map((preset) => {
                  const active = settings.quality === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => onChange({ ...settings, quality: preset })}
                      className={`rounded-lg border py-1.5 text-xs font-extrabold uppercase transition-colors ${
                        active
                          ? 'border-amber-400 bg-amber-500 text-slate-950'
                          : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-sky-400'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Weather & Car Paint */}
          <section className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-extrabold tracking-wider text-slate-100 uppercase">
                  <Sunset className="h-3.5 w-3.5 text-amber-400" />
                  <span>Weather &amp; Lighting</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Cycle automatically during runs or lock a preferred sky and surface grip.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {WEATHER_OPTIONS.map((opt) => {
                  const active = settings.weatherMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChange({ ...settings, weatherMode: opt.id })}
                      aria-pressed={active}
                      className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-extrabold uppercase transition-colors ${
                        active
                          ? 'border-amber-400 bg-amber-500 text-slate-950'
                          : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-sky-400'
                      }`}
                    >
                      {opt.id === 'clear' && <Sun className="h-3 w-3" />}
                      {opt.id === 'rain' && <CloudRain className="h-3 w-3" />}
                      {opt.id === 'fog' && <CloudFog className="h-3 w-3" />}
                      {opt.id === 'sunset' && <Sunset className="h-3 w-3" />}
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-extrabold tracking-wider text-slate-100 uppercase">
                  <Palette className="h-3.5 w-3.5 text-sky-300" />
                  <span>Vehicle Paint</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Select a clearcoat finish for the Muscle Sedan. Updates live on the circuit.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {CAR_PAINT_PRESETS.map((preset) => {
                  const active = settings.carPaint === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onChange({ ...settings, carPaint: preset.id })}
                      aria-label={`Paint: ${preset.label}`}
                      aria-pressed={active}
                      title={preset.label}
                      className={`h-8 w-8 rounded-full border-2 transition-transform hover:scale-110 ${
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
          </section>

          {/* Keybindings & Gamepad Info */}
          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold tracking-widest text-amber-400 uppercase">
                Keyboard Rebinding
              </div>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-300">
                <Gamepad2 className="h-3.5 w-3.5" />
                <span>Gamepad: Left Stick Drive · Right Stick Look · A Jump · B Drift · X Dash · RT Sprint · Start Pause</span>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {ACTION_ROWS.map((row) => {
                const listening = listeningAction === row.action;
                return (
                  <div
                    key={row.action}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5"
                  >
                    <span className="text-xs font-semibold text-slate-200">{row.label}</span>
                    <button
                      type="button"
                      onClick={() => setListeningAction(listening ? null : row.action)}
                      className={`min-w-[84px] rounded-lg border px-2.5 py-1 text-center text-xs font-extrabold transition-colors ${
                        listening
                          ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                          : 'border-slate-700 bg-slate-950 text-sky-300 hover:border-sky-400'
                      }`}
                    >
                      {listening
                        ? 'Press Key...'
                        : formatKeyCodeLabel(settings.keybindings[row.action])}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <div className="flex items-center justify-between border-t border-slate-800 px-6 py-3.5 text-[11px] text-slate-400">
          <span>Settings save automatically to local storage.</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-amber-500 px-5 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
