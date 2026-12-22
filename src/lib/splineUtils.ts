import type { ContourPoint, SplineNode, SplinePath } from '../types/project';
import {
  computeExactEdt,
  extractLargestCcwContour,
  rasterizeFreehandMask,
} from './contourGenerator';

let idCounter = 0;

export function createSplineId(): string {
  return 'sp_' + (++idCounter) + '_' + Date.now().toString(36);
}

export function cloneSplinePath(path: SplinePath): SplinePath {
  return {
    id: path.id,
    closed: path.closed,
    nodes: path.nodes.map((n) => ({ ...n })),
  };
}

export function cloneSplinePaths(paths: SplinePath[]): SplinePath[] {
  return paths.map(cloneSplinePath);
}

export function evaluateCubicBezier(
  a: SplineNode,
  b: SplineNode,
  t: number,
): ContourPoint {
  const u = 1 - t;
  const u2 = u * u;
  const t2 = t * t;
  const w0 = u2 * u;
  const w1 = 3 * u2 * t;
  const w2 = 3 * u * t2;
  const w3 = t2 * t;

  const p1x = a.x + a.outX;
  const p1y = a.y + a.outY;
  const p2x = b.x + b.inX;
  const p2y = b.y + b.inY;

  return {
    x: w0 * a.x + w1 * p1x + w2 * p2x + w3 * b.x,
    y: w0 * a.y + w1 * p1y + w2 * p2y + w3 * b.y,
  };
}

export function sampleSplinePath(
  path: SplinePath,
  samplesPerSegment = 16,
): ContourPoint[] {
  const n = path.nodes.length;
  if (n === 0) return [];
  if (n === 1) return [{ x: path.nodes[0].x, y: path.nodes[0].y }];

  const steps = Math.max(1, Math.round(samplesPerSegment));
  const segCount = path.closed ? n : n - 1;
  const out: ContourPoint[] = [];

  for (let i = 0; i < segCount; i++) {
    const a = path.nodes[i];
    const b = path.nodes[(i + 1) % n];
    for (let s = 0; s < steps; s++) {
      out.push(evaluateCubicBezier(a, b, s / steps));
    }
  }

  if (!path.closed) {
    const last = path.nodes[n - 1];
    out.push({ x: last.x, y: last.y });
  }

  return out;
}

function computeSmoothHandlesForIndex(
  nodes: SplineNode[],
  i: number,
  closed: boolean,
): { inX: number; inY: number; outX: number; outY: number } {
  const n = nodes.length;
  const cur = nodes[i];

  if (n <= 1) {
    return { inX: 0, inY: 0, outX: 0, outY: 0 };
  }

  if (!closed && i === 0) {
    const next = nodes[1];
    return {
      inX: 0,
      inY: 0,
      outX: (next.x - cur.x) * 0.25,
      outY: (next.y - cur.y) * 0.25,
    };
  }

  if (!closed && i === n - 1) {
    const prev = nodes[n - 2];
    return {
      inX: (prev.x - cur.x) * 0.25,
      inY: (prev.y - cur.y) * 0.25,
      outX: 0,
      outY: 0,
    };
  }

  const prev = nodes[(i - 1 + n) % n];
  const next = nodes[(i + 1) % n];
  const tx = (next.x - prev.x) * 0.5;
  const ty = (next.y - prev.y) * 0.5;
  const tLen = Math.hypot(tx, ty);
  if (tLen < 1e-9) {
    return { inX: 0, inY: 0, outX: 0, outY: 0 };
  }

  const distPrev = Math.hypot(cur.x - prev.x, cur.y - prev.y);
  const distNext = Math.hypot(next.x - cur.x, next.y - cur.y);
  const maxLen = 0.42 * Math.min(distPrev, distNext);
  const len = Math.min(tLen / 3, maxLen);
  const ux = tx / tLen;
  const uy = ty / tLen;

  return {
    inX: -ux * len,
    inY: -uy * len,
    outX: ux * len,
    outY: uy * len,
  };
}

export function recomputeAutoHandles(
  nodes: SplineNode[],
  closed: boolean,
): SplineNode[] {
  return nodes.map((node, i) => {
    if (!node.smooth) {
      return { ...node, inX: 0, inY: 0, outX: 0, outY: 0 };
    }
    const handles = computeSmoothHandlesForIndex(nodes, i, closed);
    return { ...node, ...handles };
  });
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

function rdpMark(
  pts: ContourPoint[],
  start: number,
  end: number,
  epsSq: number,
  keep: Uint8Array,
): void {
  if (end - start < 2) return;

  const a = pts[start];
  const b = pts[end];
  let maxDistSq = -1;
  let maxIdx = -1;

  for (let i = start + 1; i < end; i++) {
    const dSq = pointToSegmentDistSq(pts[i].x, pts[i].y, a.x, a.y, b.x, b.y);
    if (dSq > maxDistSq) {
      maxDistSq = dSq;
      maxIdx = i;
    }
  }

  if (maxIdx !== -1 && maxDistSq > epsSq) {
    keep[maxIdx] = 1;
    rdpMark(pts, start, maxIdx, epsSq, keep);
    rdpMark(pts, maxIdx, end, epsSq, keep);
  }
}

function rdpOpen(pts: ContourPoint[], epsilon: number): ContourPoint[] {
  if (pts.length <= 2 || epsilon <= 0) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  rdpMark(pts, 0, pts.length - 1, epsilon * epsilon, keep);

  const out: ContourPoint[] = [];
  for (let i = 0; i < pts.length; i++) {
    if (keep[i]) out.push(pts[i]);
  }
  return out;
}

function rdpClosed(pts: ContourPoint[], epsilon: number): ContourPoint[] {
  const n = pts.length;
  if (n <= 4 || epsilon <= 0) return pts.slice();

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
  rdpMark(arc1, 0, arc1.length - 1, epsSq, keep1);

  const arc2 = [...pts.slice(splitIdx), pts[0]];
  const keep2 = new Uint8Array(arc2.length);
  keep2[0] = 1;
  keep2[arc2.length - 1] = 1;
  rdpMark(arc2, 0, arc2.length - 1, epsSq, keep2);

  const out: ContourPoint[] = [];
  for (let i = 0; i < arc1.length - 1; i++) {
    if (keep1[i]) out.push(arc1[i]);
  }
  for (let i = 0; i < arc2.length - 1; i++) {
    if (keep2[i]) out.push(arc2[i]);
  }
  return out;
}

export function fitFreehandToSplinePath(
  rawPoints: ContourPoint[],
  forceClosed?: boolean,
): SplinePath {
  const cleaned: ContourPoint[] = [];
  for (const p of rawPoints) {
    const prev = cleaned[cleaned.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) >= 0.1) {
      cleaned.push({ x: p.x, y: p.y });
    }
  }

  if (cleaned.length === 0) {
    return {
      id: createSplineId(),
      nodes: [],
      closed: Boolean(forceClosed),
    };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of cleaned) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const bboxDiag = Math.hypot(maxX - minX, maxY - minY);
  const firstLastDist = Math.hypot(
    cleaned[0].x - cleaned[cleaned.length - 1].x,
    cleaned[0].y - cleaned[cleaned.length - 1].y,
  );

  const closed =
    forceClosed !== undefined
      ? forceClosed
      : cleaned.length >= 3 && firstLastDist <= Math.max(2.5, bboxDiag * 0.28);

  if (closed && cleaned.length > 3 && firstLastDist < 0.8) {
    cleaned.pop();
  }

  const minTargetPts = closed ? 4 : 2;
  let simplified = cleaned;
  for (const eps of [0.45, 0.2, 0.08]) {
    const candidate = closed ? rdpClosed(cleaned, eps) : rdpOpen(cleaned, eps);
    if (candidate.length >= minTargetPts) {
      simplified = candidate;
      break;
    }
  }

  const baseNodes: SplineNode[] = simplified.map((p) => ({
    x: p.x,
    y: p.y,
    inX: 0,
    inY: 0,
    outX: 0,
    outY: 0,
    smooth: true,
  }));

  return {
    id: createSplineId(),
    nodes: recomputeAutoHandles(baseNodes, closed),
    closed,
  };
}

export function findClosestPointOnSpline(
  path: SplinePath,
  px: number,
  py: number,
  samplesPerSeg = 20,
): { segIndex: number; t: number; dist: number; x: number; y: number } | null {
  const n = path.nodes.length;
  const segCount = path.closed ? n : n - 1;
  if (segCount <= 0) return null;

  const steps = Math.max(2, Math.round(samplesPerSeg));
  let bestSeg = 0;
  let bestT = 0;
  let bestDistSq = Infinity;
  let bestX = path.nodes[0].x;
  let bestY = path.nodes[0].y;

  for (let seg = 0; seg < segCount; seg++) {
    const a = path.nodes[seg];
    const b = path.nodes[(seg + 1) % n];
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const pt = evaluateCubicBezier(a, b, t);
      const dx = pt.x - px;
      const dy = pt.y - py;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestSeg = seg;
        bestT = t;
        bestX = pt.x;
        bestY = pt.y;
      }
    }
  }

  // Local refinement around the winning sample
  const a = path.nodes[bestSeg];
  const b = path.nodes[(bestSeg + 1) % n];
  let lo = Math.max(0, bestT - 1 / steps);
  let hi = Math.min(1, bestT + 1 / steps);
  for (let iter = 0; iter < 6; iter++) {
    const t1 = lo + (hi - lo) / 3;
    const t2 = hi - (hi - lo) / 3;
    const p1 = evaluateCubicBezier(a, b, t1);
    const p2 = evaluateCubicBezier(a, b, t2);
    const d1 = (p1.x - px) ** 2 + (p1.y - py) ** 2;
    const d2 = (p2.x - px) ** 2 + (p2.y - py) ** 2;
    if (d1 < d2) {
      hi = t2;
      if (d1 < bestDistSq) {
        bestDistSq = d1;
        bestT = t1;
        bestX = p1.x;
        bestY = p1.y;
      }
    } else {
      lo = t1;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestT = t2;
        bestX = p2.x;
        bestY = p2.y;
      }
    }
  }

  return {
    segIndex: bestSeg,
    t: bestT,
    dist: Math.sqrt(bestDistSq),
    x: bestX,
    y: bestY,
  };
}

export function insertSplineNode(
  path: SplinePath,
  segIndex: number,
  t: number,
): { path: SplinePath; insertedIndex: number } {
  const n = path.nodes.length;
  const segCount = path.closed ? n : n - 1;
  if (segCount <= 0 || segIndex < 0 || segIndex >= segCount) {
    return { path: cloneSplinePath(path), insertedIndex: -1 };
  }

  const tc = Math.max(0.02, Math.min(0.98, t));
  const nextPath = cloneSplinePath(path);
  const bIndex = (segIndex + 1) % n;
  const a = nextPath.nodes[segIndex];
  const b = nextPath.nodes[bIndex];

  const p0x = a.x;
  const p0y = a.y;
  const p1x = a.x + a.outX;
  const p1y = a.y + a.outY;
  const p2x = b.x + b.inX;
  const p2y = b.y + b.inY;
  const p3x = b.x;
  const p3y = b.y;

  const lerp = (u: number, v: number): number => u + (v - u) * tc;

  const p01x = lerp(p0x, p1x);
  const p01y = lerp(p0y, p1y);
  const p12x = lerp(p1x, p2x);
  const p12y = lerp(p1y, p2y);
  const p23x = lerp(p2x, p3x);
  const p23y = lerp(p2y, p3y);

  const p012x = lerp(p01x, p12x);
  const p012y = lerp(p01y, p12y);
  const p123x = lerp(p12x, p23x);
  const p123y = lerp(p12y, p23y);

  const mx = lerp(p012x, p123x);
  const my = lerp(p012y, p123y);

  a.outX = p01x - p0x;
  a.outY = p01y - p0y;
  b.inX = p23x - p3x;
  b.inY = p23y - p3y;

  const newNode: SplineNode = {
    x: mx,
    y: my,
    inX: p012x - mx,
    inY: p012y - my,
    outX: p123x - mx,
    outY: p123y - my,
    smooth: true,
  };

  const insertedIndex = segIndex + 1;
  nextPath.nodes.splice(insertedIndex, 0, newNode);

  return { path: nextPath, insertedIndex };
}

export function deleteSplineNode(
  path: SplinePath,
  nodeIndex: number,
): SplinePath {
  const minNodes = path.closed ? 3 : 2;
  if (
    path.nodes.length <= minNodes ||
    nodeIndex < 0 ||
    nodeIndex >= path.nodes.length
  ) {
    return cloneSplinePath(path);
  }

  const next = cloneSplinePath(path);
  next.nodes.splice(nodeIndex, 1);
  return next;
}

export function moveSplineHandle(
  path: SplinePath,
  nodeIndex: number,
  handle: 'in' | 'out',
  newRelX: number,
  newRelY: number,
  breakSmooth = false,
): SplinePath {
  if (nodeIndex < 0 || nodeIndex >= path.nodes.length) {
    return cloneSplinePath(path);
  }

  const next = cloneSplinePath(path);
  const node = next.nodes[nodeIndex];

  if (handle === 'in') {
    node.inX = newRelX;
    node.inY = newRelY;
  } else {
    node.outX = newRelX;
    node.outY = newRelY;
  }

  if (breakSmooth) {
    node.smooth = false;
  } else if (node.smooth) {
    const newLen = Math.hypot(newRelX, newRelY);
    if (newLen > 1e-9) {
      const ux = newRelX / newLen;
      const uy = newRelY / newLen;
      if (handle === 'in') {
        const existingOppLen = Math.hypot(node.outX, node.outY);
        const oppLen = existingOppLen > 1e-4 ? existingOppLen : newLen;
        node.outX = -ux * oppLen;
        node.outY = -uy * oppLen;
      } else {
        const existingOppLen = Math.hypot(node.inX, node.inY);
        const oppLen = existingOppLen > 1e-4 ? existingOppLen : newLen;
        node.inX = -ux * oppLen;
        node.inY = -uy * oppLen;
      }
    }
  }

  return next;
}

export function toggleSplineNodeSmooth(
  path: SplinePath,
  nodeIndex: number,
): SplinePath {
  if (nodeIndex < 0 || nodeIndex >= path.nodes.length) {
    return cloneSplinePath(path);
  }

  const next = cloneSplinePath(path);
  const node = next.nodes[nodeIndex];
  node.smooth = !node.smooth;

  if (!node.smooth) {
    node.inX = 0;
    node.inY = 0;
    node.outX = 0;
    node.outY = 0;
  } else {
    const handles = computeSmoothHandlesForIndex(next.nodes, nodeIndex, next.closed);
    node.inX = handles.inX;
    node.inY = handles.inY;
    node.outX = handles.outX;
    node.outY = handles.outY;
  }

  return next;
}

export function translateSplinePath(
  path: SplinePath,
  dx: number,
  dy: number,
): SplinePath {
  return {
    id: path.id,
    closed: path.closed,
    nodes: path.nodes.map((n) => ({
      ...n,
      x: n.x + dx,
      y: n.y + dy,
    })),
  };
}

export function reverseSplinePath(path: SplinePath): SplinePath {
  return {
    id: path.id,
    closed: path.closed,
    nodes: path.nodes
      .slice()
      .reverse()
      .map((n) => ({
        x: n.x,
        y: n.y,
        inX: n.outX,
        inY: n.outY,
        outX: n.inX,
        outY: n.inY,
        smooth: n.smooth,
      })),
  };
}

export function duplicateSplinePath(
  path: SplinePath,
  offsetX = 1.5,
  offsetY = 1.5,
): SplinePath {
  return {
    ...translateSplinePath(path, offsetX, offsetY),
    id: createSplineId(),
  };
}

export function mirrorSplinePath(
  path: SplinePath,
  axis: 'horizontal' | 'vertical',
  centerX: number,
  centerY: number,
): SplinePath {
  const mirroredNodes = path.nodes
    .slice()
    .reverse()
    .map((n) => {
      const mx = axis === 'horizontal' ? 2 * centerX - n.x : n.x;
      const my = axis === 'vertical' ? 2 * centerY - n.y : n.y;
      const mInX = axis === 'horizontal' ? -n.inX : n.inX;
      const mInY = axis === 'vertical' ? -n.inY : n.inY;
      const mOutX = axis === 'horizontal' ? -n.outX : n.outX;
      const mOutY = axis === 'vertical' ? -n.outY : n.outY;

      return {
        x: mx,
        y: my,
        inX: mOutX,
        inY: mOutY,
        outX: mInX,
        outY: mInY,
        smooth: n.smooth,
      };
    });

  return {
    id: createSplineId(),
    closed: path.closed,
    nodes: mirroredNodes,
  };
}

function areHandlesNearCollinear(
  inX: number,
  inY: number,
  outX: number,
  outY: number,
): boolean {
  const inLen = Math.hypot(inX, inY);
  const outLen = Math.hypot(outX, outY);
  if (inLen <= 1e-4 || outLen <= 1e-4) return false;
  const dot = (inX * outX + inY * outY) / (inLen * outLen);
  return dot <= -0.985;
}

function findMaskComponents(
  mask: Uint8Array,
  gw: number,
  gh: number,
): Array<Array<{ ix: number; iy: number }>> {
  const visited = new Uint8Array(gw * gh);
  const components: Array<Array<{ ix: number; iy: number }>> = [];
  const queueX: number[] = [];
  const queueY: number[] = [];

  for (let iy = 0; iy < gh; iy++) {
    for (let ix = 0; ix < gw; ix++) {
      const startIdx = iy * gw + ix;
      if (mask[startIdx] !== 1 || visited[startIdx]) continue;

      visited[startIdx] = 1;
      queueX.length = 0;
      queueY.length = 0;
      queueX.push(ix);
      queueY.push(iy);
      const boundary: Array<{ ix: number; iy: number }> = [];

      let head = 0;
      while (head < queueX.length) {
        const cx = queueX[head];
        const cy = queueY[head];
        head++;

        const isBoundary =
          cx === 0 ||
          cx === gw - 1 ||
          cy === 0 ||
          cy === gh - 1 ||
          mask[cy * gw + (cx - 1)] === 0 ||
          mask[cy * gw + (cx + 1)] === 0 ||
          mask[(cy - 1) * gw + cx] === 0 ||
          mask[(cy + 1) * gw + cx] === 0;

        if (isBoundary) {
          boundary.push({ ix: cx, iy: cy });
        }

        if (cx > 0) {
          const nIdx = cy * gw + (cx - 1);
          if (mask[nIdx] === 1 && !visited[nIdx]) {
            visited[nIdx] = 1;
            queueX.push(cx - 1);
            queueY.push(cy);
          }
        }
        if (cx + 1 < gw) {
          const nIdx = cy * gw + (cx + 1);
          if (mask[nIdx] === 1 && !visited[nIdx]) {
            visited[nIdx] = 1;
            queueX.push(cx + 1);
            queueY.push(cy);
          }
        }
        if (cy > 0) {
          const nIdx = (cy - 1) * gw + cx;
          if (mask[nIdx] === 1 && !visited[nIdx]) {
            visited[nIdx] = 1;
            queueX.push(cx);
            queueY.push(cy - 1);
          }
        }
        if (cy + 1 < gh) {
          const nIdx = (cy + 1) * gw + cx;
          if (mask[nIdx] === 1 && !visited[nIdx]) {
            visited[nIdx] = 1;
            queueX.push(cx);
            queueY.push(cy + 1);
          }
        }
      }

      components.push(boundary);
    }
  }

  return components;
}

function drawCapsuleBridge(
  mask: Uint8Array,
  gw: number,
  gh: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  radiusPx: number,
): void {
  const minX = Math.max(0, Math.floor(Math.min(ax, bx) - radiusPx));
  const maxX = Math.min(gw - 1, Math.ceil(Math.max(ax, bx) + radiusPx));
  const minY = Math.max(0, Math.floor(Math.min(ay, by) - radiusPx));
  const maxY = Math.min(gh - 1, Math.ceil(Math.max(ay, by) + radiusPx));
  const rSq = radiusPx * radiusPx;

  for (let iy = minY; iy <= maxY; iy++) {
    const rowOff = iy * gw;
    for (let ix = minX; ix <= maxX; ix++) {
      if (pointToSegmentDistSq(ix, iy, ax, ay, bx, by) <= rSq) {
        mask[rowOff + ix] = 1;
      }
    }
  }
}

export function joinSplinePaths(pathsToJoin: SplinePath[]): SplinePath {
  const nonEmpty = pathsToJoin.filter((p) => p.nodes.length > 0);
  if (nonEmpty.length === 0) {
    return { id: createSplineId(), nodes: [], closed: false };
  }
  if (nonEmpty.length === 1) {
    return { ...cloneSplinePath(nonEmpty[0]), id: createSplineId(), closed: true };
  }

  if (nonEmpty.some((p) => !p.closed)) {
    const remaining = cloneSplinePaths(nonEmpty);
    const chain = remaining.shift()!;
    chain.id = createSplineId();

    while (remaining.length > 0) {
      const curEnd = chain.nodes[chain.nodes.length - 1];
      let bestIdx = 0;
      let bestReverse = false;
      let bestDistSq = Infinity;

      for (let i = 0; i < remaining.length; i++) {
        const cand = remaining[i];
        const first = cand.nodes[0];
        const last = cand.nodes[cand.nodes.length - 1];

        const dStartSq = (first.x - curEnd.x) ** 2 + (first.y - curEnd.y) ** 2;
        if (dStartSq < bestDistSq) {
          bestDistSq = dStartSq;
          bestIdx = i;
          bestReverse = false;
        }

        const dEndSq = (last.x - curEnd.x) ** 2 + (last.y - curEnd.y) ** 2;
        if (dEndSq < bestDistSq) {
          bestDistSq = dEndSq;
          bestIdx = i;
          bestReverse = true;
        }
      }

      const picked = remaining.splice(bestIdx, 1)[0];
      const oriented = bestReverse ? reverseSplinePath(picked) : picked;
      const candStart = oriented.nodes[0];

      if (Math.hypot(candStart.x - curEnd.x, candStart.y - curEnd.y) <= 0.9) {
        const mx = (curEnd.x + candStart.x) * 0.5;
        const my = (curEnd.y + candStart.y) * 0.5;
        chain.nodes[chain.nodes.length - 1] = {
          x: mx,
          y: my,
          inX: curEnd.inX,
          inY: curEnd.inY,
          outX: candStart.outX,
          outY: candStart.outY,
          smooth: areHandlesNearCollinear(
            curEnd.inX,
            curEnd.inY,
            candStart.outX,
            candStart.outY,
          ),
        };
        for (let k = 1; k < oriented.nodes.length; k++) {
          chain.nodes.push(oriented.nodes[k]);
        }
      } else {
        for (const node of oriented.nodes) {
          chain.nodes.push(node);
        }
      }
    }

    chain.closed = true;
    if (chain.nodes.length > 3) {
      const first = chain.nodes[0];
      const last = chain.nodes[chain.nodes.length - 1];
      if (Math.hypot(first.x - last.x, first.y - last.y) <= 0.9) {
        first.x = (first.x + last.x) * 0.5;
        first.y = (first.y + last.y) * 0.5;
        first.inX = last.inX;
        first.inY = last.inY;
        first.smooth = areHandlesNearCollinear(
          first.inX,
          first.inY,
          first.outX,
          first.outY,
        );
        chain.nodes.pop();
      }
    }

    return chain;
  }

  // All paths are closed: union via rasterization + bridge + EDT + contour fit
  const polys = nonEmpty
    .map((p) => sampleSplinePath(p, 20))
    .filter((poly) => poly.length >= 3);

  if (polys.length === 0) {
    return { id: createSplineId(), nodes: [], closed: true };
  }
  if (polys.length === 1) {
    return { ...cloneSplinePath(nonEmpty[0]), id: createSplineId(), closed: true };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const poly of polys) {
    for (const p of poly) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  }

  const pad = 1.5;
  const originX = minX - pad;
  const originY = minY - pad;
  const totalW = maxX - minX + 2 * pad;
  const totalH = maxY - minY + 2 * pad;

  let step = 0.16;
  let gw = Math.ceil(totalW / step) + 1;
  let gh = Math.ceil(totalH / step) + 1;
  if (gw * gh > 60_000) {
    step *= Math.sqrt((gw * gh) / 60_000);
    gw = Math.ceil(totalW / step) + 1;
    gh = Math.ceil(totalH / step) + 1;
  }

  const unionMask = rasterizeFreehandMask(polys, gw, gh, originX, originY, step);
  const bridgeRadiusPx = Math.max(1, 0.65 / step);

  while (true) {
    const components = findMaskComponents(unionMask, gw, gh);
    if (components.length <= 1) break;

    const comp0 = components[0];
    let bestDistSq = Infinity;
    let bestA = comp0[0];
    let bestB = components[1][0];

    for (let k = 1; k < components.length; k++) {
      const compK = components[k];
      for (const a of comp0) {
        for (const b of compK) {
          const dx = a.ix - b.ix;
          const dy = a.iy - b.iy;
          const dSq = dx * dx + dy * dy;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestA = a;
            bestB = b;
          }
        }
      }
    }

    drawCapsuleBridge(
      unionMask,
      gw,
      gh,
      bestA.ix,
      bestA.iy,
      bestB.ix,
      bestB.iy,
      bridgeRadiusPx,
    );
  }

  const total = gw * gh;
  const outsideMask = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    outsideMask[i] = unionMask[i] === 1 ? 0 : 1;
  }

  const distFromOutside = computeExactEdt(outsideMask, gw, gh, step);
  const field = new Float64Array(total);
  for (let i = 0; i < total; i++) {
    field[i] = distFromOutside[i] - 0.15;
  }

  const outerLoop = extractLargestCcwContour(field, gw, gh, originX, originY, step);
  if (outerLoop.length < 3) {
    return fitFreehandToSplinePath(polys[0], true);
  }

  return fitFreehandToSplinePath(outerLoop, true);
}
