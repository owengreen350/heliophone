import {
  BENCH_HEIGHT,
  BENCH_WIDTH,
  type ChopperElement,
  type CrystalElement,
  type CrystalIllumination,
  type CurvedMirrorElement,
  type EmitterElement,
  type LensElement,
  type MirrorElement,
  type OpticalElement,
  type PrismElement,
  type SplitterElement,
} from '../types';
import { getElementAngleAtTime, getPrismVertices, wavelengthToRgb } from '../optics';
import { midiToNoteName, midiToWavelength } from '../audio';
import {
  getCurvedMirrorArc,
  getRotationHandlePos,
  type ViewportTransform,
} from './viewport';

const BRASS_LIGHT = '#e8c987';
const BRASS_MID = '#b8914a';
const BRASS_DARK = '#5e4722';

/** Draws the obsidian laboratory bench, radial lamp vignette, etched grid, and center compass. */
export function drawBenchBackground(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform
): void {
  const { cssWidth, cssHeight, scale, offsetX, offsetY } = vp;

  // Deep midnight obsidian canvas base
  ctx.fillStyle = '#06080f';
  ctx.fillRect(0, 0, cssWidth, cssHeight);

  // Subtle radial laboratory lamp vignette
  const cx = cssWidth * 0.5;
  const cy = cssHeight * 0.48;
  const maxR = Math.hypot(cssWidth, cssHeight) * 0.6;
  const vig = ctx.createRadialGradient(cx, cy, maxR * 0.08, cx, cy, maxR);
  vig.addColorStop(0, 'rgba(26, 36, 60, 0.34)');
  vig.addColorStop(0.55, 'rgba(11, 16, 28, 0.16)');
  vig.addColorStop(1, 'rgba(2, 3, 7, 0.85)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, cssWidth, cssHeight);

  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);

  // Bench plate subtle boundary
  ctx.strokeStyle = 'rgba(196, 170, 120, 0.09)';
  ctx.lineWidth = 1;
  ctx.strokeRect(0, 0, BENCH_WIDTH, BENCH_HEIGHT);

  // Corner brass calibration ticks
  const tick = 14;
  ctx.strokeStyle = 'rgba(218, 185, 125, 0.28)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  // Top-left
  ctx.moveTo(0, tick); ctx.lineTo(0, 0); ctx.lineTo(tick, 0);
  // Top-right
  ctx.moveTo(BENCH_WIDTH - tick, 0); ctx.lineTo(BENCH_WIDTH, 0); ctx.lineTo(BENCH_WIDTH, tick);
  // Bottom-left
  ctx.moveTo(0, BENCH_HEIGHT - tick); ctx.lineTo(0, BENCH_HEIGHT); ctx.lineTo(tick, BENCH_HEIGHT);
  // Bottom-right
  ctx.moveTo(BENCH_WIDTH - tick, BENCH_HEIGHT); ctx.lineTo(BENCH_WIDTH, BENCH_HEIGHT); ctx.lineTo(BENCH_WIDTH, BENCH_HEIGHT - tick);
  ctx.stroke();

  // Faint etched minor grid (40u)
  ctx.strokeStyle = 'rgba(196, 170, 120, 0.024)';
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  for (let x = 40; x < BENCH_WIDTH; x += 40) {
    if (x % 160 === 0) continue;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, BENCH_HEIGHT);
  }
  for (let y = 40; y < BENCH_HEIGHT; y += 40) {
    if (y % 160 === 0) continue;
    ctx.moveTo(0, y);
    ctx.lineTo(BENCH_WIDTH, y);
  }
  ctx.stroke();

  // Etched major grid (160u)
  ctx.strokeStyle = 'rgba(196, 170, 120, 0.05)';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  for (let x = 160; x < BENCH_WIDTH; x += 160) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, BENCH_HEIGHT);
  }
  for (let y = 160; y < BENCH_HEIGHT; y += 160) {
    ctx.moveTo(0, y);
    ctx.lineTo(BENCH_WIDTH, y);
  }
  ctx.stroke();

  // Subtle polar compass crosshair in center
  const bx = BENCH_WIDTH * 0.5;
  const by = BENCH_HEIGHT * 0.5;
  ctx.strokeStyle = 'rgba(196, 170, 120, 0.04)';
  ctx.lineWidth = 1;
  for (const r of [90, 190, 300]) {
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(bx - 330, by);
  ctx.lineTo(bx + 330, by);
  ctx.moveTo(bx, by - 330);
  ctx.lineTo(bx, by + 330);
  ctx.stroke();

  // Compass degree ticks along middle circle
  ctx.beginPath();
  for (let deg = 0; deg < 360; deg += 15) {
    const rad = (deg * Math.PI) / 180;
    const inner = deg % 45 === 0 ? 182 : 186;
    ctx.moveTo(bx + Math.cos(rad) * inner, by + Math.sin(rad) * inner);
    ctx.lineTo(bx + Math.cos(rad) * 194, by + Math.sin(rad) * 194);
  }
  ctx.stroke();

  ctx.restore();
}

function getEmitterColor(el: EmitterElement): { r: number; g: number; b: number } {
  switch (el.spectrum) {
    case 'white':
      return { r: 255, g: 244, b: 224 };
    case 'warm':
      return { r: 255, g: 168, b: 92 };
    case 'cool':
      return { r: 120, g: 210, b: 255 };
    case 'monochrome':
      return wavelengthToRgb(el.wavelength);
  }
}

function drawEmitter(
  ctx: CanvasRenderingContext2D,
  el: EmitterElement,
  angle: number,
  timeSec: number,
  highlighted: boolean
): void {
  const col = getEmitterColor(el);
  const shuttered = el.intensity <= 0.005;
  const pulse =
    el.pulseHz > 0 ? 0.45 + 0.55 * Math.sin(Math.PI * 2 * el.pulseHz * timeSec) : 1;
  const glowAlpha = shuttered ? 0 : Math.min(1, 0.45 + 0.55 * el.intensity * pulse);

  ctx.save();
  ctx.translate(el.x, el.y);
  ctx.rotate(angle);

  // Subtle ambient aperture glow (only when shutter is open)
  if (!shuttered) {
    const apertureGlow = ctx.createRadialGradient(18, 0, 2, 18, 0, 28);
    apertureGlow.addColorStop(
      0,
      `rgba(${col.r}, ${col.g}, ${col.b}, ${(0.55 * glowAlpha).toFixed(3)})`
    );
    apertureGlow.addColorStop(1, `rgba(${col.r}, ${col.g}, ${col.b}, 0)`);
    ctx.fillStyle = apertureGlow;
    ctx.beginPath();
    ctx.arc(18, 0, 28, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cylindrical dark-brass housing
  const bodyGrad = ctx.createLinearGradient(0, -13, 0, 13);
  bodyGrad.addColorStop(0, '#2c2720');
  bodyGrad.addColorStop(0.28, '#4a3d2a');
  bodyGrad.addColorStop(0.55, '#191b22');
  bodyGrad.addColorStop(1, '#0e1017');

  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = highlighted ? BRASS_LIGHT : 'rgba(205, 174, 114, 0.65)';
  ctx.lineWidth = highlighted ? 1.6 : 1.1;
  ctx.beginPath();
  ctx.roundRect(-24, -12, 38, 24, 4);
  ctx.fill();
  ctx.stroke();

  // Machined brass collar rings & knurled rear cap
  ctx.fillStyle = BRASS_MID;
  ctx.fillRect(-26, -9, 4, 18);
  ctx.fillStyle = 'rgba(232, 201, 135, 0.75)';
  ctx.fillRect(-8, -12.5, 3, 25);
  ctx.fillRect(8, -12.5, 3, 25);

  // Cooling fins
  ctx.strokeStyle = 'rgba(184, 145, 74, 0.45)';
  ctx.lineWidth = 1;
  for (const fx of [-18, -14, -10]) {
    ctx.beginPath();
    ctx.moveTo(fx, -10);
    ctx.lineTo(fx, 10);
    ctx.stroke();
  }

  // Front bezel nozzle
  ctx.fillStyle = '#242731';
  ctx.strokeStyle = BRASS_LIGHT;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.roundRect(14, -9, 6, 18, 2);
  ctx.fill();
  ctx.stroke();

  // Front aperture lens (or closed dark brass shutter when intensity <= 0.005)
  if (shuttered) {
    ctx.fillStyle = '#0c0e15';
    ctx.strokeStyle = 'rgba(184, 145, 74, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(20, 0, 2.2, 6.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Subtle shutter iris seam
    ctx.strokeStyle = `rgba(${col.r}, ${col.g}, ${col.b}, 0.22)`;
    ctx.beginPath();
    ctx.moveTo(19.5, -5);
    ctx.lineTo(19.5, 5);
    ctx.stroke();
  } else {
    ctx.fillStyle = `rgba(${col.r}, ${col.g}, ${col.b}, ${glowAlpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(20, 0, 2.5, 7.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawPrism(
  ctx: CanvasRenderingContext2D,
  el: PrismElement,
  angle: number,
  highlighted: boolean
): void {
  const verts = getPrismVertices(el, angle);
  if (verts.length < 3) return;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(verts[0].x, verts[0].y);
  for (let i = 1; i < verts.length; i++) {
    ctx.lineTo(verts[i].x, verts[i].y);
  }
  ctx.closePath();

  // Icy translucent optical glass fill
  const r = el.size * 0.75;
  const glassGrad = ctx.createLinearGradient(
    el.x - r,
    el.y - r,
    el.x + r,
    el.y + r
  );
  glassGrad.addColorStop(0, 'rgba(175, 222, 255, 0.17)');
  glassGrad.addColorStop(0.5, 'rgba(115, 175, 235, 0.08)');
  glassGrad.addColorStop(1, 'rgba(195, 235, 255, 0.15)');
  ctx.fillStyle = glassGrad;
  ctx.fill();

  // Internal bevel glint clipped inside polygon
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = 'rgba(235, 248, 255, 0.18)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(verts[0].x, verts[0].y);
  ctx.lineTo(el.x, el.y);
  ctx.lineTo(verts[1].x, verts[1].y);
  ctx.stroke();

  // Subtle caustic shimmer corner
  const caustic = ctx.createRadialGradient(
    verts[0].x,
    verts[0].y,
    1,
    verts[0].x,
    verts[0].y,
    r * 0.85
  );
  caustic.addColorStop(0, 'rgba(160, 235, 255, 0.2)');
  caustic.addColorStop(0.45, 'rgba(195, 165, 255, 0.07)');
  caustic.addColorStop(1, 'rgba(120, 200, 255, 0)');
  ctx.fillStyle = caustic;
  ctx.fillRect(el.x - r * 1.5, el.y - r * 1.5, r * 3, r * 3);
  ctx.restore();

  // Crisp refractive edge highlight
  ctx.strokeStyle = highlighted
    ? 'rgba(230, 246, 255, 0.92)'
    : 'rgba(195, 230, 255, 0.65)';
  ctx.lineWidth = highlighted ? 1.8 : 1.35;
  ctx.stroke();

  // Micro brass corner pins
  ctx.fillStyle = 'rgba(218, 185, 125, 0.65)';
  for (const v of verts) {
    ctx.beginPath();
    ctx.arc(v.x, v.y, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawMirror(
  ctx: CanvasRenderingContext2D,
  el: MirrorElement,
  angle: number,
  highlighted: boolean
): void {
  const half = el.length * 0.5;
  ctx.save();
  ctx.translate(el.x, el.y);
  // Segment runs along local X axis (tangent (cos(a), sin(a)));
  // reflective front normal is +Y ((-sin(a), cos(a))), backing is -Y.
  ctx.rotate(angle);

  // Rear obsidian & brass backing (unless double-sided, where both sides reflect)
  if (!el.doubleSided) {
    ctx.fillStyle = '#141720';
    ctx.strokeStyle = highlighted ? BRASS_LIGHT : BRASS_MID;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-half, -7, el.length, 6, 2);
    ctx.fill();
    ctx.stroke();

    // Diagonal hatch lines on backing
    ctx.strokeStyle = 'rgba(212, 175, 108, 0.35)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let x = -half + 4; x < half - 2; x += 7) {
      ctx.moveTo(x, -6.5);
      ctx.lineTo(x + 4, -1.5);
    }
    ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(180, 220, 255, 0.16)';
    ctx.fillRect(-half, -2.5, el.length, 5);
  }

  // Bright silver front reflective edge (+Y side)
  ctx.strokeStyle = highlighted ? '#ffffff' : '#dceeff';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-half, 0.5);
  ctx.lineTo(half, 0.5);
  ctx.stroke();

  if (el.doubleSided) {
    ctx.beginPath();
    ctx.moveTo(-half, -2);
    ctx.lineTo(half, -2);
    ctx.stroke();
  }

  // Brass end mount caps
  ctx.fillStyle = BRASS_LIGHT;
  ctx.fillRect(-half - 2, -6, 4, 8);
  ctx.fillRect(half - 2, -6, 4, 8);

  ctx.restore();
}

function drawCurvedMirror(
  ctx: CanvasRenderingContext2D,
  el: CurvedMirrorElement,
  angle: number,
  highlighted: boolean
): void {
  const arc = getCurvedMirrorArc(el, angle);
  const sign = el.concave ? 1 : -1;
  // Backing offset sits behind the reflective surface relative to (cx, cy).
  const backOffset = sign * 4.5;

  ctx.save();

  // Backing dark brass arc
  ctx.strokeStyle = highlighted ? BRASS_LIGHT : 'rgba(165, 132, 74, 0.85)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.arc(arc.cx, arc.cy, el.radius + backOffset, arc.startAngle, arc.endAngle);
  ctx.stroke();

  // Hatched backing texture
  ctx.strokeStyle = 'rgba(20, 22, 30, 0.85)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([3, 4]);
  ctx.beginPath();
  ctx.arc(arc.cx, arc.cy, el.radius + backOffset, arc.startAngle, arc.endAngle);
  ctx.stroke();
  ctx.setLineDash([]);

  // Bright silvered reflective front surface
  ctx.strokeStyle = highlighted ? '#ffffff' : '#e4f2ff';
  ctx.lineWidth = 2.3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(arc.cx, arc.cy, el.radius, arc.startAngle, arc.endAngle);
  ctx.stroke();

  // Brass end lugs
  for (const a of [arc.startAngle, arc.endAngle]) {
    const px = arc.cx + Math.cos(a) * (el.radius + backOffset * 0.5);
    const py = arc.cy + Math.sin(a) * (el.radius + backOffset * 0.5);
    ctx.fillStyle = BRASS_LIGHT;
    ctx.beginPath();
    ctx.arc(px, py, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawLens(
  ctx: CanvasRenderingContext2D,
  el: LensElement,
  angle: number,
  highlighted: boolean
): void {
  const h = Math.max(10, el.height * 0.5);
  const curv = Math.max(0.05, Math.min(0.95, el.curvature));

  ctx.save();
  ctx.translate(el.x, el.y);
  ctx.rotate(angle);

  ctx.beginPath();
  if (el.lensType === 'convex') {
    const s = h * (0.12 + 0.55 * curv);
    const R = (h * h + s * s) / (2 * s);
    const alpha = Math.atan2(h, R - s);
    ctx.arc(s - R, 0, R, -alpha, alpha, false);
    ctx.arc(R - s, 0, R, Math.PI - alpha, Math.PI + alpha, false);
  } else {
    const tMin = Math.max(4, h * 0.12);
    const s = h * (0.08 + 0.36 * curv);
    const edgeHalf = tMin + s;
    const R = (h * h + s * s) / (2 * s);
    const alpha = Math.atan2(h, R - s);
    ctx.moveTo(-edgeHalf, -h);
    ctx.lineTo(edgeHalf, -h);
    ctx.arc(tMin + R, 0, R, Math.PI + alpha, Math.PI - alpha, true);
    ctx.lineTo(-edgeHalf, h);
    ctx.arc(-(tMin + R), 0, R, alpha, -alpha, true);
  }
  ctx.closePath();

  const glassGrad = ctx.createLinearGradient(-16, -h, 16, h);
  glassGrad.addColorStop(0, 'rgba(175, 228, 255, 0.22)');
  glassGrad.addColorStop(0.5, 'rgba(110, 185, 245, 0.09)');
  glassGrad.addColorStop(1, 'rgba(205, 240, 255, 0.2)');
  ctx.fillStyle = glassGrad;
  ctx.fill();

  // Subtle vertical specular glint inside lens
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = 'rgba(235, 248, 255, 0.25)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-3, -h * 0.72);
  ctx.quadraticCurveTo(-1, 0, -3, h * 0.72);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = highlighted
    ? 'rgba(232, 247, 255, 0.94)'
    : 'rgba(180, 225, 255, 0.68)';
  ctx.lineWidth = highlighted ? 1.7 : 1.3;
  ctx.stroke();

  // Brass pole calipers
  ctx.fillStyle = BRASS_MID;
  ctx.strokeStyle = BRASS_LIGHT;
  ctx.lineWidth = 0.8;
  for (const py of [-h, h]) {
    ctx.beginPath();
    ctx.roundRect(-5, py - 2.5, 10, 5, 1.5);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function drawSplitter(
  ctx: CanvasRenderingContext2D,
  el: SplitterElement,
  angle: number,
  highlighted: boolean
): void {
  const half = el.length * 0.5;
  ctx.save();
  ctx.translate(el.x, el.y);
  // Segment runs along local X axis (tangent (cos(a), sin(a))).
  ctx.rotate(angle);

  // Thin glass substrate halo
  ctx.strokeStyle = 'rgba(130, 225, 245, 0.22)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-half, 0);
  ctx.lineTo(half, 0);
  ctx.stroke();

  // Semi-silvered cyan-gold dashed core
  ctx.strokeStyle = highlighted ? '#aef2ff' : 'rgba(145, 230, 248, 0.85)';
  ctx.lineWidth = 1.9;
  ctx.setLineDash([7, 4]);
  ctx.beginPath();
  ctx.moveTo(-half, 0);
  ctx.lineTo(half, 0);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(232, 198, 128, 0.75)';
  ctx.lineDashOffset = 5.5;
  ctx.beginPath();
  ctx.moveTo(-half, 0);
  ctx.lineTo(half, 0);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;

  // Machined brass end caps
  ctx.fillStyle = BRASS_MID;
  ctx.strokeStyle = BRASS_LIGHT;
  ctx.lineWidth = 0.9;
  for (const px of [-half - 3, half - 3]) {
    ctx.beginPath();
    ctx.roundRect(px, -4.5, 6, 9, 1.5);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function drawChopper(
  ctx: CanvasRenderingContext2D,
  el: ChopperElement,
  angle: number,
  highlighted: boolean
): void {
  const slots = Math.max(2, Math.round(el.slots));
  const pitch = (Math.PI * 2) / slots;
  const openSpan = pitch * Math.min(0.88, Math.max(0.12, el.dutyCycle));

  ctx.save();
  ctx.translate(el.x, el.y);
  ctx.rotate(angle);

  // Subtle open aperture field
  ctx.fillStyle = 'rgba(12, 15, 24, 0.35)';
  ctx.beginPath();
  ctx.arc(0, 0, el.radius, 0, Math.PI * 2);
  ctx.fill();

  // Machined spoked brass blades (opaque sectors)
  const bladeGrad = ctx.createRadialGradient(0, 0, 6, 0, 0, el.radius);
  bladeGrad.addColorStop(0, '#4d3b1e');
  bladeGrad.addColorStop(0.55, '#99773f');
  bladeGrad.addColorStop(1, '#5d4723');

  ctx.fillStyle = bladeGrad;
  ctx.strokeStyle = highlighted ? BRASS_LIGHT : 'rgba(218, 185, 125, 0.72)';
  ctx.lineWidth = 1;

  for (let i = 0; i < slots; i++) {
    const bladeStart = i * pitch + openSpan;
    const bladeEnd = (i + 1) * pitch;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, el.radius - 2, bladeStart, bladeEnd);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Outer machined brass ring
  ctx.strokeStyle = highlighted ? '#f5dca4' : BRASS_MID;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, el.radius - 1.5, 0, Math.PI * 2);
  ctx.stroke();

  // Inner hub & hex axle nut
  ctx.fillStyle = '#1b1d25';
  ctx.strokeStyle = BRASS_LIGHT;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = BRASS_LIGHT;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const px = Math.cos(a) * 4.5;
    const py = Math.sin(a) * 4.5;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawCrystal(
  ctx: CanvasRenderingContext2D,
  el: CrystalElement,
  angle: number,
  illum: CrystalIllumination | undefined,
  highlighted: boolean
): void {
  const facets = Math.max(4, Math.min(12, Math.round(el.facets)));
  const energy = illum ? Math.min(1.5, illum.energy) : 0;
  const hasFixedMidi = typeof el.fixedMidi === 'number';
  const rgb = hasFixedMidi
    ? wavelengthToRgb(midiToWavelength(el.fixedMidi!))
    : illum && energy > 0.01
      ? wavelengthToRgb(illum.dominantWavelength)
      : { r: 170, g: 215, b: 255 };

  ctx.save();
  ctx.translate(el.x, el.y);

  // Subtle harmonic aura when illuminated
  if (energy > 0.02) {
    const auraR = el.radius * (1.8 + Math.min(1.2, energy * 0.9));
    const aura = ctx.createRadialGradient(0, 0, el.radius * 0.25, 0, 0, auraR);
    aura.addColorStop(
      0,
      `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Math.min(0.55, 0.22 + energy * 0.32).toFixed(3)})`
    );
    aura.addColorStop(1, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0)`);
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, auraR, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.rotate(angle);

  // Outer crystal polygon
  const outer: Array<{ x: number; y: number }> = [];
  const inner: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < facets; i++) {
    const a = (i / facets) * Math.PI * 2;
    outer.push({ x: Math.cos(a) * el.radius, y: Math.sin(a) * el.radius });
    inner.push({
      x: Math.cos(a + 0.12) * el.radius * 0.48,
      y: Math.sin(a + 0.12) * el.radius * 0.48,
    });
  }

  ctx.beginPath();
  ctx.moveTo(outer[0].x, outer[0].y);
  for (let i = 1; i < facets; i++) {
    ctx.lineTo(outer[i].x, outer[i].y);
  }
  ctx.closePath();

  const bodyGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, el.radius);
  const baseIdleAlpha = hasFixedMidi ? 0.22 : 0.14;
  const coreAlpha = Math.min(0.88, baseIdleAlpha + energy * 0.58);
  bodyGrad.addColorStop(0, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${coreAlpha.toFixed(3)})`);
  bodyGrad.addColorStop(
    0.7,
    `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${((hasFixedMidi ? 0.13 : 0.08) + energy * 0.22).toFixed(3)})`
  );
  bodyGrad.addColorStop(1, 'rgba(18, 26, 44, 0.35)');
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Metallic wire outline
  ctx.strokeStyle =
    energy > 0.05
      ? `rgba(${Math.min(255, rgb.r + 65)}, ${Math.min(255, rgb.g + 65)}, ${Math.min(255, rgb.b + 65)}, 0.95)`
      : highlighted
        ? BRASS_LIGHT
        : hasFixedMidi
          ? `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.72)`
          : 'rgba(205, 220, 242, 0.72)';
  ctx.lineWidth = highlighted ? 1.8 : 1.3;
  ctx.stroke();

  // Internal facet lattice lines
  ctx.strokeStyle =
    energy > 0.05
      ? `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.55)`
      : hasFixedMidi
        ? `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.36)`
        : 'rgba(218, 185, 125, 0.34)';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  for (let i = 0; i < facets; i++) {
    const next = (i + 1) % facets;
    ctx.moveTo(outer[i].x, outer[i].y);
    ctx.lineTo(inner[i].x, inner[i].y);
    ctx.lineTo(inner[next].x, inner[next].y);
  }
  ctx.stroke();

  // Center jewel point
  ctx.fillStyle = energy > 0.05 ? '#ffffff' : 'rgba(218, 185, 125, 0.5)';
  ctx.beginPath();
  ctx.arc(0, 0, energy > 0.05 ? 2.4 : 1.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Subtle engraved note label centered below tuned crystals (upright)
  if (hasFixedMidi) {
    const noteLabel = midiToNoteName(el.fixedMidi!);
    ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle =
      energy > 0.05 ? 'rgba(255, 255, 255, 0.96)' : 'rgba(218, 185, 125, 0.55)';
    ctx.fillText(noteLabel, 0, el.radius + 5);
  }

  ctx.restore();
}

/** Draws all optical elements onto the bench in world space. */
export function drawOpticalElements(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  elements: OpticalElement[],
  selectedId: string | null,
  hoveredId: string | null,
  illuminationMap: Record<string, CrystalIllumination>,
  timeSec: number
): void {
  ctx.save();
  ctx.translate(vp.offsetX, vp.offsetY);
  ctx.scale(vp.scale, vp.scale);

  for (const el of elements) {
    const angle = getElementAngleAtTime(el, timeSec);
    const highlighted = el.id === selectedId || el.id === hoveredId;

    switch (el.kind) {
      case 'emitter':
        drawEmitter(ctx, el, angle, timeSec, highlighted);
        break;
      case 'prism':
        drawPrism(ctx, el, angle, highlighted);
        break;
      case 'mirror':
        drawMirror(ctx, el, angle, highlighted);
        break;
      case 'curved-mirror':
        drawCurvedMirror(ctx, el, angle, highlighted);
        break;
      case 'lens':
        drawLens(ctx, el, angle, highlighted);
        break;
      case 'splitter':
        drawSplitter(ctx, el, angle, highlighted);
        break;
      case 'chopper':
        drawChopper(ctx, el, angle, highlighted);
        break;
      case 'crystal':
        drawCrystal(ctx, el, angle, illuminationMap[el.id], highlighted);
        break;
    }
  }

  ctx.restore();
}

/** Draws the etched brass protractor ring & draggable rotation handle around the selected element. */
export function drawSelectionOverlay(
  ctx: CanvasRenderingContext2D,
  vp: ViewportTransform,
  el: OpticalElement,
  timeSec: number,
  hoverKnob: boolean,
  isRotating: boolean
): void {
  const angle = getElementAngleAtTime(el, timeSec);
  const handle = getRotationHandlePos(el, timeSec);

  ctx.save();
  ctx.translate(vp.offsetX, vp.offsetY);
  ctx.scale(vp.scale, vp.scale);

  // Subtle dashed protractor circle
  ctx.strokeStyle = 'rgba(224, 188, 122, 0.36)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.arc(el.x, el.y, handle.ringRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Protractor degree ticks around ring
  ctx.strokeStyle = 'rgba(224, 188, 122, 0.5)';
  ctx.beginPath();
  for (let deg = 0; deg < 360; deg += 15) {
    const rad = (deg * Math.PI) / 180;
    const len = deg % 45 === 0 ? 5.5 : 3;
    const r0 = handle.ringRadius - len * 0.5;
    const r1 = handle.ringRadius + len * 0.5;
    ctx.moveTo(el.x + Math.cos(rad) * r0, el.y + Math.sin(rad) * r0);
    ctx.lineTo(el.x + Math.cos(rad) * r1, el.y + Math.sin(rad) * r1);
  }
  ctx.stroke();

  // Radial pointer line to knob
  ctx.strokeStyle = 'rgba(232, 201, 135, 0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(el.x, el.y);
  ctx.lineTo(handle.x, handle.y);
  ctx.stroke();

  // Draggable brass rotation knob
  const knobR = hoverKnob || isRotating ? 7.2 : 6;
  const knobGrad = ctx.createRadialGradient(
    handle.x - 1.5,
    handle.y - 1.5,
    1,
    handle.x,
    handle.y,
    knobR
  );
  knobGrad.addColorStop(0, '#fff0c7');
  knobGrad.addColorStop(0.55, BRASS_LIGHT);
  knobGrad.addColorStop(1, BRASS_DARK);

  if (hoverKnob || isRotating) {
    ctx.fillStyle = 'rgba(232, 201, 135, 0.28)';
    ctx.beginPath();
    ctx.arc(handle.x, handle.y, knobR + 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = knobGrad;
  ctx.strokeStyle = '#18130a';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(handle.x, handle.y, knobR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Crisp degree readout next to knob while rotating
  if (isRotating || hoverKnob) {
    const deg = (((angle * 180) / Math.PI) % 360 + 360) % 360;
    const label = `${Math.round(deg)}°`;
    ctx.font = '600 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tx = handle.x + Math.cos(angle) * 18;
    const ty = handle.y + Math.sin(angle) * 18;
    ctx.fillStyle = 'rgba(8, 10, 18, 0.85)';
    ctx.beginPath();
    ctx.roundRect(tx - 17, ty - 8, 34, 16, 4);
    ctx.fill();
    ctx.fillStyle = BRASS_LIGHT;
    ctx.fillText(label, tx, ty + 0.5);
  }

  ctx.restore();
}
