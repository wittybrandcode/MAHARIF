import { useEffect, useRef } from 'react';
import {
  buildPixelBucketPalette,
  DEFAULT_MAHARIF_PIXELS_CONFIG,
  evaluatePixelCellBucket,
  type PixelShape,
  type PixelsWaveConfig,
} from '../../domain/pixelsWaveEngine';

export interface PixelsProps {
  className?: string;
  angle?: number;
  colors?: readonly string[];
  contrast?: number;
  gap?: number;
  glow?: number;
  intensity?: number;
  interactive?: boolean;
  levels?: number;
  scale?: number;
  seed?: number;
  shimmer?: number;
  size?: number;
  speed?: number;
  opacity?: number;
  shape?: PixelShape;
  paused?: boolean;
}

/**
 * Lightweight, bucket-batched Canvas2D animated halftone/pixel wave background.
 * Honors `prefers-reduced-motion` and pauses automatically when the document tab is hidden.
 */
export function Pixels({
  className = '',
  angle = DEFAULT_MAHARIF_PIXELS_CONFIG.angle,
  colors = DEFAULT_MAHARIF_PIXELS_CONFIG.colors,
  contrast = DEFAULT_MAHARIF_PIXELS_CONFIG.contrast,
  gap = DEFAULT_MAHARIF_PIXELS_CONFIG.gap,
  glow = DEFAULT_MAHARIF_PIXELS_CONFIG.glow,
  intensity = DEFAULT_MAHARIF_PIXELS_CONFIG.intensity,
  interactive = false,
  levels = DEFAULT_MAHARIF_PIXELS_CONFIG.levels,
  scale = DEFAULT_MAHARIF_PIXELS_CONFIG.scale,
  seed = DEFAULT_MAHARIF_PIXELS_CONFIG.seed,
  shimmer = DEFAULT_MAHARIF_PIXELS_CONFIG.shimmer,
  size = DEFAULT_MAHARIF_PIXELS_CONFIG.size,
  speed = DEFAULT_MAHARIF_PIXELS_CONFIG.speed,
  opacity = DEFAULT_MAHARIF_PIXELS_CONFIG.opacity,
  shape = DEFAULT_MAHARIF_PIXELS_CONFIG.shape,
  paused = false,
}: PixelsProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const colorsKey = colors.join(',');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const config: PixelsWaveConfig = {
      angle,
      colors: colorsKey.split(','),
      contrast,
      gap,
      glow,
      intensity,
      levels,
      scale,
      seed,
      shimmer,
      size: Math.max(4, size),
      speed,
      opacity,
      shape,
    };

    const palette = buildPixelBucketPalette(config);
    const radians = (config.angle * Math.PI) / 180;
    const cosAngle = Math.cos(radians);
    const sinAngle = Math.sin(radians);

    const step = config.size + Math.max(0, config.gap);
    const radius = config.shape === 'round' ? config.size * 0.42 : config.size * 0.84;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let cols = 0;
    let rows = 0;
    let offsetX = 0;
    let offsetY = 0;
    let rafId = 0;
    let isVisible = !document.hidden;
    const startPerf = performance.now();

    // Reusable per-bucket coordinate buffers to avoid GC churn per frame
    const bucketCoords: number[][] = Array.from({ length: palette.bucketCount }, () => []);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      cols = Math.max(1, Math.ceil(width / step));
      rows = Math.max(1, Math.ceil(height / step));
      offsetX = (width - (cols - 1) * step) * 0.5;
      offsetY = (height - (rows - 1) * step) * 0.5;
    };

    const drawFrame = (timeSec: number) => {
      ctx.clearRect(0, 0, width, height);

      for (let b = 0; b < palette.bucketCount; b++) {
        bucketCoords[b].length = 0;
      }

      const ptr = pointerRef.current;

      for (let r = 0; r < rows; r++) {
        const cy = offsetY + r * step;
        for (let c = 0; c < cols; c++) {
          let bucket = evaluatePixelCellBucket({
            col: c,
            row: r,
            cols,
            rows,
            timeSec,
            cosAngle,
            sinAngle,
            config,
          });

          const cx = offsetX + c * step;

          if (interactive && ptr.active) {
            const dx = cx - ptr.x;
            const dy = cy - ptr.y;
            const distSq = dx * dx + dy * dy;
            if (distSq < 19600) {
              const boost = Math.round((1 - Math.sqrt(distSq) / 140) * 2);
              bucket = Math.min(palette.bucketCount - 1, Math.max(0, bucket + boost));
            }
          }

          if (bucket >= 0) {
            bucketCoords[bucket].push(cx, cy);
          }
        }
      }

      if (config.glow > 0) {
        ctx.shadowBlur = config.glow;
        ctx.shadowColor = config.colors[config.colors.length - 1] ?? '#8CC63F';
      } else {
        ctx.shadowBlur = 0;
      }

      for (let b = 0; b < palette.bucketCount; b++) {
        const coords = bucketCoords[b];
        if (coords.length === 0) continue;

        ctx.fillStyle = palette.fillStyles[b];
        ctx.beginPath();

        if (config.shape === 'round') {
          for (let i = 0; i < coords.length; i += 2) {
            const cx = coords[i];
            const cy = coords[i + 1];
            ctx.moveTo(cx + radius, cy);
            ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          }
        } else {
          const half = radius * 0.5;
          for (let i = 0; i < coords.length; i += 2) {
            ctx.rect(coords[i] - half, coords[i + 1] - half, radius, radius);
          }
        }

        ctx.fill();
      }
    };

    resize();
    drawFrame(1.4);

    const resizeObserver = new ResizeObserver(() => {
      resize();
      if (paused || reducedMotion) {
        drawFrame(1.4);
      }
    });
    resizeObserver.observe(canvas);

    const onVisibilityChange = () => {
      isVisible = !document.hidden;
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const onPointerMove = (e: PointerEvent) => {
      if (!interactive) return;
      const rect = canvas.getBoundingClientRect();
      pointerRef.current = {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        active: true,
      };
    };
    const onPointerLeave = () => {
      pointerRef.current.active = false;
    };

    if (interactive) {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      window.addEventListener('pointerleave', onPointerLeave, { passive: true });
    }

    if (!paused && !reducedMotion) {
      let lastDraw = 0;
      const loop = (now: number) => {
        // Cap cleanly at ~30fps for buttery smooth ambient drift & minimal GPU/CPU load
        if (isVisible && now - lastDraw >= 32) {
          lastDraw = now;
          drawFrame((now - startPerf) * 0.001 + 1.4);
        }
        rafId = window.requestAnimationFrame(loop);
      };
      rafId = window.requestAnimationFrame(loop);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (interactive) {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerleave', onPointerLeave);
      }
    };
  }, [
    angle,
    colorsKey,
    contrast,
    gap,
    glow,
    intensity,
    interactive,
    levels,
    opacity,
    paused,
    scale,
    seed,
    shape,
    shimmer,
    size,
    speed,
  ]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="welcome-pixels-bg"
      className={`block w-full h-full pointer-events-none ${className}`}
    />
  );
}
