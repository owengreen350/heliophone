import type {
  ChopperElement,
  CrystalElement,
  CurvedMirrorElement,
  LensElement,
  MirrorElement,
  OpticalElement,
  PrismElement,
  SplitterElement,
} from '../types';

export interface Point2D {
  x: number;
  y: number;
}

export interface HitRecord {
  t: number;
  x: number;
  y: number;
  /** Outward surface normal for closed media, or front normal for mirrors/splitters. */
  nx: number;
  ny: number;
  element: OpticalElement;
  /** True when the ray hits an opaque backing or chopper blade and terminates. */
  terminateOnly?: boolean;
}

const MIN_HIT_T = 5e-4;
const TWO_PI = Math.PI * 2;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function normalizeAngleDiff(angle: number): number {
  let a = (angle + Math.PI) % TWO_PI;
  if (a < 0) a += TWO_PI;
  return a - Math.PI;
}

function positiveMod(value: number, modulus: number): number {
  const m = value % modulus;
  return m < 0 ? m + modulus : m;
}

/**
 * Compute an optical element's world orientation in radians at a given simulation time.
 */
export function getElementAngleAtTime(el: OpticalElement, timeSec: number): number {
  return el.angle + el.angularSpeed * timeSec;
}

/**
 * Compute the world-space polygon vertices for a prism at the given angle.
 */
export function getPrismVertices(prism: PrismElement, angle: number): Point2D[] {
  const local: Point2D[] = [];
  const size = Math.max(12, prism.size);

  if (prism.shape === 'equilateral') {
    const r = size / Math.sqrt(3);
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (i * TWO_PI) / 3;
      local.push({ x: r * Math.cos(a), y: r * Math.sin(a) });
    }
  } else if (prism.shape === 'right') {
    const leg = size;
    local.push(
      { x: -leg / 3, y: -leg / 3 },
      { x: (2 * leg) / 3, y: -leg / 3 },
      { x: -leg / 3, y: (2 * leg) / 3 },
    );
  } else {
    // 'diamond': elongated 4-gon
    const rx = size * 0.42;
    const ry = size * 0.72;
    local.push(
      { x: 0, y: -ry },
      { x: rx, y: 0 },
      { x: 0, y: ry },
      { x: -rx, y: 0 },
    );
  }

  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  return local.map((p) => ({
    x: prism.x + p.x * cosA - p.y * sinA,
    y: prism.y + p.x * sinA + p.y * cosA,
  }));
}

/**
 * Compute the world-space polygon vertices for a faceted resonant crystal.
 */
export function getCrystalVertices(crystal: CrystalElement, angle: number): Point2D[] {
  const facets = Math.max(3, Math.round(crystal.facets));
  const r = Math.max(6, crystal.radius);
  const verts: Point2D[] = [];
  for (let i = 0; i < facets; i++) {
    const a = angle + (i * TWO_PI) / facets;
    verts.push({
      x: crystal.x + r * Math.cos(a),
      y: crystal.y + r * Math.sin(a),
    });
  }
  return verts;
}

function intersectRaySegment(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  minT: number = MIN_HIT_T,
): { t: number; x: number; y: number } | null {
  const ex = bx - ax;
  const ey = by - ay;
  const denom = dx * ey - dy * ex;
  if (Math.abs(denom) < 1e-10) return null;

  const qpx = ax - ox;
  const qpy = ay - oy;
  const t = (qpx * ey - qpy * ex) / denom;
  const u = (qpx * dy - qpy * dx) / denom;

  if (t > minT && u >= -1e-6 && u <= 1 + 1e-6) {
    return { t, x: ox + t * dx, y: oy + t * dy };
  }
  return null;
}

function intersectRayCircle(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  cx: number,
  cy: number,
  radius: number,
): [number, number] | null {
  const ocx = ox - cx;
  const ocy = oy - cy;
  const b = ocx * dx + ocy * dy;
  const c = ocx * ocx + ocy * ocy - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const sqrtDisc = Math.sqrt(disc);
  return [-b - sqrtDisc, -b + sqrtDisc];
}

function intersectRayPolygon(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  vertices: Point2D[],
  cx: number,
  cy: number,
  element: OpticalElement,
  frontOnly: boolean,
): HitRecord | null {
  let best: HitRecord | null = null;
  const n = vertices.length;

  for (let i = 0; i < n; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % n];
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const len = Math.hypot(ex, ey);
    if (len < 1e-9) continue;

    let nx = ey / len;
    let ny = -ex / len;
    const mx = (a.x + b.x) * 0.5;
    const my = (a.y + b.y) * 0.5;
    if ((mx - cx) * nx + (my - cy) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }

    if (frontOnly && dx * nx + dy * ny >= 0) {
      continue;
    }

    const hit = intersectRaySegment(ox, oy, dx, dy, a.x, a.y, b.x, b.y);
    if (hit && (!best || hit.t < best.t)) {
      best = {
        t: hit.t,
        x: hit.x,
        y: hit.y,
        nx,
        ny,
        element,
      };
    }
  }

  return best;
}

function intersectMirror(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  mirror: MirrorElement,
  angle: number,
): HitRecord | null {
  const half = Math.max(4, mirror.length * 0.5);
  const tx = Math.cos(angle);
  const ty = Math.sin(angle);
  const ax = mirror.x - half * tx;
  const ay = mirror.y - half * ty;
  const bx = mirror.x + half * tx;
  const by = mirror.y + half * ty;

  const hit = intersectRaySegment(ox, oy, dx, dy, ax, ay, bx, by);
  if (!hit) return null;

  let nx = -ty;
  let ny = tx;
  const dot = dx * nx + dy * ny;

  if (mirror.doubleSided) {
    if (dot > 0) {
      nx = -nx;
      ny = -ny;
    }
    return { t: hit.t, x: hit.x, y: hit.y, nx, ny, element: mirror };
  }

  // Single-sided: front face reflects (dot < 0); back side terminates cleanly.
  return {
    t: hit.t,
    x: hit.x,
    y: hit.y,
    nx,
    ny,
    element: mirror,
    terminateOnly: dot >= 0,
  };
}

function intersectSplitter(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  splitter: SplitterElement,
  angle: number,
): HitRecord | null {
  const half = Math.max(4, splitter.length * 0.5);
  const tx = Math.cos(angle);
  const ty = Math.sin(angle);
  const ax = splitter.x - half * tx;
  const ay = splitter.y - half * ty;
  const bx = splitter.x + half * tx;
  const by = splitter.y + half * ty;

  const hit = intersectRaySegment(ox, oy, dx, dy, ax, ay, bx, by);
  if (!hit) return null;

  let nx = -ty;
  let ny = tx;
  if (dx * nx + dy * ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  return { t: hit.t, x: hit.x, y: hit.y, nx, ny, element: splitter };
}

function intersectCurvedMirror(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  mirror: CurvedMirrorElement,
  angle: number,
): HitRecord | null {
  const R = Math.max(20, mirror.radius);
  const halfSpan = clamp(mirror.arcSpan * 0.5, 0.05, Math.PI * 0.95);
  const fx = Math.cos(angle);
  const fy = Math.sin(angle);

  // (x, y) is the arc midpoint; angle is the front-facing direction.
  const cx = mirror.concave ? mirror.x + R * fx : mirror.x - R * fx;
  const cy = mirror.concave ? mirror.y + R * fy : mirror.y - R * fy;
  const arcCenterAngle = mirror.concave ? angle + Math.PI : angle;

  const roots = intersectRayCircle(ox, oy, dx, dy, cx, cy, R);
  if (!roots) return null;

  for (const t of roots) {
    if (t <= MIN_HIT_T) continue;
    const hx = ox + t * dx;
    const hy = oy + t * dy;
    const theta = Math.atan2(hy - cy, hx - cx);
    if (Math.abs(normalizeAngleDiff(theta - arcCenterAngle)) > halfSpan) {
      continue;
    }

    // Front reflective normal points inward for concave, outward for convex.
    const nx = mirror.concave ? (cx - hx) / R : (hx - cx) / R;
    const ny = mirror.concave ? (cy - hy) / R : (hy - cy) / R;
    const terminateOnly = dx * nx + dy * ny >= 0;

    return {
      t,
      x: hx,
      y: hy,
      nx,
      ny,
      element: mirror,
      terminateOnly,
    };
  }

  return null;
}

function intersectLens(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  lens: LensElement,
  angle: number,
): HitRecord | null {
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const rx = ox - lens.x;
  const ry = oy - lens.y;

  // Transform ray into lens-local (u: optical axis, v: aperture axis) frame.
  const ou = rx * cosA + ry * sinA;
  const ov = -rx * sinA + ry * cosA;
  const du = dx * cosA + dy * sinA;
  const dv = -dx * sinA + dy * cosA;

  const h = Math.max(10, lens.height * 0.5);
  const curv = clamp(lens.curvature, 0.05, 0.95);

  let bestT = Infinity;
  let bestHu = 0;
  let bestHv = 0;
  let bestNu = 0;
  let bestNv = 0;

  const recordCandidate = (t: number, hu: number, hv: number, nu: number, nv: number): void => {
    if (t > MIN_HIT_T && t < bestT) {
      bestT = t;
      bestHu = hu;
      bestHv = hv;
      bestNu = nu;
      bestNv = nv;
    }
  };

  if (lens.lensType === 'convex') {
    const s = h * (0.12 + 0.55 * curv);
    const R = (h * h + s * s) / (2 * s);

    // Right convex surface: circle center (s - R, 0), valid where u >= 0, |v| <= h
    const cRightU = s - R;
    const rootsRight = intersectRayCircle(ou, ov, du, dv, cRightU, 0, R);
    if (rootsRight) {
      for (const t of rootsRight) {
        if (t <= MIN_HIT_T) continue;
        const hu = ou + t * du;
        const hv = ov + t * dv;
        if (hu >= -1e-4 && Math.abs(hv) <= h + 1e-4) {
          recordCandidate(t, hu, hv, (hu - cRightU) / R, hv / R);
        }
      }
    }

    // Left convex surface: circle center (R - s, 0), valid where u <= 0, |v| <= h
    const cLeftU = R - s;
    const rootsLeft = intersectRayCircle(ou, ov, du, dv, cLeftU, 0, R);
    if (rootsLeft) {
      for (const t of rootsLeft) {
        if (t <= MIN_HIT_T) continue;
        const hu = ou + t * du;
        const hv = ov + t * dv;
        if (hu <= 1e-4 && Math.abs(hv) <= h + 1e-4) {
          recordCandidate(t, hu, hv, (hu - cLeftU) / R, hv / R);
        }
      }
    }
  } else {
    // Biconcave lens: two inward arcs + flat top/bottom edges.
    const tMin = Math.max(4, h * 0.12);
    const s = h * (0.08 + 0.36 * curv);
    const edgeHalf = tMin + s;
    const R = (h * h + s * s) / (2 * s);

    // Right inward surface: center (tMin + R, 0), valid where u <= edgeHalf and |v| <= h
    const cRightU = tMin + R;
    const rootsRight = intersectRayCircle(ou, ov, du, dv, cRightU, 0, R);
    if (rootsRight) {
      for (const t of rootsRight) {
        if (t <= MIN_HIT_T) continue;
        const hu = ou + t * du;
        const hv = ov + t * dv;
        if (hu <= edgeHalf + 1e-4 && hu >= tMin - 1e-4 && Math.abs(hv) <= h + 1e-4) {
          recordCandidate(t, hu, hv, (cRightU - hu) / R, -hv / R);
        }
      }
    }

    // Left inward surface: center (-(tMin + R), 0), valid where u >= -edgeHalf and |v| <= h
    const cLeftU = -(tMin + R);
    const rootsLeft = intersectRayCircle(ou, ov, du, dv, cLeftU, 0, R);
    if (rootsLeft) {
      for (const t of rootsLeft) {
        if (t <= MIN_HIT_T) continue;
        const hu = ou + t * du;
        const hv = ov + t * dv;
        if (hu >= -edgeHalf - 1e-4 && hu <= -tMin + 1e-4 && Math.abs(hv) <= h + 1e-4) {
          recordCandidate(t, hu, hv, (cLeftU - hu) / R, -hv / R);
        }
      }
    }

    // Flat top edge (-edgeHalf, -h) -> (+edgeHalf, -h)
    const topHit = intersectRaySegment(ou, ov, du, dv, -edgeHalf, -h, edgeHalf, -h);
    if (topHit) {
      recordCandidate(topHit.t, topHit.x, topHit.y, 0, -1);
    }

    // Flat bottom edge (-edgeHalf, +h) -> (+edgeHalf, +h)
    const botHit = intersectRaySegment(ou, ov, du, dv, -edgeHalf, h, edgeHalf, h);
    if (botHit) {
      recordCandidate(botHit.t, botHit.x, botHit.y, 0, 1);
    }
  }

  if (!Number.isFinite(bestT)) return null;

  return {
    t: bestT,
    x: lens.x + bestHu * cosA - bestHv * sinA,
    y: lens.y + bestHu * sinA + bestHv * cosA,
    nx: bestNu * cosA - bestNv * sinA,
    ny: bestNu * sinA + bestNv * cosA,
    element: lens,
  };
}

function intersectChopper(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  chopper: ChopperElement,
  angle: number,
): HitRecord | null {
  const R = Math.max(8, chopper.radius);
  const roots = intersectRayCircle(ox, oy, dx, dy, chopper.x, chopper.y, R);
  if (!roots) return null;

  const tEntry = roots[0];
  if (tEntry <= MIN_HIT_T) return null;

  const hx = ox + tEntry * dx;
  const hy = oy + tEntry * dy;
  const nx = (hx - chopper.x) / R;
  const ny = (hy - chopper.y) / R;

  // Only test blade occlusion on entry from outside the wheel.
  if (dx * nx + dy * ny >= 0) return null;

  const slots = Math.max(1, Math.round(chopper.slots));
  const dutyCycle = clamp(chopper.dutyCycle, 0.05, 0.95);
  const slotPitch = TWO_PI / slots;
  const theta = positiveMod(Math.atan2(hy - chopper.y, hx - chopper.x) - angle, TWO_PI);
  const phase = theta % slotPitch;

  // Inside an open slot -> ray passes freely.
  if (phase < slotPitch * dutyCycle) {
    return null;
  }

  // Opaque blade -> terminate cleanly on the blade edge.
  return {
    t: tEntry,
    x: hx,
    y: hy,
    nx,
    ny,
    element: chopper,
    terminateOnly: true,
  };
}

/**
 * Find the nearest optical intersection along ray (ox, oy) + t * (dx, dy).
 */
export function findNearestHit(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  elements: OpticalElement[],
  angles: Map<string, number>,
): HitRecord | null {
  let closest: HitRecord | null = null;

  for (const el of elements) {
    if (el.kind === 'emitter') continue;
    const angle = angles.get(el.id) ?? el.angle;
    let hit: HitRecord | null = null;

    switch (el.kind) {
      case 'prism': {
        const verts = getPrismVertices(el, angle);
        hit = intersectRayPolygon(ox, oy, dx, dy, verts, el.x, el.y, el, false);
        break;
      }
      case 'mirror':
        hit = intersectMirror(ox, oy, dx, dy, el, angle);
        break;
      case 'curved-mirror':
        hit = intersectCurvedMirror(ox, oy, dx, dy, el, angle);
        break;
      case 'lens':
        hit = intersectLens(ox, oy, dx, dy, el, angle);
        break;
      case 'splitter':
        hit = intersectSplitter(ox, oy, dx, dy, el, angle);
        break;
      case 'chopper':
        hit = intersectChopper(ox, oy, dx, dy, el, angle);
        break;
      case 'crystal': {
        const verts = getCrystalVertices(el, angle);
        hit = intersectRayPolygon(ox, oy, dx, dy, verts, el.x, el.y, el, true);
        break;
      }
    }

    if (hit && (!closest || hit.t < closest.t)) {
      closest = hit;
    }
  }

  return closest;
}
