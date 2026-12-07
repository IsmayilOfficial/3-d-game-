export type QualityPreset = 'low' | 'medium' | 'high';

export type BindableAction =
  | 'forward'
  | 'backward'
  | 'left'
  | 'right'
  | 'jump'
  | 'sprint'
  | 'dash'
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
}

export const DEFAULT_KEYBINDINGS: KeyBindings = {
  forward: 'KeyW',
  backward: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  jump: 'Space',
  sprint: 'ShiftLeft',
  dash: 'KeyF',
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
