export interface GateConfig {
  x: number;
  y: number;
  z: number;
  radius: number;
  sector: string;
}

export const GATE_CONFIGS: readonly GateConfig[] = [
  { x: 0, y: 0, z: -12, radius: 4.8, sector: 'SECTOR 1 · CANYON SPRINT' },
  { x: 10, y: 0, z: -64, radius: 4.8, sector: 'SECTOR 1 · CANYON CURVE' },
  { x: 10, y: 4.5, z: -93, radius: 4.8, sector: 'SECTOR 2 · SKYWAY BRIDGES' },
  { x: 10, y: 4.5, z: -144, radius: 4.8, sector: 'SECTOR 2 · MOVING SPANS' },
  { x: 0, y: 5.5, z: -167, radius: 4.8, sector: 'SECTOR 3 · SENTINEL GAUNTLET' },
  { x: 0, y: 5.5, z: -211, radius: 4.8, sector: 'SECTOR 3 · SUMMIT ASCENT' },
  { x: 0, y: 10.5, z: -254, radius: 5.6, sector: 'SUMMIT FINISH' },
];
