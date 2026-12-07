import { memo, useEffect, useRef } from 'react';

interface SpeedometerProps {
  speed: number;
  maxSpeed?: number;
  reduceMotion?: boolean;
}

const SIZE = 128;
const CX = SIZE / 2;
const CY = SIZE / 2;
const ARC_RADIUS = 50;
const START_ANGLE_RAD = ((-120 - 90) * Math.PI) / 180;
const SWEEP_RAD = (240 * Math.PI) / 180;

function drawGauge(
  ctx: CanvasRenderingContext2D,
  displaySpeed: number,
  maxSpeed: number,
  dpr: number,
): void {
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, SIZE, SIZE);

  const ratio = Math.min(1, Math.max(0, displaySpeed / maxSpeed));
  const activeColor =
    displaySpeed >= 90 ? '#ef4444' : displaySpeed >= 62 ? '#f59e0b' : '#38bdf8';

  // Recessed circular dial background
  const dialGrad = ctx.createRadialGradient(CX, CY * 0.9, 4, CX, CY, 58);
  dialGrad.addColorStop(0, 'rgba(30, 41, 59, 0.65)');
  dialGrad.addColorStop(0.75, 'rgba(15, 23, 42, 0.92)');
  dialGrad.addColorStop(1, 'rgba(2, 6, 23, 1)');

  ctx.beginPath();
  ctx.arc(CX, CY, 57, 0, Math.PI * 2);
  ctx.fillStyle = dialGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Inner bezel ring
  ctx.beginPath();
  ctx.arc(CX, CY, 53, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
  ctx.lineWidth = 0.75;
  ctx.stroke();

  // Base 240-degree sweep track
  ctx.lineCap = 'round';
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.arc(CX, CY, ARC_RADIUS, START_ANGLE_RAD, START_ANGLE_RAD + SWEEP_RAD);
  ctx.strokeStyle = 'rgba(51, 65, 85, 0.72)';
  ctx.stroke();

  // Subtle redline band (90 - 120 KM/H = top 25% of arc)
  const redlineStart = START_ANGLE_RAD + SWEEP_RAD * 0.75;
  ctx.beginPath();
  ctx.arc(CX, CY, ARC_RADIUS, redlineStart, START_ANGLE_RAD + SWEEP_RAD);
  ctx.strokeStyle = 'rgba(239, 68, 68, 0.32)';
  ctx.stroke();

  // Active velocity arc
  if (ratio > 0.004) {
    ctx.beginPath();
    ctx.arc(CX, CY, ARC_RADIUS, START_ANGLE_RAD, START_ANGLE_RAD + SWEEP_RAD * ratio);
    ctx.strokeStyle = activeColor;
    ctx.stroke();
  }

  // Scale ticks and numeric labels
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 7.5px system-ui, -apple-system, sans-serif';

  for (let idx = 0; idx <= 12; idx++) {
    const value = idx * 10;
    const tickRatio = value / maxSpeed;
    const rad = START_ANGLE_RAD + tickRatio * SWEEP_RAD;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const isMajor = value % 20 === 0;
    const isRedline = value >= 90;
    const innerR = isMajor ? 41 : 44;
    const outerR = 47.5;

    ctx.beginPath();
    ctx.moveTo(CX + cos * innerR, CY + sin * innerR);
    ctx.lineTo(CX + cos * outerR, CY + sin * outerR);
    ctx.lineWidth = isMajor ? 1.6 : 1;
    ctx.strokeStyle = isRedline
      ? 'rgba(248, 113, 113, 0.85)'
      : isMajor
        ? 'rgba(226, 232, 240, 0.85)'
        : 'rgba(148, 163, 184, 0.45)';
    ctx.stroke();

    if (isMajor) {
      ctx.fillStyle = isRedline ? '#fca5a5' : '#94a3b8';
      ctx.fillText(String(value), CX + cos * 32.5, CY + sin * 32.5);
    }
  }

  // Tapered animated needle
  const needleAngleDeg = -120 + ratio * 240;
  const needleRad = (needleAngleDeg * Math.PI) / 180;
  ctx.save();
  ctx.translate(CX, CY);
  ctx.rotate(needleRad);

  const needleGrad = ctx.createLinearGradient(0, -41, 0, 6);
  needleGrad.addColorStop(0, '#f8fafc');
  needleGrad.addColorStop(0.55, activeColor);
  needleGrad.addColorStop(1, '#ea580c');

  ctx.beginPath();
  ctx.moveTo(-2.3, 6);
  ctx.lineTo(0, -41);
  ctx.lineTo(2.3, 6);
  ctx.closePath();
  ctx.fillStyle = needleGrad;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#e2e8f0';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 2, 0, Math.PI * 2);
  ctx.fillStyle = activeColor;
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

function SpeedometerComponent({ speed, maxSpeed = 120, reduceMotion = false }: SpeedometerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const digitalRef = useRef<HTMLSpanElement | null>(null);
  const targetRef = useRef(speed);
  const currentRef = useRef(speed);
  const maxSpeedRef = useRef(maxSpeed);
  const reduceMotionRef = useRef(reduceMotion);
  const rafRef = useRef<number | null>(null);

  maxSpeedRef.current = maxSpeed;
  reduceMotionRef.current = reduceMotion;

  useEffect(() => {
    targetRef.current = speed;

    const renderFrame = (val: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const px = Math.round(SIZE * dpr);
        if (canvas.width !== px || canvas.height !== px) {
          canvas.width = px;
          canvas.height = px;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          drawGauge(ctx, val, maxSpeedRef.current, dpr);
        }
      }
      if (digitalRef.current) {
        digitalRef.current.textContent = String(Math.round(val));
        digitalRef.current.style.color = val >= 90 ? '#fca5a5' : '#f8fafc';
      }
    };

    const sysReduceMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    if (reduceMotionRef.current || sysReduceMotion) {
      currentRef.current = speed;
      renderFrame(speed);
      return;
    }

    if (rafRef.current !== null) return;

    let lastTime = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const target = targetRef.current;
      const diff = target - currentRef.current;

      if (Math.abs(diff) < 0.08) {
        currentRef.current = target;
        renderFrame(target);
        rafRef.current = null;
        return;
      }

      const factor = 1 - Math.exp(-16 * dt);
      currentRef.current += diff * factor;
      renderFrame(currentRef.current);
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  }, [speed, maxSpeed, reduceMotion]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  return (
    <div
      className="pointer-events-none relative flex h-[128px] w-[128px] shrink-0 items-center justify-center rounded-full border border-slate-700/85 bg-slate-950/90 shadow-xl"
      role="img"
      aria-label={`Speedometer: ${Math.round(speed)} kilometers per hour`}
    >
      <canvas
        ref={canvasRef}
        style={{ width: SIZE, height: SIZE }}
        className="block"
      />
      <div className="absolute bottom-2.5 flex flex-col items-center leading-none tabular-nums">
        <span
          ref={digitalRef}
          className="text-lg font-black tracking-tight text-slate-50"
        >
          {Math.round(speed)}
        </span>
        <span className="mt-0.5 text-[8px] font-bold tracking-widest text-slate-400 uppercase">
          KM/H
        </span>
      </div>
    </div>
  );
}

export const Speedometer = memo(SpeedometerComponent);
