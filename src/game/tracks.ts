import { GATE_CONFIGS, GateConfig } from './gates';
import { MedalTier, TrackId } from './types';

export interface MedalTargets {
  gold: number;
  silver: number;
  bronze: number;
}

export interface TrackDefinition {
  id: TrackId;
  name: string;
  tagline: string;
  spawn: { x: number; y: number; z: number };
  gates: readonly GateConfig[];
  medals: MedalTargets;
  storagePrefix: string;
}

export const OBSIDIAN_RIDGE_GATES: readonly GateConfig[] = [
  { x: 0, y: 0, z: -14, radius: 5.0, sector: 'SECTOR 1 · BASALT LAUNCH' },
  { x: -12, y: 0, z: -58, radius: 5.0, sector: 'SECTOR 1 · SPLIT HAIRPIN' },
  { x: -12, y: 4.0, z: -98, radius: 5.0, sector: 'SECTOR 2 · TWIN OVERPASS' },
  { x: 6, y: 4.0, z: -136, radius: 5.2, sector: 'SECTOR 2 · SHUTTLE CROSSING' },
  { x: 14, y: 6.5, z: -178, radius: 5.0, sector: 'SECTOR 3 · APEX CHICANE' },
  { x: 0, y: 6.5, z: -218, radius: 5.0, sector: 'SECTOR 3 · NITRO BRIDGE' },
  { x: 0, y: 12.0, z: -262, radius: 5.8, sector: 'OBSIDIAN SUMMIT' },
];

export const TRACK_DEFINITIONS: Record<TrackId, TrackDefinition> = {
  canyon: {
    id: 'canyon',
    name: 'Canyon Skyway',
    tagline: 'Red-rock arches & moving skyway spans',
    spawn: { x: 0, y: 0.25, z: 12 },
    gates: GATE_CONFIGS,
    medals: {
      gold: 19.5,
      silver: 25.0,
      bronze: 34.0,
    },
    storagePrefix: 'apex_strider',
  },
  obsidian_ridge: {
    id: 'obsidian_ridge',
    name: 'Obsidian Ridge',
    tagline: 'Split jumps, twin shuttles & apex chicane',
    spawn: { x: 0, y: 0.25, z: 12 },
    gates: OBSIDIAN_RIDGE_GATES,
    medals: {
      gold: 21.0,
      silver: 27.0,
      bronze: 36.0,
    },
    storagePrefix: 'apex_strider_obsidian_ridge',
  },
};

export const TRACK_ORDER: readonly TrackId[] = ['canyon', 'obsidian_ridge'];

export function getTrackDefinition(trackId: TrackId): TrackDefinition {
  return TRACK_DEFINITIONS[trackId] ?? TRACK_DEFINITIONS.canyon;
}

export function isValidTrackId(value: unknown): value is TrackId {
  return value === 'canyon' || value === 'obsidian_ridge';
}

export function computeMedalTier(lapTime: number | null, trackId: TrackId): MedalTier {
  if (lapTime === null || !Number.isFinite(lapTime) || lapTime <= 0) return 'none';
  const { gold, silver, bronze } = getTrackDefinition(trackId).medals;
  if (lapTime <= gold) return 'gold';
  if (lapTime <= silver) return 'silver';
  if (lapTime <= bronze) return 'bronze';
  return 'none';
}

export function getBestTimeKey(trackId: TrackId): string {
  return trackId === 'canyon'
    ? 'apex_strider_best_time'
    : `${getTrackDefinition(trackId).storagePrefix}_best_time`;
}

export function getGhostStorageKey(trackId: TrackId): string {
  return trackId === 'canyon'
    ? 'apex_strider_best_lap_ghost'
    : `${getTrackDefinition(trackId).storagePrefix}_best_lap_ghost`;
}

export function getBestMedalKey(trackId: TrackId): string {
  return `${getTrackDefinition(trackId).storagePrefix}_best_medal`;
}
