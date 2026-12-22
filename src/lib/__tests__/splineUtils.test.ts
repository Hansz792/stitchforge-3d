import { describe, expect, it } from 'vitest';
import {
  cloneSplinePath,
  cloneSplinePaths,
  createSplineId,
  deleteSplineNode,
  duplicateSplinePath,
  evaluateCubicBezier,
  findClosestPointOnSpline,
  fitFreehandToSplinePath,
  insertSplineNode,
  joinSplinePaths,
  mirrorSplinePath,
  moveSplineHandle,
  recomputeAutoHandles,
  reverseSplinePath,
  sampleSplinePath,
  toggleSplineNodeSmooth,
  translateSplinePath,
} from '../splineUtils';
import {
  createBlankPattern,
  getEffectiveCustomLoops,
  hasManualSilhouetteEdits,
  parseProject,
  resizePattern,
  serializeProject,
} from '../patternUtils';
import { DEFAULT_GEOMETRY, SAMPLE_TEMPLATES } from '../../data/sampleTemplates';
import type { ContourPoint, ProjectSnapshot, SplineNode, SplinePath } from '../../types/project';

function makeCircleSpline(
  cx: number,
  cy: number,
  r: number,
  id = 'circle',
): SplinePath {
  // Standard 4-node cubic Bezier approximation of a circle (kappa = 0.55228475)
  const k = 0.5522847498 * r;
  return {
    id,
    closed: true,
    nodes: [
      { x: cx + r, y: cy, inX: 0, inY: -k, outX: 0, outY: k, smooth: true },
      { x: cx, y: cy + r, inX: k, inY: 0, outX: -k, outY: 0, smooth: true },
      { x: cx - r, y: cy, inX: 0, inY: k, outX: 0, outY: -k, smooth: true },
      { x: cx, y: cy - r, inX: -k, inY: 0, outX: k, outY: 0, smooth: true },
    ],
  };
}

function makeOpenArcSpline(id = 'open-arc'): SplinePath {
  return {
    id,
    closed: false,
    nodes: [
      { x: 10, y: 2, inX: 0, inY: 0, outX: -4, outY: 0, smooth: true },
      { x: 4, y: 8, inX: 0, inY: -3, outX: 0, outY: 3, smooth: true },
      { x: 10, y: 14, inX: -4, inY: 0, outX: 0, outY: 0, smooth: true },
    ],
  };
}

function pointToPolylineDist(
  pt: ContourPoint,
  poly: ContourPoint[],
  closed: boolean,
): number {
  let minSq = Infinity;
  const segCount = closed ? poly.length : poly.length - 1;
  for (let i = 0; i < segCount; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    const t =
      lenSq > 1e-18
        ? Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq))
        : 0;
    const px = a.x + t * dx;
    const py = a.y + t * dy;
    const dSq = (pt.x - px) ** 2 + (pt.y - py) ** 2;
    if (dSq < minSq) minSq = dSq;
  }
  return Math.sqrt(minSq);
}

function getSplineBounds(path: SplinePath, samplesPerSeg = 24) {
  const pts = sampleSplinePath(path, samplesPerSeg);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, maxX, minY, maxY, pts };
}

describe('splineUtils — IDs, Cloning, Evaluation, Sampling & Auto Handles', () => {
  it('createSplineId generates unique non-empty identifiers', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const id = createSplineId();
      expect(typeof id).toBe('string');
      expect(id.length).toBeGreaterThan(0);
      ids.add(id);
    }
    expect(ids.size).toBe(20);
  });

  it('cloneSplinePath and cloneSplinePaths perform deep copies of nodes', () => {
    const orig = makeCircleSpline(10, 10, 5, 'orig-1');
    const cloned = cloneSplinePath(orig);
    expect(cloned).toEqual(orig);
    expect(cloned).not.toBe(orig);
    expect(cloned.nodes[0]).not.toBe(orig.nodes[0]);
    cloned.nodes[0].x = 999;
    expect(orig.nodes[0].x).toBe(15);

    const list = [orig, makeOpenArcSpline('orig-2')];
    const clonedList = cloneSplinePaths(list);
    expect(clonedList).toEqual(list);
    expect(clonedList).not.toBe(list);
    clonedList[1].nodes[0].y = -999;
    expect(list[1].nodes[0].y).toBe(2);
  });

  it('evaluateCubicBezier and sampleSplinePath interpolate endpoints and smooth segments', () => {
    const a: SplineNode = { x: 0, y: 0, inX: 0, inY: 0, outX: 2, outY: 4, smooth: true };
    const b: SplineNode = { x: 10, y: 0, inX: -2, inY: 4, outX: 0, outY: 0, smooth: true };

    const p0 = evaluateCubicBezier(a, b, 0);
    const p1 = evaluateCubicBezier(a, b, 1);
    const pMid = evaluateCubicBezier(a, b, 0.5);

    expect(p0.x).toBeCloseTo(0, 6);
    expect(p0.y).toBeCloseTo(0, 6);
    expect(p1.x).toBeCloseTo(10, 6);
    expect(p1.y).toBeCloseTo(0, 6);
    expect(pMid.x).toBeCloseTo(5, 6);
    expect(pMid.y).toBeCloseTo(3, 6);

    const open = makeOpenArcSpline();
    const openSamples = sampleSplinePath(open, 10);
    expect(openSamples.length).toBe((open.nodes.length - 1) * 10 + 1);
    expect(openSamples[0]).toEqual({ x: 10, y: 2 });
    expect(openSamples[openSamples.length - 1]).toEqual({ x: 10, y: 14 });

    const closed = makeCircleSpline(5, 5, 3);
    const closedSamples = sampleSplinePath(closed, 8);
    expect(closedSamples.length).toBe(closed.nodes.length * 8);
  });

  it('recomputeAutoHandles computes collinear handles for smooth nodes and zeroes corner nodes', () => {
    const raw: SplineNode[] = [
      { x: 0, y: 0, inX: 9, inY: 9, outX: 9, outY: 9, smooth: true },
      { x: 5, y: 5, inX: 9, inY: 9, outX: 9, outY: 9, smooth: false },
      { x: 10, y: 0, inX: 0, inY: 0, outX: 0, outY: 0, smooth: true },
    ];
    const openHandles = recomputeAutoHandles(raw, false);
    expect(openHandles[0].inX).toBe(0);
    expect(openHandles[0].inY).toBe(0);
    expect(Math.hypot(openHandles[0].outX, openHandles[0].outY)).toBeGreaterThan(0);
    expect(openHandles[1].inX).toBe(0);
    expect(openHandles[1].outX).toBe(0);
    expect(openHandles[2].outX).toBe(0);
    expect(openHandles[2].outY).toBe(0);

    const closedHandles = recomputeAutoHandles(
      raw.map((n) => ({ ...n, smooth: true })),
      true,
    );
    for (const node of closedHandles) {
      expect(node.inX).toBeCloseTo(-node.outX, 6);
      expect(node.inY).toBeCloseTo(-node.outY, 6);
    }
  });
});

describe('splineUtils — Freehand Fitting', () => {
  it('fitFreehandToSplinePath fits a jittery closed stroke into a closed smooth SplinePath (nodes >= 4)', () => {
    const rawPoints: ContourPoint[] = [];
    const numPts = 64;
    const cx = 10;
    const cy = 10;
    for (let i = 0; i <= numPts; i++) {
      const theta = (i / numPts) * 2 * Math.PI;
      const jitter = 0.25 * Math.sin(13 * theta) + 0.15 * Math.cos(7 * theta);
      const r = 6 + jitter;
      rawPoints.push({
        x: cx + r * Math.cos(theta),
        y: cy + r * Math.sin(theta),
      });
    }

    const fitted = fitFreehandToSplinePath(rawPoints);
    expect(fitted.id.length).toBeGreaterThan(0);
    expect(fitted.closed).toBe(true);
    expect(fitted.nodes.length).toBeGreaterThanOrEqual(4);
    for (const node of fitted.nodes) {
      expect(node.smooth).toBe(true);
      expect(Number.isFinite(node.x)).toBe(true);
      expect(Number.isFinite(node.y)).toBe(true);
      expect(Number.isFinite(node.inX)).toBe(true);
      expect(Number.isFinite(node.outX)).toBe(true);
    }
  });

  it('fitFreehandToSplinePath fits an open vertical half-arc into an open SplinePath (closed: false, nodes >= 2)', () => {
    const rawPoints: ContourPoint[] = [];
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const angle = -Math.PI / 2 + t * Math.PI; // top (0, -6) curving left (-6, 0) to bottom (0, +6)
      rawPoints.push({
        x: 10 - 6 * Math.cos(angle) + 0.08 * Math.sin(9 * t),
        y: 10 + 7 * Math.sin(angle),
      });
    }

    const fitted = fitFreehandToSplinePath(rawPoints);
    expect(fitted.closed).toBe(false);
    expect(fitted.nodes.length).toBeGreaterThanOrEqual(2);
    expect(fitted.nodes[0].x).toBeCloseTo(rawPoints[0].x, 4);
    expect(fitted.nodes[0].y).toBeCloseTo(rawPoints[0].y, 4);
    const lastNode = fitted.nodes[fitted.nodes.length - 1];
    const lastRaw = rawPoints[rawPoints.length - 1];
    expect(lastNode.x).toBeCloseTo(lastRaw.x, 4);
    expect(lastNode.y).toBeCloseTo(lastRaw.y, 4);
  });
});

describe('splineUtils — Editing Operations (De Casteljau, Delete, Handles, Transform)', () => {
  it('insertSplineNode (De Casteljau) preserves sampled curve points within < 1e-3 across the entire curve', () => {
    const before = makeCircleSpline(12, 8, 5, 'de-casteljau-test');
    const tSplit = 0.37;
    const segIndex = 1;

    const { path: after, insertedIndex } = insertSplineNode(before, segIndex, tSplit);
    expect(insertedIndex).toBe(segIndex + 1);
    expect(after.nodes.length).toBe(before.nodes.length + 1);
    expect(after.closed).toBe(before.closed);

    // 1. Verify exact De Casteljau split on the subdivided segment
    const origA = before.nodes[segIndex];
    const origB = before.nodes[(segIndex + 1) % before.nodes.length];
    const newA = after.nodes[segIndex];
    const newM = after.nodes[insertedIndex];
    const newB = after.nodes[(insertedIndex + 1) % after.nodes.length];

    for (let i = 0; i <= 32; i++) {
      const s = i / 32;
      const pLeftBefore = evaluateCubicBezier(origA, origB, s * tSplit);
      const pLeftAfter = evaluateCubicBezier(newA, newM, s);
      expect(Math.hypot(pLeftBefore.x - pLeftAfter.x, pLeftBefore.y - pLeftAfter.y)).toBeLessThan(1e-3);

      const pRightBefore = evaluateCubicBezier(origA, origB, tSplit + s * (1 - tSplit));
      const pRightAfter = evaluateCubicBezier(newM, newB, s);
      expect(Math.hypot(pRightBefore.x - pRightAfter.x, pRightBefore.y - pRightAfter.y)).toBeLessThan(1e-3);
    }

    // 2. Verify densely sampled curves match within < 1e-3 across the entire curve
    const samplesBefore = sampleSplinePath(before, 256);
    const samplesAfter = sampleSplinePath(after, 256);

    for (const pt of samplesAfter) {
      expect(pointToPolylineDist(pt, samplesBefore, before.closed)).toBeLessThan(1e-3);
    }
    for (const pt of samplesBefore) {
      expect(pointToPolylineDist(pt, samplesAfter, after.closed)).toBeLessThan(1e-3);
    }
  });

  it('deleteSplineNode removes nodes above minimum and refuses to drop below 3 (closed) or 2 (open)', () => {
    const closed4 = makeCircleSpline(0, 0, 4);
    const closed3 = deleteSplineNode(closed4, 2);
    expect(closed3.nodes.length).toBe(3);

    const refusedClosed = deleteSplineNode(closed3, 1);
    expect(refusedClosed.nodes.length).toBe(3);
    expect(refusedClosed.nodes).toEqual(closed3.nodes);

    const open3 = makeOpenArcSpline();
    const open2 = deleteSplineNode(open3, 1);
    expect(open2.nodes.length).toBe(2);

    const refusedOpen = deleteSplineNode(open2, 0);
    expect(refusedOpen.nodes.length).toBe(2);
    expect(refusedOpen.nodes).toEqual(open2.nodes);

    // Out-of-bounds index leaves path unchanged
    const unchanged = deleteSplineNode(closed4, 99);
    expect(unchanged.nodes.length).toBe(4);
  });

  it('moveSplineHandle rotates opposite handle collinearly when smooth: true, and breaks smoothness when breakSmooth: true', () => {
    const circle = makeCircleSpline(10, 10, 5);
    const origOutLen = Math.hypot(circle.nodes[0].outX, circle.nodes[0].outY);

    // Move 'in' handle smoothly -> 'out' handle should rotate collinearly (dot = -1) keeping its length
    const movedSmooth = moveSplineHandle(circle, 0, 'in', -2, -2, false);
    const nSmooth = movedSmooth.nodes[0];
    expect(nSmooth.smooth).toBe(true);
    expect(nSmooth.inX).toBe(-2);
    expect(nSmooth.inY).toBe(-2);
    const outLenAfter = Math.hypot(nSmooth.outX, nSmooth.outY);
    expect(outLenAfter).toBeCloseTo(origOutLen, 6);
    const inLen = Math.hypot(nSmooth.inX, nSmooth.inY);
    const dot = (nSmooth.inX * nSmooth.outX + nSmooth.inY * nSmooth.outY) / (inLen * outLenAfter);
    expect(dot).toBeCloseTo(-1, 6);

    // Move 'out' handle with breakSmooth: true -> 'in' handle stays intact and smooth becomes false
    const movedBroken = moveSplineHandle(movedSmooth, 0, 'out', 4, -1, true);
    const nBroken = movedBroken.nodes[0];
    expect(nBroken.smooth).toBe(false);
    expect(nBroken.outX).toBe(4);
    expect(nBroken.outY).toBe(-1);
    expect(nBroken.inX).toBe(nSmooth.inX);
    expect(nBroken.inY).toBe(nSmooth.inY);
  });

  it('toggleSplineNodeSmooth toggles smooth flag and resets or recomputes handles', () => {
    const circle = makeCircleSpline(5, 5, 4);
    const cornered = toggleSplineNodeSmooth(circle, 1);
    expect(cornered.nodes[1].smooth).toBe(false);
    expect(cornered.nodes[1].inX).toBe(0);
    expect(cornered.nodes[1].inY).toBe(0);
    expect(cornered.nodes[1].outX).toBe(0);
    expect(cornered.nodes[1].outY).toBe(0);

    const resmoothed = toggleSplineNodeSmooth(cornered, 1);
    expect(resmoothed.nodes[1].smooth).toBe(true);
    expect(Math.hypot(resmoothed.nodes[1].outX, resmoothed.nodes[1].outY)).toBeGreaterThan(0);
  });

  it('translateSplinePath and reverseSplinePath preserve curve shape and geometry', () => {
    const arc = makeOpenArcSpline('arc-1');
    const translated = translateSplinePath(arc, 3.5, -2.25);
    expect(translated.id).toBe(arc.id);
    for (let i = 0; i < arc.nodes.length; i++) {
      expect(translated.nodes[i].x).toBeCloseTo(arc.nodes[i].x + 3.5, 6);
      expect(translated.nodes[i].y).toBeCloseTo(arc.nodes[i].y - 2.25, 6);
      expect(translated.nodes[i].inX).toBe(arc.nodes[i].inX);
      expect(translated.nodes[i].outY).toBe(arc.nodes[i].outY);
    }

    const reversed = reverseSplinePath(arc);
    expect(reversed.nodes.length).toBe(arc.nodes.length);
    const fwdSamples = sampleSplinePath(arc, 16);
    const revSamples = sampleSplinePath(reversed, 16);
    expect(revSamples.length).toBe(fwdSamples.length);
    for (let i = 0; i < fwdSamples.length; i++) {
      const f = fwdSamples[i];
      const r = revSamples[revSamples.length - 1 - i];
      expect(r.x).toBeCloseTo(f.x, 6);
      expect(r.y).toBeCloseTo(f.y, 6);
    }
  });

  it('mirrorSplinePath (horizontal & vertical) preserves exact coordinate symmetry, creates new ID, and reverses order', () => {
    const arc: SplinePath = {
      id: 'asym-arc',
      closed: false,
      nodes: [
        { x: 10, y: 2, inX: 0, inY: 0, outX: -3, outY: -1, smooth: true },
        { x: 3, y: 7, inX: 1, inY: -2, outX: -1, outY: 2, smooth: true },
        { x: 10, y: 15, inX: -2, inY: -1, outX: 0, outY: 0, smooth: true },
      ],
    };
    const centerX = 10;
    const centerY = 9;

    // Horizontal mirror across x = centerX
    const horiz = mirrorSplinePath(arc, 'horizontal', centerX, centerY);
    expect(horiz.id).not.toBe(arc.id);
    expect(horiz.closed).toBe(arc.closed);
    expect(horiz.nodes.length).toBe(arc.nodes.length);

    for (let i = 0; i < arc.nodes.length; i++) {
      const orig = arc.nodes[i];
      const mir = horiz.nodes[arc.nodes.length - 1 - i];
      expect(mir.x).toBeCloseTo(2 * centerX - orig.x, 6);
      expect(mir.y).toBeCloseTo(orig.y, 6);
      expect(mir.inX).toBeCloseTo(-orig.outX, 6);
      expect(mir.inY).toBeCloseTo(orig.outY, 6);
      expect(mir.outX).toBeCloseTo(-orig.inX, 6);
      expect(mir.outY).toBeCloseTo(orig.inY, 6);
    }

    const origSamples = sampleSplinePath(arc, 16);
    const horizSamples = sampleSplinePath(horiz, 16);
    for (let i = 0; i < origSamples.length; i++) {
      const p = origSamples[i];
      const m = horizSamples[horizSamples.length - 1 - i];
      expect(m.x).toBeCloseTo(2 * centerX - p.x, 6);
      expect(m.y).toBeCloseTo(p.y, 6);
    }

    // Vertical mirror across y = centerY
    const vert = mirrorSplinePath(arc, 'vertical', centerX, centerY);
    expect(vert.id).not.toBe(arc.id);
    expect(vert.nodes.length).toBe(arc.nodes.length);

    for (let i = 0; i < arc.nodes.length; i++) {
      const orig = arc.nodes[i];
      const mir = vert.nodes[arc.nodes.length - 1 - i];
      expect(mir.x).toBeCloseTo(orig.x, 6);
      expect(mir.y).toBeCloseTo(2 * centerY - orig.y, 6);
      expect(mir.inX).toBeCloseTo(orig.outX, 6);
      expect(mir.inY).toBeCloseTo(-orig.outY, 6);
      expect(mir.outX).toBeCloseTo(orig.inX, 6);
      expect(mir.outY).toBeCloseTo(-orig.inY, 6);
    }
  });

  it('duplicateSplinePath assigns a new ID and applies exact (dx, dy) offset', () => {
    const orig = makeCircleSpline(8, 12, 3, 'dup-source');
    const dup = duplicateSplinePath(orig, 2.5, -1.75);

    expect(dup.id).not.toBe(orig.id);
    expect(dup.closed).toBe(orig.closed);
    expect(dup.nodes.length).toBe(orig.nodes.length);
    for (let i = 0; i < orig.nodes.length; i++) {
      expect(dup.nodes[i].x).toBeCloseTo(orig.nodes[i].x + 2.5, 6);
      expect(dup.nodes[i].y).toBeCloseTo(orig.nodes[i].y - 1.75, 6);
      expect(dup.nodes[i].inX).toBe(orig.nodes[i].inX);
      expect(dup.nodes[i].inY).toBe(orig.nodes[i].inY);
      expect(dup.nodes[i].outX).toBe(orig.nodes[i].outX);
      expect(dup.nodes[i].outY).toBe(orig.nodes[i].outY);
      expect(dup.nodes[i].smooth).toBe(orig.nodes[i].smooth);
    }
  });
});

describe('splineUtils — joinSplinePaths', () => {
  it('welds open left half-heart + horizontally mirrored right half-heart into 1 closed symmetric SplinePath', () => {
    const centerX = 10;
    const centerY = 10;

    // Open left half of a heart starting at top cleft (10, 6) and ending at bottom tip (10, 16)
    const leftHalfHeart: SplinePath = {
      id: 'left-heart',
      closed: false,
      nodes: [
        { x: 10, y: 6, inX: 0, inY: 0, outX: -2.2, outY: -2.8, smooth: false },
        { x: 4, y: 6, inX: 1.5, inY: -2.2, outX: -1.5, outY: 2.2, smooth: true },
        { x: 4.5, y: 11, inX: -1.0, inY: -1.5, outX: 1.4, outY: 2.2, smooth: true },
        { x: 10, y: 16, inX: -1.8, inY: -1.5, outX: 0, outY: 0, smooth: false },
      ],
    };

    const rightHalfHeart = mirrorSplinePath(leftHalfHeart, 'horizontal', centerX, centerY);
    const joined = joinSplinePaths([leftHalfHeart, rightHalfHeart]);

    expect(joined.closed).toBe(true);
    // 4 nodes + 4 nodes with both endpoints welded => 6 nodes
    expect(joined.nodes.length).toBe(6);

    // Verify full bilateral symmetry across x = centerX
    const sampled = sampleSplinePath(joined, 24);
    for (const pt of sampled) {
      const mirroredX = 2 * centerX - pt.x;
      const closest = findClosestPointOnSpline(joined, mirroredX, pt.y, 32);
      expect(closest).not.toBeNull();
      expect(closest!.dist).toBeLessThan(1e-3);
    }
  });

  it('boolean-unions two overlapping closed circles into 1 single closed SplinePath', () => {
    const c1 = makeCircleSpline(8, 10, 4, 'overlap-c1');
    const c2 = makeCircleSpline(13, 10, 4, 'overlap-c2');

    const joined = joinSplinePaths([c1, c2]);
    expect(joined.closed).toBe(true);
    expect(joined.nodes.length).toBeGreaterThanOrEqual(4);

    const bounds = getSplineBounds(joined, 24);
    // Should span roughly from x = 4 to x = 17, y = 6 to y = 14
    expect(bounds.minX).toBeLessThan(5.0);
    expect(bounds.maxX).toBeGreaterThan(16.0);
    expect(bounds.minY).toBeLessThan(6.8);
    expect(bounds.maxY).toBeGreaterThan(13.2);
  });

  it('bridges and joins two disjoint closed circles into 1 single closed SplinePath', () => {
    const c1 = makeCircleSpline(5, 10, 3, 'disjoint-c1');
    const c2 = makeCircleSpline(16, 10, 3, 'disjoint-c2');

    const joined = joinSplinePaths([c1, c2]);
    expect(joined.closed).toBe(true);
    expect(joined.nodes.length).toBeGreaterThanOrEqual(4);

    const bounds = getSplineBounds(joined, 24);
    // Should bridge both circles from x ~ 2 to x ~ 19
    expect(bounds.minX).toBeLessThan(2.8);
    expect(bounds.maxX).toBeGreaterThan(18.2);
    expect(bounds.minY).toBeLessThan(7.8);
    expect(bounds.maxY).toBeGreaterThan(12.2);
  });
});

describe('patternUtils — customPaths Integration (resize, serialize/parse, helpers)', () => {
  it('resizePattern shifts customPaths node coordinates by (+offsetX, +offsetY) while keeping relative handles intact', () => {
    const base = createBlankPattern(10, 10);
    const circle = makeCircleSpline(5, 5, 3, 'resize-circle');
    const pattern = { ...base, customPaths: [circle] };

    // Resize 10x10 -> 14x16 => offsetX = floor((14 - 10) / 2) = 2, offsetY = floor((16 - 10) / 2) = 3
    const resized = resizePattern(pattern, 14, 16);
    expect(resized.customPaths).toBeDefined();
    expect(resized.customPaths!.length).toBe(1);

    const shifted = resized.customPaths![0];
    expect(shifted.id).toBe(circle.id);
    expect(shifted.closed).toBe(circle.closed);
    for (let i = 0; i < circle.nodes.length; i++) {
      expect(shifted.nodes[i].x).toBeCloseTo(circle.nodes[i].x + 2, 6);
      expect(shifted.nodes[i].y).toBeCloseTo(circle.nodes[i].y + 3, 6);
      expect(shifted.nodes[i].inX).toBe(circle.nodes[i].inX);
      expect(shifted.nodes[i].inY).toBe(circle.nodes[i].inY);
      expect(shifted.nodes[i].outX).toBe(circle.nodes[i].outX);
      expect(shifted.nodes[i].outY).toBe(circle.nodes[i].outY);
      expect(shifted.nodes[i].smooth).toBe(circle.nodes[i].smooth);
    }

    // Also test shrinking: 14x16 -> 10x12 => offsetX = -2, offsetY = -2
    const shrunk = resizePattern(resized, 10, 12);
    expect(shrunk.customPaths![0].nodes[0].x).toBeCloseTo(shifted.nodes[0].x - 2, 6);
    expect(shrunk.customPaths![0].nodes[0].y).toBeCloseTo(shifted.nodes[0].y - 2, 6);
  });

  it('serializeProject / parseProject round-trips pattern.customPaths cleanly and validates malformed nodes', () => {
    const template = SAMPLE_TEMPLATES[0];
    const paths: SplinePath[] = [
      makeCircleSpline(10, 10, 6, 'ser-circle'),
      makeOpenArcSpline('ser-arc'),
    ];
    const snapshot: ProjectSnapshot = {
      version: 1,
      title: 'Spline Round-Trip Test',
      pattern: {
        ...template.pattern,
        customPaths: paths,
      },
      palette: template.palette,
      geometry: { ...DEFAULT_GEOMETRY },
    };

    const json = serializeProject(snapshot);
    const parsed = parseProject(json);

    expect(parsed.title).toBe(snapshot.title);
    expect(parsed.pattern.customPaths).toEqual(paths);

    // Malformed customPaths node should throw
    const badObj = JSON.parse(json) as {
      pattern: { customPaths: Array<{ nodes: Array<Record<string, unknown>> }> };
    };
    delete badObj.pattern.customPaths[0].nodes[0].smooth;
    expect(() => parseProject(JSON.stringify(badObj))).toThrow(/customPaths/i);
  });

  it('getEffectiveCustomLoops and hasManualSilhouetteEdits recognize customPaths', () => {
    const blank = createBlankPattern(12, 12);
    expect(hasManualSilhouetteEdits(blank)).toBe(false);
    expect(getEffectiveCustomLoops(blank)).toEqual([]);

    const circle = makeCircleSpline(6, 6, 4, 'loop-1');
    const withPaths = { ...blank, customPaths: [circle] };
    expect(hasManualSilhouetteEdits(withPaths)).toBe(true);
    const loops = getEffectiveCustomLoops(withPaths);
    expect(loops.length).toBe(1);
    expect(loops[0].length).toBe(circle.nodes.length * 16);
  });
});
