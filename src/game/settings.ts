import { isValidTrackId } from './tracks';
import { TrackId, WeatherMode } from './types';

export type QualityPreset = 'low' | 'medium' | 'high';

export type CarPaintId =
  | 'scarlet'
  | 'cobalt'
  | 'amber'
  | 'emerald'
  | 'pearl'
  | 'obsidian';

export interface CarPaintPreset {
  id: CarPaintId;
  label: string;
  hex: number;
  css: string;
  roughness: number;
  metalness: number;
  clearcoat: number;
}

export const CAR_PAINT_PRESETS: readonly CarPaintPreset[] = [
  {
    id: 'scarlet',
    label: 'Scarlet GT',
    hex: 0xdc1b1b,
    css: '#dc1b1b',
    roughness: 0.14,
    metalness: 0.42,
    clearcoat: 1.0,
  },
  {
    id: 'cobalt',
    label: 'Electric Cobalt',
    hex: 0x1d4ed8,
    css: '#1d4ed8',
    roughness: 0.14,
    metalness: 0.52,
    clearcoat: 1.0,
  },
  {
    id: 'amber',
    label: 'Apex Amber',
    hex: 0xea8000,
    css: '#ea8000',
    roughness: 0.16,
    metalness: 0.46,
    clearcoat: 1.0,
  },
  {
    id: 'emerald',
    label: 'Venom Emerald',
    hex: 0x059669,
    css: '#059669',
    roughness: 0.15,
    metalness: 0.48,
    clearcoat: 1.0,
  },
  {
    id: 'pearl',
    label: 'Pearl White',
    hex: 0xe2e8f0,
    css: '#e2e8f0',
    roughness: 0.12,
    metalness: 0.25,
    clearcoat: 1.0,
  },
  {
    id: 'obsidian',
    label: 'Stealth Obsidian',
    hex: 0x1f2937,
    css: '#1f2937',
    roughness: 0.34,
    metalness: 0.55,
    clearcoat: 0.55,
  },
];

export function getCarPaintPreset(id: CarPaintId): CarPaintPreset {
  return CAR_PAINT_PRESETS.find((p) => p.id === id) ?? CAR_PAINT_PRESETS[0];
}

function isValidCarPaintId(val: unknown): val is CarPaintId {
  return (
    val === 'scarlet' ||
    val === 'cobalt' ||
    val === 'amber' ||
    val === 'emerald' ||
    val === 'pearl' ||
    val === 'obsidian'
  );
}

function isValidWeatherMode(val: unknown): val is WeatherMode {
  return (
    val === 'auto' ||
    val === 'clear' ||
    val === 'rain' ||
    val === 'fog' ||
    val === 'sunset'
  );
}

export type BindableAction =
  | 'forward'
  | 'backward'
  | 'left'
  | 'right'
  | 'jump'
  | 'sprint'
  | 'dash'
  | 'drift'
  | 'respawn'
  | 'cameraMode'
  | 'ghost';

export type KeyBindings = Record<BindableAction, string>;

export interface GameSettings {
  keybindings: KeyBindings;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  reduceMotion: boolean;
  quality: QualityPreset;
  trackId: TrackId;
  weatherMode: WeatherMode;
  carPaint: CarPaintId;
}

export const DEFAULT_KEYBINDINGS: KeyBindings = {
  forward: 'KeyW',
  backward: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  jump: 'Space',
  sprint: 'ShiftLeft',
  dash: 'KeyF',
  drift: 'KeyX',
  respawn: 'KeyR',
  cameraMode: 'KeyC',
  ghost: 'KeyG',
};

export const SETTINGS_STORAGE_KEY = 'apex_strider_settings_v1';

function detectReduceMotionPreference(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    );
  } catch {
    return false;
  }
}

export function getDefaultSettings(defaultQuality: QualityPreset = 'high'): GameSettings {
  return {
    keybindings: { ...DEFAULT_KEYBINDINGS },
    masterVolume: 0.85,
    musicVolume: 0.65,
    sfxVolume: 0.9,
    reduceMotion: detectReduceMotionPreference(),
    quality: defaultQuality,
    trackId: 'canyon',
    weatherMode: 'auto',
    carPaint: 'scarlet',
  };
}

function clamp01(val: unknown, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(1, num));
}

export function loadSettings(defaultQuality: QualityPreset = 'high'): GameSettings {
  const defaults = getDefaultSettings(defaultQuality);
  try {
    if (typeof localStorage === 'undefined') return defaults;
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GameSettings> | null;
    if (!parsed || typeof parsed !== 'object') return defaults;

    const mergedBindings: KeyBindings = { ...defaults.keybindings };
    if (parsed.keybindings && typeof parsed.keybindings === 'object') {
      for (const action of Object.keys(defaults.keybindings) as BindableAction[]) {
        const val = parsed.keybindings[action];
        if (typeof val === 'string' && val.length > 0 && val.length <= 24) {
          mergedBindings[action] = val;
        }
      }
    }

    const quality: QualityPreset =
      parsed.quality === 'low' || parsed.quality === 'medium' || parsed.quality === 'high'
        ? parsed.quality
        : defaults.quality;

    return {
      keybindings: mergedBindings,
      masterVolume: clamp01(parsed.masterVolume, defaults.masterVolume),
      musicVolume: clamp01(parsed.musicVolume, defaults.musicVolume),
      sfxVolume: clamp01(parsed.sfxVolume, defaults.sfxVolume),
      reduceMotion:
        typeof parsed.reduceMotion === 'boolean' ? parsed.reduceMotion : defaults.reduceMotion,
      quality,
      trackId: isValidTrackId(parsed.trackId) ? parsed.trackId : defaults.trackId,
      weatherMode: isValidWeatherMode(parsed.weatherMode)
        ? parsed.weatherMode
        : defaults.weatherMode,
      carPaint: isValidCarPaintId(parsed.carPaint) ? parsed.carPaint : defaults.carPaint,
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage access or quota errors
  }
}

export function formatKeyCodeLabel(code: string): string {
  if (!code) return '?';
  if (code === 'Space') return 'Space';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'Ctrl';
  if (code === 'AltLeft' || code === 'AltRight') return 'Alt';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Arrow')) return code.slice(5);
  return code;
}
