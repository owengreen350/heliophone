import type { CrystalTriggerEvent, RaySegment } from '../types';
import type { ViewportTransform } from './viewport';

export interface ActiveRipple {
  event: CrystalTriggerEvent;
  createdAtMs: number;
  durationMs: number;
}

/**
 * Renders additive spectral ray beams, half-resolution blurred bloom,
 * animated photon motes, and acoustic crystal trigger ripples.
 */
export class BeamRenderer {
  private bloomCanvas: HTMLCanvasElement | null = null;
  private bloomCtx: CanvasRenderingContext2D | null = null;
  private bloomW = 0;
  private bloomH = 0;

  private ensureBloomBuffer(cssWidth: number, cssHeight: number): void {
    if (typeof document === 'undefined') return;
    const targetW = Math.max(1, Math.floor(cssWidth * 0.5));
    const targetH = Math.max(1, Math.floor(cssHeight * 0.5));

    if (!this.bloomCanvas) {
      this.bloomCanvas = document.createElement('canvas');
      this.bloomCtx = this.bloomCanvas.getContext('2d');
    }
    if (this.bloomCanvas && (this.bloomW !== targetW || this.bloomH !== targetH)) {
      this.bloomCanvas.width = targetW;
      this.bloomCanvas.height = targetH;
      this.bloomW = targetW;
      this.bloomH = targetH;
    }
  }

  /** Renders all ray segments with additive bloom, 3-pass spectral glow, and photon motes. */
  renderBeams(
    ctx: CanvasRenderingContext2D,
    vp: ViewportTransform,
    segments: RaySegment[],
    bloomStrength: number,
    timeSec: number
  ): void {
    if (segments.length === 0) return;

    // 1. Half-resolution offscreen bloom pass
    if (bloomStrength > 0.01) {
      this.ensureBloomBuffer(vp.cssWidth, vp.cssHeight);
      if (this.bloomCanvas && this.bloomCtx) {
        const bctx = this.bloomCtx;
        bctx.setTransform(1, 0, 0, 1, 0, 0);
        bctx.clearRect(0, 0, this.bloomW, this.bloomH);

        bctx.save();
        bctx.translate(vp.offsetX * 0.5, vp.offsetY * 0.5);
        bctx.scale(vp.scale * 0.5, vp.scale * 0.5);
        bctx.globalCompositeOperation = 'lighter';
        bctx.lineCap = 'round';

        for (let i = 0; i < segments.length; i++) {
          const s = segments[i];
          const intensity = Math.min(1.5, Math.max(0.02, s.intensity));
          const alpha = Math.min(0.65, 0.34 * intensity);
          bctx.strokeStyle = `rgba(${Math.round(s.r)}, ${Math.round(s.g)}, ${Math.round(s.b)}, ${alpha.toFixed(3)})`;
          bctx.lineWidth = (s.insideGlass ? 7.5 : 9.5) + intensity * 5.5;
          bctx.beginPath();
          bctx.moveTo(s.x1, s.y1);
          bctx.lineTo(s.x2, s.y2);
          bctx.stroke();
        }
        bctx.restore();

        // Composite blurred bloom additively onto main canvas
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.min(1.4, Math.max(0, bloomStrength));
        const hasFilter = 'filter' in ctx;
        if (hasFilter) {
          try {
            ctx.filter = 'blur(9px)';
          } catch {
            // Graceful fallback if filter unsupported
          }
        }
        ctx.drawImage(this.bloomCanvas, 0, 0, vp.cssWidth, vp.cssHeight);
        if (hasFilter) {
          try {
            ctx.filter = 'none';
          } catch {
            // Ignore
          }
        }
        ctx.restore();
      }
    }

    // 2. Main canvas 3-pass additive beam strokes
    ctx.save();
    ctx.translate(vp.offsetX, vp.offsetY);
    ctx.scale(vp.scale, vp.scale);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    for (let i = 0; i < segments.length; i++) {
      const s = segments[i];
      const intensity = Math.min(1.5, Math.max(0.01, s.intensity));
      const r = Math.round(s.r);
      const g = Math.round(s.g);
      const b = Math.round(s.b);
      const glassBoost = s.insideGlass ? 0.85 : 1;

      // Pass A: Wide soft aura
      const auraAlpha = Math.min(0.38, 0.19 * intensity * glassBoost);
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${auraAlpha.toFixed(3)})`;
      ctx.lineWidth = 5.4 + intensity * 3.8;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();

      // Pass B: Vibrant spectral body
      const bodyAlpha = Math.min(0.92, 0.62 * intensity * glassBoost);
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${bodyAlpha.toFixed(3)})`;
      ctx.lineWidth = 2.0 + intensity * 1.6;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();

      // Pass C: White-hot inner core proportional to intensity
      if (intensity > 0.14) {
        const coreMix = Math.min(0.85, intensity * 0.65);
        const cr = Math.round(r + (255 - r) * coreMix);
        const cg = Math.round(g + (255 - g) * coreMix);
        const cb = Math.round(b + (255 - b) * coreMix);
        const coreAlpha = Math.min(0.95, 0.45 * intensity);
        ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${coreAlpha.toFixed(3)})`;
        ctx.lineWidth = 0.85 + intensity * 0.75;
        ctx.beginPath();
        ctx.moveTo(s.x1, s.y1);
        ctx.lineTo(s.x2, s.y2);
        ctx.stroke();
      }
    }

    // 3. Animated shimmering photon motes gliding along rays
    const moteSpeed = 115; // world units per second
    const moteSpacing = 92;
    for (let i = 0; i < segments.length; i++) {
      const s = segments[i];
      if (s.intensity < 0.09) continue;
      const dx = s.x2 - s.x1;
      const dy = s.y2 - s.y1;
      const len = Math.hypot(dx, dy);
      if (len < 22) continue;

      const phaseOffset = ((i * 37.3) % moteSpacing) + timeSec * moteSpeed;
      const count = Math.min(5, Math.ceil(len / moteSpacing));
      const r = Math.min(255, Math.round(s.r + (255 - s.r) * 0.55));
      const g = Math.min(255, Math.round(s.g + (255 - s.g) * 0.55));
      const b = Math.min(255, Math.round(s.b + (255 - s.b) * 0.55));

      for (let m = 0; m < count; m++) {
        const distAlong = (phaseOffset + m * moteSpacing) % len;
        const t = distAlong / len;
        // Fade gently near segment endpoints
        const edgeFade = Math.sin(t * Math.PI);
        const alpha = Math.min(0.9, s.intensity * 0.75 * edgeFade);
        if (alpha < 0.04) continue;

        const mx = s.x1 + dx * t;
        const my = s.y1 + dy * t;
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(mx, my, 1.35 + Math.min(1.1, s.intensity * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  /** Renders expanding acoustic ripple rings and floating monospace note badges. */
  renderRipples(
    ctx: CanvasRenderingContext2D,
    vp: ViewportTransform,
    ripples: ActiveRipple[],
    nowMs: number
  ): void {
    if (ripples.length === 0) return;

    // Show note badge only for the newest active ripple per crystal to prevent overlap.
    const latestBadgeByCrystal = new Map<string, { idx: number; createdAtMs: number }>();
    for (let i = 0; i < ripples.length; i++) {
      const rp = ripples[i];
      const elapsed = nowMs - rp.createdAtMs;
      if (elapsed < 0 || elapsed >= rp.durationMs) continue;
      const prev = latestBadgeByCrystal.get(rp.event.crystalId);
      if (!prev || rp.createdAtMs >= prev.createdAtMs) {
        latestBadgeByCrystal.set(rp.event.crystalId, {
          idx: i,
          createdAtMs: rp.createdAtMs,
        });
      }
    }

    ctx.save();
    ctx.translate(vp.offsetX, vp.offsetY);
    ctx.scale(vp.scale, vp.scale);

    for (let i = 0; i < ripples.length; i++) {
      const rp = ripples[i];
      const elapsed = nowMs - rp.createdAtMs;
      if (elapsed < 0 || elapsed >= rp.durationMs) continue;

      const p = elapsed / rp.durationMs;
      const eased = 1 - (1 - p) * (1 - p); // quadratic ease-out
      const fade = (1 - p) * (1 - p);
      const { x, y, r, g, b, noteName, crystalId } = rp.event;
      const cr = Math.round(r);
      const cg = Math.round(g);
      const cb = Math.round(b);

      // Outer primary acoustic wave ring
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${(0.72 * fade).toFixed(3)})`;
      ctx.lineWidth = 2.0 * (1 - p * 0.55);
      ctx.beginPath();
      ctx.arc(x, y, 16 + eased * 78, 0, Math.PI * 2);
      ctx.stroke();

      // Inner harmonic echo ring
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.36 * fade).toFixed(3)})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(x, y, 10 + eased * 48, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Floating crisp monospace note badge drifting gently upward (latest per crystal)
      if (latestBadgeByCrystal.get(crystalId)?.idx !== i) continue;

      const badgeY = y - 24 - eased * 30;
      const textAlpha = Math.min(1, fade * 1.35);
      ctx.save();
      ctx.globalAlpha = textAlpha;
      ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const textW = ctx.measureText(noteName).width;
      const pillW = Math.max(28, textW + 12);
      ctx.fillStyle = 'rgba(8, 10, 18, 0.78)';
      ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, 0.65)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x - pillW * 0.5, badgeY - 9, pillW, 18, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = `rgb(${Math.min(255, cr + 75)}, ${Math.min(255, cg + 75)}, ${Math.min(255, cb + 75)})`;
      ctx.fillText(noteName, x, badgeY + 0.5);
      ctx.restore();
    }

    ctx.restore();
  }

  dispose(): void {
    this.bloomCanvas = null;
    this.bloomCtx = null;
  }
}
