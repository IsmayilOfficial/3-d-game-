import { memo, useEffect, useRef } from 'react';
import { HudStaticData, MinimapDynamicState } from '../game/types';

interface MinimapProps {
  staticData: HudStaticData;
  minimap: MinimapDynamicState;
}

const RADAR_SIZE = 136;
const HALF_WORLD_SPAN = 52; // 104m x 104m window centered on the player

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function MinimapComponent({ staticData, minimap }: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { playerX, playerZ, playerYaw, clearedCheckpoints, movingRects } = minimap;
  const { trackRects, checkpoints } = staticData;

  const nextCheckpoint =
    checkpoints.find((cp) => !clearedCheckpoints[cp.index]) ??
    checkpoints[checkpoints.length - 1];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetPx = Math.round(RADAR_SIZE * dpr);
    if (canvas.width !== targetPx || canvas.height !== targetPx) {
      canvas.width = targetPx;
      canvas.height = targetPx;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, RADAR_SIZE, RADAR_SIZE);

    const scale = RADAR_SIZE / (HALF_WORLD_SPAN * 2);
    const vbMinX = playerX - HALF_WORLD_SPAN;
    const vbMinZ = playerZ - HALF_WORLD_SPAN;

    // Transform into world (X, Z) space matching the 104m window
    ctx.translate(-vbMinX * scale, -vbMinZ * scale);
    ctx.scale(scale, scale);

    // Distance rings centered on player
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 0.8;
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.arc(playerX, playerZ, 24, 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.beginPath();
    ctx.arc(playerX, playerZ, 44, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Static decks & ramps + live moving bridges
    const drawRect = (rect: { minX: number; maxX: number; minZ: number; maxZ: number; kind: string }) => {
      const w = rect.maxX - rect.minX;
      const h = rect.maxZ - rect.minZ;
      if (rect.maxX < vbMinX - 4 || rect.minX > vbMinX + HALF_WORLD_SPAN * 2 + 4) return;
      if (rect.maxZ < vbMinZ - 4 || rect.minZ > vbMinZ + HALF_WORLD_SPAN * 2 + 4) return;

      drawRoundedRect(ctx, rect.minX, rect.minZ, w, h, 1.2);
      ctx.fillStyle =
        rect.kind === 'moving'
          ? 'rgba(245, 158, 11, 0.58)'
          : rect.kind === 'ramp'
            ? 'rgba(56, 189, 248, 0.42)'
            : 'rgba(148, 163, 184, 0.34)';
      ctx.strokeStyle =
        rect.kind === 'moving'
          ? 'rgba(253, 186, 116, 0.85)'
          : rect.kind === 'ramp'
            ? 'rgba(125, 211, 252, 0.65)'
            : 'rgba(226, 232, 240, 0.38)';
      ctx.lineWidth = 0.7;
      ctx.fill();
      ctx.stroke();
    };

    for (let i = 0; i < trackRects.length; i++) {
      drawRect(trackRects[i]);
    }
    for (let i = 0; i < movingRects.length; i++) {
      drawRect(movingRects[i]);
    }

    // Checkpoints
    for (let i = 0; i < checkpoints.length; i++) {
      const cp = checkpoints[i];
      const cleared = Boolean(clearedCheckpoints[cp.index]);
      const isNext = nextCheckpoint && cp.index === nextCheckpoint.index && !cleared;
      const fill = cleared ? '#22c55e' : cp.isFinish ? '#fbbf24' : '#38bdf8';

      ctx.save();
      ctx.translate(cp.x, cp.z);

      if (isNext) {
        ctx.beginPath();
        ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
        ctx.strokeStyle = cp.isFinish ? 'rgba(251, 191, 36, 0.85)' : 'rgba(56, 189, 248, 0.85)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }

      if (cp.isFinish) {
        ctx.beginPath();
        ctx.moveTo(0, -3.4);
        ctx.lineTo(3.4, 0);
        ctx.lineTo(0, 3.4);
        ctx.lineTo(-3.4, 0);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 0.8;
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, isNext ? 2.8 : 2.2, 0, Math.PI * 2);
        ctx.globalAlpha = cleared ? 0.6 : 0.95;
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }

      ctx.restore();
    }

    // Edge-clamped directional marker when next checkpoint is outside radar window
    if (nextCheckpoint) {
      const dx = nextCheckpoint.x - playerX;
      const dz = nextCheckpoint.z - playerZ;
      const clampLimit = HALF_WORLD_SPAN - 4.5;
      if (Math.abs(dx) > clampLimit || Math.abs(dz) > clampLimit) {
        const clampedScale = clampLimit / Math.max(Math.abs(dx), Math.abs(dz));
        const ex = playerX + dx * clampedScale;
        const ez = playerZ + dz * clampedScale;
        const angleRad = Math.atan2(dx, -dz);

        ctx.save();
        ctx.translate(ex, ez);
        ctx.rotate(angleRad);
        ctx.beginPath();
        ctx.moveTo(0, -4.2);
        ctx.lineTo(3.2, 2.8);
        ctx.lineTo(0, 1.2);
        ctx.lineTo(-3.2, 2.8);
        ctx.closePath();
        ctx.fillStyle = nextCheckpoint.isFinish ? '#fbbf24' : '#38bdf8';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 0.7;
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Player chevron
    const headingRad = Math.atan2(Math.sin(playerYaw), -Math.cos(playerYaw));
    ctx.save();
    ctx.translate(playerX, playerZ);
    ctx.rotate(headingRad);
    ctx.beginPath();
    ctx.moveTo(0, -4.8);
    ctx.lineTo(3.6, 3.8);
    ctx.lineTo(0, 1.8);
    ctx.lineTo(-3.6, 3.8);
    ctx.closePath();
    ctx.fillStyle = '#f97316';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.9;
    ctx.lineJoin = 'round';
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }, [playerX, playerZ, playerYaw, clearedCheckpoints, movingRects, trackRects, checkpoints, nextCheckpoint]);

  return (
    <div className="pointer-events-none flex flex-col items-end gap-1">
      <div className="relative overflow-hidden rounded-xl border border-slate-400/25 bg-slate-950/48 shadow-lg">
        <div className="flex items-center justify-between border-b border-slate-400/15 px-2.5 py-1 text-[10px] font-bold tracking-wider uppercase">
          <span className="text-sky-300/90">RADAR</span>
          {nextCheckpoint && (
            <span className="text-amber-300/95 tabular-nums">
              {nextCheckpoint.isFinish ? 'FINISH' : `GATE ${nextCheckpoint.index + 1}`} ·{' '}
              {Math.round(Math.hypot(nextCheckpoint.x - playerX, nextCheckpoint.z - playerZ))}M
            </span>
          )}
        </div>

        <canvas
          ref={canvasRef}
          style={{ width: RADAR_SIZE, height: RADAR_SIZE }}
          className="block"
          aria-label="2D Track Mini-Map"
        />
      </div>
    </div>
  );
}

export const Minimap = memo(MinimapComponent);
