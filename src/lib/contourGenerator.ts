import type { AttachmentType } from '../types/project';

export interface Point2D {
  x: number;
  y: number;
}

export interface SilhouetteContourResult {
  outerContour: Point2D[];
  extraHole: { cx: number; cy: number; radius: number } | null;
}

const EDT_INF = 1e12;

function edt1d(
  f: Float64Array,
  stride: number,
  offset: number,
  n: number,
  d: Float64Array,
  v: Int32Array,
  z: Float64Array,
): void {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;

  for (let q = 1; q < n; q++) {
    const fq = f[offset + q * stride];
    const q2 = q * q;
    let s = 0;
    while (true) {
      const r = v[k];
      const fr = f[offset + r * stride];
      s = (fq + q2 - (fr + r * r)) / (2 * q - 2 * r);
      if (s <= z[k]) {
        k--;
      } else {
        break;
      }
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }

  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) {
      k++;
    }
    const r = v[k];
    const dx = q - r;
    d[offset + q * stride] = dx * dx + f[offset + r * stride];
  }
}

/**
 * Exact 2D Euclidean Distance Transform (Felzenszwalb & Huttenlocher 2012).
 * Returns Euclidean distance in mm from `mask === 1` pixels (0 on `mask === 1`,
 * `1e9` everywhere if no pixel has `mask === 1`).
 */
export function computeExactEdt(
  mask: Uint8Array,
  gw: number,
  gh: number,
  step: number,
): Float64Array {
  const total = gw * gh;
  const out = new Float64Array(total);
  if (total === 0) return out;

  let hasSeed = false;
  const f = new Float64Array(total);
  for (let i = 0; i < total; i++) {
    if (mask[i] === 1) {
      f[i] = 0;
      hasSeed = true;
    } else {
      f[i] = EDT_INF;
    }
  }

  if (!hasSeed) {
    out.fill(1e9);
    return out;
  }

  const tmp = new Float64Array(total);
  const maxDim = Math.max(gw, gh);
  const v = new Int32Array(maxDim);
  const z = new Float64Array(maxDim + 1);

  // 1D EDT along columns
  for (let ix = 0; ix < gw; ix++) {
    edt1d(f, gw, ix, gh, tmp, v, z);
  }

  // 1D EDT along rows
  for (let iy = 0; iy < gh; iy++) {
    edt1d(tmp, 1, iy * gw, gw, out, v, z);
  }

  for (let i = 0; i < total; i++) {
    out[i] = Math.sqrt(Math.max(0, out[i])) * step;
  }

  return out;
}

function interpEdge(va: number, vb: number): number {
  const denom = va - vb;
  if (Math.abs(denom) < 1e-12) return 0.5;
  const t = va / denom;
  return Math.max(0.02, Math.min(0.98, t));
}

function cleanDuplicatePoints(pts: Point2D[], eps = 1e-6): Point2D[] {
  const out: Point2D[] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > eps) {
      out.push(p);
    }
  }
  if (out.length > 1) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) <= eps) {
      out.pop();
    }
  }
  return out;
}

function computeSignedArea(pts: Point2D[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    sum += p.x * q.y - q.x * p.y;
  }
  return sum * 0.5;
}

const MS_TABLE: ReadonlyArray<ReadonlyArray<[number, number]>> = [
  [], // 0
  [[0, 3]], // 1: BL in
  [[1, 0]], // 2: BR in
  [[1, 3]], // 3: BL, BR in
  [[2, 1]], // 4: TR in
  [], // 5: saddle (handled dynamically)
  [[2, 0]], // 6: BR, TR in
  [[2, 3]], // 7: BL, BR, TR in
  [[3, 2]], // 8: TL in
  [[0, 2]], // 9: BL, TL in
  [], // 10: saddle (handled dynamically)
  [[1, 2]], // 11: BL, BR, TL in
  [[3, 1]], // 12: TL, TR in
  [[0, 1]], // 13: BL, TL, TR in
  [[3, 0]], // 14: BR, TL, TR in
  [], // 15
];

/**
 * Marching Squares iso-contour extractor at `field === 0` (`field >= 0` is inside).
 * Uses asymptotic decider on saddles and returns the largest CCW closed loop.
 */
export function extractLargestCcwContour(
  field: Float64Array,
  gw: number,
  gh: number,
  originX: number,
  originY: number,
  step: number,
): Point2D[] {
  const edges = new Map<string, string>();
  const coords = new Map<string, Point2D>();

  const resolveEdge = (
    edgeId: number,
    ix: number,
    iy: number,
    v0: number,
    v1: number,
    v2: number,
    v3: number,
  ): { key: string; pt: Point2D } => {
    switch (edgeId) {
      case 0:
        return {
          key: `H:${ix}:${iy}`,
          pt: {
            x: originX + (ix + interpEdge(v0, v1)) * step,
            y: originY + iy * step,
          },
        };
      case 1:
        return {
          key: `V:${ix + 1}:${iy}`,
          pt: {
            x: originX + (ix + 1) * step,
            y: originY + (iy + interpEdge(v1, v2)) * step,
          },
        };
      case 2:
        return {
          key: `H:${ix}:${iy + 1}`,
          pt: {
            x: originX + (ix + interpEdge(v3, v2)) * step,
            y: originY + (iy + 1) * step,
          },
        };
      default:
        return {
          key: `V:${ix}:${iy}`,
          pt: {
            x: originX + ix * step,
            y: originY + (iy + interpEdge(v0, v3)) * step,
          },
        };
    }
  };

  for (let iy = 0; iy < gh - 1; iy++) {
    const row0 = iy * gw;
    const row1 = (iy + 1) * gw;
    for (let ix = 0; ix < gw - 1; ix++) {
      const v0 = field[row0 + ix];
      const v1 = field[row0 + ix + 1];
      const v2 = field[row1 + ix + 1];
      const v3 = field[row1 + ix];

      const mask =
        (v0 >= 0 ? 1 : 0) |
        (v1 >= 0 ? 2 : 0) |
        (v2 >= 0 ? 4 : 0) |
        (v3 >= 0 ? 8 : 0);

      if (mask === 0 || mask === 15) continue;

      let segments: ReadonlyArray<[number, number]>;
      if (mask === 5) {
        segments =
          v0 * v2 - v1 * v3 >= 0
            ? [
                [0, 1],
                [2, 3],
              ]
            : [
                [0, 3],
                [2, 1],
              ];
      } else if (mask === 10) {
        segments =
          v1 * v3 - v0 * v2 >= 0
            ? [
                [1, 2],
                [3, 0],
              ]
            : [
                [1, 0],
                [3, 2],
              ];
      } else {
        segments = MS_TABLE[mask];
      }

      for (const [eFrom, eTo] of segments) {
        const from = resolveEdge(eFrom, ix, iy, v0, v1, v2, v3);
        const to = resolveEdge(eTo, ix, iy, v0, v1, v2, v3);
        coords.set(from.key, from.pt);
        coords.set(to.key, to.pt);
        edges.set(from.key, to.key);
      }
    }
  }

  const visited = new Set<string>();
  let bestLoop: Point2D[] = [];
  let bestArea = 0;

  for (const startKey of edges.keys()) {
    if (visited.has(startKey)) continue;

    const rawPts: Point2D[] = [];
    let cur: string | undefined = startKey;
    let closed = false;

    while (cur !== undefined && !visited.has(cur)) {
      visited.add(cur);
      const pt = coords.get(cur);
      if (pt) rawPts.push(pt);
      cur = edges.get(cur);
      if (cur === startKey) {
        closed = true;
        break;
      }
    }

    if (!closed) continue;
    const cleaned = cleanDuplicatePoints(rawPts, 1e-6);
    if (cleaned.length < 3) continue;

    const area = computeSignedArea(cleaned);
    if (area > bestArea) {
      bestArea = area;
      bestLoop = cleaned;
    }
  }

  return bestLoop;
}

function pointToSegmentDistSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-18) {
    const ex = px - ax;
    const ey = py - ay;
    return ex * ex + ey * ey;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  const ex = px - projX;
  const ey = py - projY;
  return ex * ex + ey * ey;
}

function rdpOpen(pts: Point2D[], start: number, end: number, epsSq: number, keep: Uint8Array): void {
  if (end - start < 2) return;

  const a = pts[start];
  const b = pts[end];
  let maxDistSq = -1;
  let maxIdx = -1;

  for (let i = start + 1; i < end; i++) {
    const p = pts[i];
    const dSq = pointToSegmentDistSq(p.x, p.y, a.x, a.y, b.x, b.y);
    if (dSq > maxDistSq) {
      maxDistSq = dSq;
      maxIdx = i;
    }
  }

  if (maxIdx !== -1 && maxDistSq > epsSq) {
    keep[maxIdx] = 1;
    rdpOpen(pts, start, maxIdx, epsSq, keep);
    rdpOpen(pts, maxIdx, end, epsSq, keep);
  }
}

function simplifyClosedLoopRdp(pts: Point2D[], epsilon: number): Point2D[] {
  const n = pts.length;
  if (n <= 4 || epsilon <= 0) return pts;

  // Split at vertex farthest from pts[0] so closed-loop simplification has stable anchors
  let splitIdx = 1;
  let maxDistSq = -1;
  const p0 = pts[0];
  for (let i = 1; i < n; i++) {
    const dx = pts[i].x - p0.x;
    const dy = pts[i].y - p0.y;
    const dSq = dx * dx + dy * dy;
    if (dSq > maxDistSq) {
      maxDistSq = dSq;
      splitIdx = i;
    }
  }

  const epsSq = epsilon * epsilon;
  const arc1 = pts.slice(0, splitIdx + 1);
  const keep1 = new Uint8Array(arc1.length);
  keep1[0] = 1;
  keep1[arc1.length - 1] = 1;
  rdpOpen(arc1, 0, arc1.length - 1, epsSq, keep1);

  const arc2 = [...pts.slice(splitIdx), pts[0]];
  const keep2 = new Uint8Array(arc2.length);
  keep2[0] = 1;
  keep2[arc2.length - 1] = 1;
  rdpOpen(arc2, 0, arc2.length - 1, epsSq, keep2);

  const simplified: Point2D[] = [];
  for (let i = 0; i < arc1.length - 1; i++) {
    if (keep1[i]) simplified.push(arc1[i]);
  }
  for (let i = 0; i < arc2.length - 1; i++) {
    if (keep2[i]) simplified.push(arc2[i]);
  }

  const cleaned = cleanDuplicatePoints(simplified, 1e-6);
  return cleaned.length >= 3 ? cleaned : pts;
}

export function isPointInsidePolygon(px: number, py: number, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToPolygonBoundary(px: number, py: number, poly: Point2D[]): number {
  let minDistSq = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dSq = pointToSegmentDistSq(px, py, a.x, a.y, b.x, b.y);
    if (dSq < minDistSq) minDistSq = dSq;
  }
  return Math.sqrt(minDistSq);
}

function segmentsIntersect(
  a: Point2D,
  b: Point2D,
  c: Point2D,
  d: Point2D,
): boolean {
  if (
    Math.max(a.x, b.x) < Math.min(c.x, d.x) ||
    Math.max(c.x, d.x) < Math.min(a.x, b.x) ||
    Math.max(a.y, b.y) < Math.min(c.y, d.y) ||
    Math.max(c.y, d.y) < Math.min(a.y, b.y)
  ) {
    return false;
  }

  const orient = (p: Point2D, q: Point2D, r: Point2D): number =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);

  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);

  if ((o1 > 0 && o2 < 0 || o1 < 0 && o2 > 0) && (o3 > 0 && o4 < 0 || o3 < 0 && o4 > 0)) {
    return true;
  }

  const onSeg = (p: Point2D, q: Point2D, r: Point2D): boolean =>
    Math.abs(orient(p, q, r)) <= 1e-9 &&
    r.x >= Math.min(p.x, q.x) - 1e-9 &&
    r.x <= Math.max(p.x, q.x) + 1e-9 &&
    r.y >= Math.min(p.y, q.y) - 1e-9 &&
    r.y <= Math.max(p.y, q.y) + 1e-9;

  return onSeg(a, b, c) || onSeg(a, b, d) || onSeg(c, d, a) || onSeg(c, d, b);
}

function hasSelfIntersection(poly: Point2D[]): boolean {
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = poly[j];
      const d = poly[(j + 1) % n];
      if (segmentsIntersect(a, b, c, d)) return true;
    }
  }
  return false;
}

function isContourValidForGridAndHole(
  contour: Point2D[],
  gridBoundaryLoop: Point2D[],
  extraHole: { cx: number; cy: number; radius: number } | null,
  minGridClearance = 0.15,
): boolean {
  if (contour.length < 3 || computeSignedArea(contour) <= 0) return false;
  if (hasSelfIntersection(contour)) return false;

  for (let i = 0; i < gridBoundaryLoop.length; i++) {
    const p = gridBoundaryLoop[i];
    if (!isPointInsidePolygon(p.x, p.y, contour)) return false;
    if (distToPolygonBoundary(p.x, p.y, contour) < minGridClearance) return false;

    const q = gridBoundaryLoop[(i + 1) % gridBoundaryLoop.length];
    for (let j = 0; j < contour.length; j++) {
      if (segmentsIntersect(p, q, contour[j], contour[(j + 1) % contour.length])) {
        return false;
      }
    }
  }

  if (extraHole) {
    if (!isPointInsidePolygon(extraHole.cx, extraHole.cy, contour)) return false;
    if (distToPolygonBoundary(extraHole.cx, extraHole.cy, contour) < extraHole.radius + 0.8) {
      return false;
    }
  }

  return true;
}

function rasterizeBaseMask(
  inGrid: Uint8Array,
  holeCols: number,
  holeRows: number,
  stitchCols: number,
  stitchRows: number,
  pitch: number,
  originX: number,
  originY: number,
  step: number,
  gw: number,
  gh: number,
): Uint8Array {
  const baseMask = new Uint8Array(gw * gh);
  const halfPitch = pitch * 0.5;

  for (let hgy = 0; hgy < holeRows; hgy++) {
    const hy = (stitchRows / 2 - (stitchRows - hgy)) * pitch;
    const y0 = hy - halfPitch;
    const y1 = hy + halfPitch;
    let iyMin = Math.max(0, Math.ceil((y0 - originY) / step - 1e-9));
    let iyMax = Math.min(gh - 1, Math.floor((y1 - originY) / step + 1e-9));
    if (iyMin > iyMax) {
      const iyNearest = Math.max(0, Math.min(gh - 1, Math.round((hy - originY) / step)));
      iyMin = iyNearest;
      iyMax = iyNearest;
    }

    for (let hc = 0; hc < holeCols; hc++) {
      if (inGrid[hgy * holeCols + hc] !== 1) continue;

      const hx = (hc - stitchCols / 2) * pitch;
      const x0 = hx - halfPitch;
      const x1 = hx + halfPitch;
      let ixMin = Math.max(0, Math.ceil((x0 - originX) / step - 1e-9));
      let ixMax = Math.min(gw - 1, Math.floor((x1 - originX) / step + 1e-9));
      if (ixMin > ixMax) {
        const ixNearest = Math.max(0, Math.min(gw - 1, Math.round((hx - originX) / step)));
        ixMin = ixNearest;
        ixMax = ixNearest;
      }

      for (let iy = iyMin; iy <= iyMax; iy++) {
        const rowOff = iy * gw;
        for (let ix = ixMin; ix <= ixMax; ix++) {
          baseMask[rowOff + ix] = 1;
        }
      }
    }
  }

  return baseMask;
}

export function rasterizeFreehandMask(
  freehandWorldLoops: Point2D[][],
  gw: number,
  gh: number,
  originX: number,
  originY: number,
  step: number,
): Uint8Array {
  const mask = new Uint8Array(gw * gh);
  const xs: number[] = [];

  for (const loop of freehandWorldLoops) {
    const n = loop.length;
    if (n < 3) continue;

    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of loop) {
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }

    const iyStart = Math.max(0, Math.floor((minY - originY) / step));
    const iyEnd = Math.min(gh - 1, Math.ceil((maxY - originY) / step));

    for (let iy = iyStart; iy <= iyEnd; iy++) {
      const wy = originY + iy * step;
      xs.length = 0;

      for (let i = 0, j = n - 1; i < n; j = i++) {
        const yi = loop[i].y;
        const yj = loop[j].y;
        if ((yi > wy) !== (yj > wy)) {
          const xi = loop[i].x;
          const xj = loop[j].x;
          xs.push(xi + ((wy - yi) * (xj - xi)) / (yj - yi));
        }
      }

      if (xs.length < 2) continue;
      xs.sort((a, b) => a - b);

      const rowOff = iy * gw;
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const ixMin = Math.max(0, Math.ceil((xs[k] - originX) / step));
        const ixMax = Math.min(gw - 1, Math.floor((xs[k + 1] - originX) / step));
        for (let ix = ixMin; ix <= ixMax; ix++) {
          mask[rowOff + ix] = 1;
        }
      }
    }
  }

  return mask;
}

export function smoothFreehandLoop(rawPoints: Point2D[]): Point2D[] {
  let pts = cleanDuplicatePoints(rawPoints, 0.06);
  if (pts.length < 3) return pts;

  for (let pass = 0; pass < 2; pass++) {
    const next: Point2D[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      next.push({
        x: 0.75 * a.x + 0.25 * b.x,
        y: 0.75 * a.y + 0.25 * b.y,
      });
      next.push({
        x: 0.25 * a.x + 0.75 * b.x,
        y: 0.25 * a.y + 0.75 * b.y,
      });
    }
    pts = next;
  }

  return simplifyClosedLoopRdp(pts, 0.06);
}

export function buildSilhouetteOuterContour(params: {
  inGrid: Uint8Array;
  holeCols: number;
  holeRows: number;
  stitchCols: number;
  stitchRows: number;
  pitch: number;
  border: number;
  attachment: AttachmentType;
  attachmentAngleDeg?: number;
  gridBoundaryLoop: Point2D[];
}): SilhouetteContourResult {
  const {
    inGrid,
    holeCols,
    holeRows,
    stitchCols,
    stitchRows,
    pitch,
    border,
    attachment,
    attachmentAngleDeg = 90,
    gridBoundaryLoop,
  } = params;

  let step = Math.max(0.18, Math.min(0.6, pitch / 4, border / 3));
  const rFillet = Math.min(border * 0.55, 2.4);

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of gridBoundaryLoop) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  let extraHole: { cx: number; cy: number; radius: number } | null = null;
  let tabR = 0;

  if (attachment === 'keychain' || attachment === 'hanger') {
    const normAngle = Number.isFinite(attachmentAngleDeg)
      ? ((attachmentAngleDeg % 360) + 360) % 360
      : 90;
    const rad = (normAngle * Math.PI) / 180;
    const ux = Math.cos(rad);
    const uy = Math.sin(rad);

    let maxProj = -Infinity;
    for (const p of gridBoundaryLoop) {
      const proj = p.x * ux + p.y * uy;
      if (proj > maxProj) maxProj = proj;
    }

    const extremePts: Point2D[] = [];
    let sumX = 0;
    let sumY = 0;
    for (const p of gridBoundaryLoop) {
      const proj = p.x * ux + p.y * uy;
      if (proj >= maxProj - 0.15) {
        extremePts.push(p);
        sumX += p.x;
        sumY += p.y;
      }
    }

    let anchorX = (minX + maxX) * 0.5;
    let anchorY = (minY + maxY) * 0.5;
    if (extremePts.length > 0) {
      const avgX = sumX / extremePts.length;
      const avgY = sumY / extremePts.length;
      let minDistSq = Infinity;
      let closestPt = extremePts[0];
      for (const p of extremePts) {
        const dx = p.x - avgX;
        const dy = p.y - avgY;
        const dSq = dx * dx + dy * dy;
        if (dSq < minDistSq) {
          minDistSq = dSq;
          closestPt = p;
        }
      }
      if (minDistSq <= 1.0) {
        anchorX = avgX;
        anchorY = avgY;
      } else {
        anchorX = closestPt.x;
        anchorY = closestPt.y;
      }
    }

    const isKeychain = attachment === 'keychain';
    tabR = isKeychain ? 6.0 : 5.5;
    const holeR = isKeychain ? 2.25 : 2.0;
    const tabCenterX = anchorX + ux * (border + 2.6);
    const tabCenterY = anchorY + uy * (border + 2.6);
    extraHole = { cx: tabCenterX, cy: tabCenterY, radius: holeR };
  }

  const basePad = border + rFillet + 4.0 + 3 * step;
  let sdfMinX = minX - basePad;
  let sdfMaxX = maxX + basePad;
  let sdfMinY = minY - basePad;
  let sdfMaxY = maxY + basePad;
  if (extraHole) {
    const tabPad = tabR + rFillet + 4.0 + 3 * step;
    sdfMinX = Math.min(sdfMinX, extraHole.cx - tabPad);
    sdfMaxX = Math.max(sdfMaxX, extraHole.cx + tabPad);
    sdfMinY = Math.min(sdfMinY, extraHole.cy - tabPad);
    sdfMaxY = Math.max(sdfMaxY, extraHole.cy + tabPad);
  }
  const originX = sdfMinX;
  const originY = sdfMinY;
  const totalW = sdfMaxX - sdfMinX;
  const totalH = sdfMaxY - sdfMinY;

  let gw = Math.ceil(totalW / step) + 1;
  let gh = Math.ceil(totalH / step) + 1;
  if (gw * gh > 110_000) {
    step *= Math.sqrt((gw * gh) / 110_000);
    gw = Math.ceil(totalW / step) + 1;
    gh = Math.ceil(totalH / step) + 1;
  }

  const totalPixels = gw * gh;
  const baseMask = rasterizeBaseMask(
    inGrid,
    holeCols,
    holeRows,
    stitchCols,
    stitchRows,
    pitch,
    originX,
    originY,
    step,
    gw,
    gh,
  );

  const distFromGrid = computeExactEdt(baseMask, gw, gh, step);
  const dilateThreshold = border + rFillet;
  const tabRadius = tabR + rFillet;

  const outsideMask = new Uint8Array(totalPixels);
  for (let iy = 0; iy < gh; iy++) {
    const wy = originY + iy * step;
    const rowOff = iy * gw;
    for (let ix = 0; ix < gw; ix++) {
      const idx = rowOff + ix;
      let inside = distFromGrid[idx] <= dilateThreshold;
      if (!inside && extraHole) {
        const wx = originX + ix * step;
        if (Math.hypot(wx - extraHole.cx, wy - extraHole.cy) <= tabRadius) {
          inside = true;
        }
      }
      outsideMask[idx] = inside ? 0 : 1;
    }
  }

  const distFromOutside = computeExactEdt(outsideMask, gw, gh, step);
  const field = new Float64Array(totalPixels);
  for (let i = 0; i < totalPixels; i++) {
    field[i] = distFromOutside[i] - rFillet;
  }

  const rawContour = extractLargestCcwContour(field, gw, gh, originX, originY, step);

  const minGridClearance = Math.min(0.15, border * 0.2);

  const simplifiedDefault = simplifyClosedLoopRdp(rawContour, 0.14);
  if (isContourValidForGridAndHole(simplifiedDefault, gridBoundaryLoop, extraHole, minGridClearance)) {
    return { outerContour: simplifiedDefault, extraHole };
  }

  const simplifiedFine = simplifyClosedLoopRdp(rawContour, 0.05);
  if (isContourValidForGridAndHole(simplifiedFine, gridBoundaryLoop, extraHole, minGridClearance)) {
    return { outerContour: simplifiedFine, extraHole };
  }

  if (
    extraHole &&
    (!isPointInsidePolygon(extraHole.cx, extraHole.cy, rawContour) ||
      distToPolygonBoundary(extraHole.cx, extraHole.cy, rawContour) < extraHole.radius + 0.5)
  ) {
    extraHole = null;
  }

  return { outerContour: rawContour, extraHole };
}

export function buildFreehandOuterContour(params: {
  inGrid: Uint8Array;
  holeCols: number;
  holeRows: number;
  stitchCols: number;
  stitchRows: number;
  pitch: number;
  border: number;
  attachment: AttachmentType;
  attachmentAngleDeg?: number;
  gridBoundaryLoop: Point2D[];
  freehandWorldLoops?: Point2D[][];
  freehandWorldPts?: Point2D[];
}): SilhouetteContourResult {
  const {
    inGrid,
    holeCols,
    holeRows,
    stitchCols,
    stitchRows,
    pitch,
    border,
    attachment,
    attachmentAngleDeg = 90,
    gridBoundaryLoop,
    freehandWorldLoops,
    freehandWorldPts,
  } = params;

  const worldLoops: Point2D[][] =
    freehandWorldLoops && freehandWorldLoops.length > 0
      ? freehandWorldLoops
      : freehandWorldPts && freehandWorldPts.length > 0
        ? [freehandWorldPts]
        : [];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of gridBoundaryLoop) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  for (const loop of worldLoops) {
    for (const p of loop) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  }

  const baseStep = Math.max(0.18, Math.min(0.55, pitch / 4, Math.max(0.6, border) / 3));
  const rFillet = Math.min(0.8, Math.max(0.35, border * 0.35));
  const minSafeOffset = Math.max(0.6, Math.min(border, 1.0));

  const pad = rFillet + (attachment !== 'none' ? 14 : 4) + 3 * baseStep;
  let sdfMinX = minX - pad;
  let sdfMaxX = maxX + pad;
  let sdfMinY = minY - pad;
  let sdfMaxY = maxY + pad;

  const computeGridSpec = (sMinX: number, sMaxX: number, sMinY: number, sMaxY: number) => {
    const totalW = sMaxX - sMinX;
    const totalH = sMaxY - sMinY;
    let curStep = baseStep;
    let curGw = Math.ceil(totalW / curStep) + 1;
    let curGh = Math.ceil(totalH / curStep) + 1;
    if (curGw * curGh > 110_000) {
      curStep *= Math.sqrt((curGw * curGh) / 110_000);
      curGw = Math.ceil(totalW / curStep) + 1;
      curGh = Math.ceil(totalH / curStep) + 1;
    }
    return { originX: sMinX, originY: sMinY, step: curStep, gw: curGw, gh: curGh };
  };

  const buildCoreMask = (
    curOriginX: number,
    curOriginY: number,
    curStep: number,
    curGw: number,
    curGh: number,
  ): Uint8Array => {
    const baseMask = rasterizeBaseMask(
      inGrid,
      holeCols,
      holeRows,
      stitchCols,
      stitchRows,
      pitch,
      curOriginX,
      curOriginY,
      curStep,
      curGw,
      curGh,
    );
    const distFromGrid = computeExactEdt(baseMask, curGw, curGh, curStep);
    const freehandMask = rasterizeFreehandMask(
      worldLoops,
      curGw,
      curGh,
      curOriginX,
      curOriginY,
      curStep,
    );
    const total = curGw * curGh;
    const mask = new Uint8Array(total);
    for (let i = 0; i < total; i++) {
      if (freehandMask[i] === 1 || distFromGrid[i] <= minSafeOffset) {
        mask[i] = 1;
      }
    }
    return mask;
  };

  let { originX, originY, step, gw, gh } = computeGridSpec(sdfMinX, sdfMaxX, sdfMinY, sdfMaxY);
  let coreMask = buildCoreMask(originX, originY, step, gw, gh);

  let extraHole: { cx: number; cy: number; radius: number } | null = null;
  let tabR = 0;

  if (attachment === 'keychain' || attachment === 'hanger') {
    const normAngle = Number.isFinite(attachmentAngleDeg)
      ? ((attachmentAngleDeg % 360) + 360) % 360
      : 90;
    const rad = (normAngle * Math.PI) / 180;
    const ux = Math.cos(rad);
    const uy = Math.sin(rad);

    let maxProj = -Infinity;
    for (let iy = 0; iy < gh; iy++) {
      const wy = originY + iy * step;
      const rowOff = iy * gw;
      for (let ix = 0; ix < gw; ix++) {
        if (coreMask[rowOff + ix] !== 1) continue;
        const wx = originX + ix * step;
        const proj = wx * ux + wy * uy;
        if (proj > maxProj) maxProj = proj;
      }
    }

    let anchorX = (minX + maxX) * 0.5;
    let anchorY = (minY + maxY) * 0.5;
    if (Number.isFinite(maxProj)) {
      const projThresh = maxProj - Math.max(0.4, step * 1.2);
      const extremePts: Point2D[] = [];
      let sumX = 0;
      let sumY = 0;
      for (let iy = 0; iy < gh; iy++) {
        const wy = originY + iy * step;
        const rowOff = iy * gw;
        for (let ix = 0; ix < gw; ix++) {
          if (coreMask[rowOff + ix] !== 1) continue;
          const wx = originX + ix * step;
          if (wx * ux + wy * uy >= projThresh) {
            extremePts.push({ x: wx, y: wy });
            sumX += wx;
            sumY += wy;
          }
        }
      }

      if (extremePts.length > 0) {
        const avgX = sumX / extremePts.length;
        const avgY = sumY / extremePts.length;
        let minDistSq = Infinity;
        let closestPt = extremePts[0];
        for (const p of extremePts) {
          const dx = p.x - avgX;
          const dy = p.y - avgY;
          const dSq = dx * dx + dy * dy;
          if (dSq < minDistSq) {
            minDistSq = dSq;
            closestPt = p;
          }
        }
        if (minDistSq <= 1.0) {
          anchorX = avgX;
          anchorY = avgY;
        } else {
          anchorX = closestPt.x;
          anchorY = closestPt.y;
        }
      }
    }

    const isKeychain = attachment === 'keychain';
    tabR = isKeychain ? 6.0 : 5.5;
    const holeR = isKeychain ? 2.25 : 2.0;
    const tabCenterX = anchorX + ux * 2.6;
    const tabCenterY = anchorY + uy * 2.6;
    extraHole = { cx: tabCenterX, cy: tabCenterY, radius: holeR };

    const tabReqPad = tabR + rFillet + 3 * step;
    const gridMaxX = originX + (gw - 1) * step;
    const gridMaxY = originY + (gh - 1) * step;
    if (
      tabCenterX - tabReqPad < originX ||
      tabCenterX + tabReqPad > gridMaxX ||
      tabCenterY - tabReqPad < originY ||
      tabCenterY + tabReqPad > gridMaxY
    ) {
      sdfMinX = Math.min(sdfMinX, tabCenterX - tabReqPad);
      sdfMaxX = Math.max(sdfMaxX, tabCenterX + tabReqPad);
      sdfMinY = Math.min(sdfMinY, tabCenterY - tabReqPad);
      sdfMaxY = Math.max(sdfMaxY, tabCenterY + tabReqPad);
      ({ originX, originY, step, gw, gh } = computeGridSpec(sdfMinX, sdfMaxX, sdfMinY, sdfMaxY));
      coreMask = buildCoreMask(originX, originY, step, gw, gh);
    }
  }

  const distFromCore = computeExactEdt(coreMask, gw, gh, step);
  const tabRadius = tabR + rFillet;
  const totalPixels = gw * gh;
  const outsideMask = new Uint8Array(totalPixels);

  for (let iy = 0; iy < gh; iy++) {
    const wy = originY + iy * step;
    const rowOff = iy * gw;
    for (let ix = 0; ix < gw; ix++) {
      const idx = rowOff + ix;
      let inside = distFromCore[idx] <= rFillet;
      if (!inside && extraHole) {
        const wx = originX + ix * step;
        if (Math.hypot(wx - extraHole.cx, wy - extraHole.cy) <= tabRadius) {
          inside = true;
        }
      }
      outsideMask[idx] = inside ? 0 : 1;
    }
  }

  const distFromOutside = computeExactEdt(outsideMask, gw, gh, step);
  const field = new Float64Array(totalPixels);
  for (let i = 0; i < totalPixels; i++) {
    field[i] = distFromOutside[i] - rFillet;
  }

  const rawContour = extractLargestCcwContour(field, gw, gh, originX, originY, step);
  const minGridClearance = Math.min(0.15, border * 0.2);

  const simplifiedDefault = simplifyClosedLoopRdp(rawContour, 0.14);
  if (isContourValidForGridAndHole(simplifiedDefault, gridBoundaryLoop, extraHole, minGridClearance)) {
    return { outerContour: simplifiedDefault, extraHole };
  }

  const simplifiedFine = simplifyClosedLoopRdp(rawContour, 0.05);
  if (isContourValidForGridAndHole(simplifiedFine, gridBoundaryLoop, extraHole, minGridClearance)) {
    return { outerContour: simplifiedFine, extraHole };
  }

  if (isContourValidForGridAndHole(rawContour, gridBoundaryLoop, extraHole, minGridClearance)) {
    return { outerContour: rawContour, extraHole };
  }

  if (
    extraHole &&
    isContourValidForGridAndHole(rawContour, gridBoundaryLoop, null, minGridClearance)
  ) {
    return { outerContour: rawContour, extraHole: null };
  }

  return buildSilhouetteOuterContour(params);
}
