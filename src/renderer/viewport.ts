import {
  BENCH_HEIGHT,
  BENCH_WIDTH,
  type CurvedMirrorElement,
  type OpticalElement,
} from '../types';
import { getElementAngleAtTime, getPrismVertices } from '../optics';

export interface ViewportTransform {
  cssWidth: number;
  cssHeight: number;
  dpr: number;
  scale: number;
  offsetX: number;
  offsetY: number;
}

export interface WorldPoint {
  x: number;
  y: number;
}

/**
 * Computes the centered scale-to-fit transform mapping virtual
 * BENCH_WIDTH x BENCH_HEIGHT world coordinates into the canvas CSS size.
 */
export function computeViewport(canvas: HTMLCanvasElement): ViewportTransform {
  const rect = canvas.getBoundingClientRect();
  const cssWidth = Math.max(1, rect.width || canvas.clientWidth || 1200);
  const cssHeight = Math.max(1, rect.height || canvas.clientHeight || 760);
  const dpr = Math.min(Math.max(1, window.devicePixelRatio || 1), 2.5);

  const padX = Math.min(48, cssWidth * 0.04);
  const padY = Math.min(56, cssHeight * 0.06);
  const availW = Math.max(100, cssWidth - padX * 2);
  const availH = Math.max(100, cssHeight - padY * 2);
  const scale = Math.min(availW / BENCH_WIDTH, availH / BENCH_HEIGHT);

  const offsetX = (cssWidth - BENCH_WIDTH * scale) / 2;
  const offsetY = (cssHeight - BENCH_HEIGHT * scale) / 2;

  return { cssWidth, cssHeight, dpr, scale, offsetX, offsetY };
}

/** Converts pointer client coordinates into virtual bench world coordinates. */
export function screenToWorld(
  vp: ViewportTransform,
  clientX: number,
  clientY: number,
  rect: DOMRect
): WorldPoint {
  const sx = clientX - rect.left;
  const sy = clientY - rect.top;
  return {
    x: (sx - vp.offsetX) / vp.scale,
    y: (sy - vp.offsetY) / vp.scale,
  };
}

/** Converts virtual bench world coordinates into canvas CSS coordinates. */
export function worldToScreen(
  vp: ViewportTransform,
  wx: number,
  wy: number
): WorldPoint {
  return {
    x: vp.offsetX + wx * vp.scale,
    y: vp.offsetY + wy * vp.scale,
  };
}

/** Returns a generous outer radius in world units for sizing the selection ring. */
export function getElementOuterRadius(el: OpticalElement): number {
  switch (el.kind) {
    case 'emitter':
      return 34;
    case 'prism':
      return el.size * 0.72 + 10;
    case 'mirror':
      return el.length * 0.5 + 10;
    case 'curved-mirror': {
      const halfSpan = Math.min(Math.PI * 0.48, Math.max(0.15, el.arcSpan * 0.5));
      const chordHalf = el.radius * Math.sin(halfSpan);
      const sagitta = el.radius * (1 - Math.cos(halfSpan));
      return Math.max(30, Math.hypot(chordHalf, sagitta) + 10);
    }
    case 'lens':
      return Math.max(30, el.height * 0.5 + 10);
    case 'splitter':
      return el.length * 0.5 + 10;
    case 'chopper':
      return el.radius + 10;
    case 'crystal':
      return el.radius + 12;
  }
}

/** Returns the world position of the brass rotation handle and protractor radius. */
export function getRotationHandlePos(
  el: OpticalElement,
  timeSec: number
): { x: number; y: number; ringRadius: number } {
  const angle = getElementAngleAtTime(el, timeSec);
  const ringRadius = Math.max(38, getElementOuterRadius(el) + 16);
  return {
    x: el.x + Math.cos(angle) * ringRadius,
    y: el.y + Math.sin(angle) * ringRadius,
    ringRadius,
  };
}

/** Checks whether world coordinates fall inside the brass rotation knob. */
export function hitTestRotationHandle(
  el: OpticalElement,
  wx: number,
  wy: number,
  timeSec: number,
  scale: number
): boolean {
  const handle = getRotationHandlePos(el, timeSec);
  const hitRadius = Math.max(13, 14 / Math.max(0.35, scale));
  return Math.hypot(wx - handle.x, wy - handle.y) <= hitRadius;
}

function pointInPolygon(
  px: number,
  py: number,
  verts: Array<{ x: number; y: number }>
): boolean {
  let inside = false;
  for (let i = 0, j = verts.length - 1; i < verts.length; j = i++) {
    const xi = verts[i].x;
    const yi = verts[i].y;
    const xj = verts[j].x;
    const yj = verts[j].y;
    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/** Computes the arc center and angular span for a curved mirror centered on (el.x, el.y). */
export function getCurvedMirrorArc(
  el: CurvedMirrorElement,
  angle: number
): { cx: number; cy: number; startAngle: number; endAngle: number; facingAngle: number } {
  // Element position (el.x, el.y) sits at the midpoint of the mirror arc;
  // angle is the optical facing normal of the reflective surface.
  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  const sign = el.concave ? 1 : -1;
  const cx = el.x + dirX * el.radius * sign;
  const cy = el.y + dirY * el.radius * sign;
  const midAngle = Math.atan2(el.y - cy, el.x - cx);
  const halfSpan = Math.min(Math.PI * 0.48, Math.max(0.1, el.arcSpan * 0.5));
  return {
    cx,
    cy,
    startAngle: midAngle - halfSpan,
    endAngle: midAngle + halfSpan,
    facingAngle: angle,
  };
}

function normalizeAngleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Hit-tests a single optical element in world coordinates. */
export function hitTestElement(
  el: OpticalElement,
  wx: number,
  wy: number,
  timeSec: number
): boolean {
  const angle = getElementAngleAtTime(el, timeSec);

  switch (el.kind) {
    case 'emitter': {
      const dx = wx - el.x;
      const dy = wy - el.y;
      const cos = Math.cos(-angle);
      const sin = Math.sin(-angle);
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;
      return lx >= -28 && lx <= 24 && Math.abs(ly) <= 18;
    }

    case 'prism': {
      const verts = getPrismVertices(el, angle);
      if (pointInPolygon(wx, wy, verts)) return true;
      for (let i = 0; i < verts.length; i++) {
        const a = verts[i];
        const b = verts[(i + 1) % verts.length];
        if (distToSegment(wx, wy, a.x, a.y, b.x, b.y) <= 8) return true;
      }
      return false;
    }

    case 'mirror':
    case 'splitter': {
      const half = el.length * 0.5;
      // Segment runs along tangent (cos(angle), sin(angle)).
      const tx = Math.cos(angle);
      const ty = Math.sin(angle);
      const x1 = el.x - tx * half;
      const y1 = el.y - ty * half;
      const x2 = el.x + tx * half;
      const y2 = el.y + ty * half;
      return distToSegment(wx, wy, x1, y1, x2, y2) <= 12;
    }

    case 'curved-mirror': {
      const arc = getCurvedMirrorArc(el, angle);
      const r = Math.hypot(wx - arc.cx, wy - arc.cy);
      if (Math.abs(r - el.radius) > 14) return false;
      const theta = Math.atan2(wy - arc.cy, wx - arc.cx);
      const mid = (arc.startAngle + arc.endAngle) * 0.5;
      const half = (arc.endAngle - arc.startAngle) * 0.5;
      return Math.abs(normalizeAngleDiff(theta, mid)) <= half + 0.08;
    }

    case 'lens': {
      const dx = wx - el.x;
      const dy = wy - el.y;
      const cos = Math.cos(-angle);
      const sin = Math.sin(-angle);
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;
      const halfH = el.height * 0.5 + 8;
      const halfW = Math.max(16, el.height * 0.24);
      return Math.abs(lx) <= halfW && Math.abs(ly) <= halfH;
    }

    case 'chopper':
      return Math.hypot(wx - el.x, wy - el.y) <= el.radius + 8;

    case 'crystal':
      return Math.hypot(wx - el.x, wy - el.y) <= el.radius + 10;
  }
}

/** Returns the topmost element at the given world coordinates, or null. */
export function findTopElementAt(
  elements: OpticalElement[],
  wx: number,
  wy: number,
  timeSec: number
): OpticalElement | null {
  for (let i = elements.length - 1; i >= 0; i--) {
    if (hitTestElement(elements[i], wx, wy, timeSec)) {
      return elements[i];
    }
  }
  return null;
}
