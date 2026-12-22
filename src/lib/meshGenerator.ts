import earcut from 'earcut';
import type {
  GeometrySettings,
  MeshGenerationResult,
  PatternGrid,
} from '../types/project';
import {
  computeEffectiveSilhouetteCells,
  computeHoleMask,
  computeMinWallMm,
  contourGridToWorld,
  getEffectiveCustomLoops,
} from './patternUtils';
import {
  buildFreehandOuterContour,
  buildSilhouetteOuterContour,
  isPointInsidePolygon,
  type Point2D,
} from './contourGenerator';

const K = 4; // Sub-segments per cell side (16 segments per cell & hole)

export function computeCellCenterWorld(
  col: number,
  row: number,
  cols: number,
  rows: number,
  pitch: number,
): { x: number; y: number } {
  return {
    x: (col + 0.5 - cols / 2) * pitch,
    y: (rows - 1 - row + 0.5 - rows / 2) * pitch,
  };
}

export function computeHoleCenterWorld(
  hc: number,
  hr: number,
  stitchCols: number,
  stitchRows: number,
  pitch: number,
): { x: number; y: number } {
  return {
    x: (hc - stitchCols / 2) * pitch,
    y: (stitchRows / 2 - hr) * pitch,
  };
}

function gridCoordToWorld(
  ix: number,
  iy: number,
  cols: number,
  rows: number,
  pitch: number,
): Point2D {
  return {
    x: (ix / K - cols / 2) * pitch,
    y: (iy / K - rows / 2) * pitch,
  };
}

function cleanLoopPoints(pts: Point2D[], eps = 1e-7): Point2D[] {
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

function buildCwCircle(cx: number, cy: number, radius: number, segments = 24): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i < segments; i++) {
    const angle = -(i / segments) * 2 * Math.PI;
    pts.push({
      x: cx + radius * Math.cos(angle),
      y: cy + radius * Math.sin(angle),
    });
  }
  return pts;
}

function buildArcPoints(
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number,
  steps: number,
): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = startAngle + (endAngle - startAngle) * t;
    pts.push({
      x: cx + radius * Math.cos(angle),
      y: cy + radius * Math.sin(angle),
    });
  }
  return pts;
}

function repairDiagonalPinchVertices(
  inGrid: Uint8Array,
  holeCols: number,
  holeRows: number,
): void {
  let changed = true;
  while (changed) {
    changed = false;
    for (let hgy = 0; hgy < holeRows - 1; hgy++) {
      for (let hc = 0; hc < holeCols - 1; hc++) {
        const idx00 = hgy * holeCols + hc;
        const idx10 = hgy * holeCols + (hc + 1);
        const idx01 = (hgy + 1) * holeCols + hc;
        const idx11 = (hgy + 1) * holeCols + (hc + 1);

        const a = inGrid[idx00];
        const b = inGrid[idx10];
        const d = inGrid[idx01];
        const e = inGrid[idx11];

        if (a && e && !b && !d) {
          inGrid[idx10] = 1;
          inGrid[idx01] = 1;
          changed = true;
        } else if (b && d && !a && !e) {
          inGrid[idx00] = 1;
          inGrid[idx11] = 1;
          changed = true;
        }
      }
    }
  }
}

function findConnectedComponents(
  inGrid: Uint8Array,
  holeCols: number,
  holeRows: number,
): Array<Array<{ hc: number; hgy: number }>> {
  const visited = new Uint8Array(holeCols * holeRows);
  const components: Array<Array<{ hc: number; hgy: number }>> = [];
  const queueHc: number[] = [];
  const queueHgy: number[] = [];

  for (let hgy = 0; hgy < holeRows; hgy++) {
    for (let hc = 0; hc < holeCols; hc++) {
      const startIdx = hgy * holeCols + hc;
      if (inGrid[startIdx] !== 1 || visited[startIdx]) continue;

      visited[startIdx] = 1;
      queueHc.length = 0;
      queueHgy.length = 0;
      queueHc.push(hc);
      queueHgy.push(hgy);
      const comp: Array<{ hc: number; hgy: number }> = [];

      let head = 0;
      while (head < queueHc.length) {
        const ch = queueHc[head];
        const cy = queueHgy[head];
        head++;
        comp.push({ hc: ch, hgy: cy });

        if (ch > 0) {
          const nIdx = cy * holeCols + (ch - 1);
          if (inGrid[nIdx] === 1 && !visited[nIdx]) {
            visited[nIdx] = 1;
            queueHc.push(ch - 1);
            queueHgy.push(cy);
          }
        }
        if (ch + 1 < holeCols) {
          const nIdx = cy * holeCols + (ch + 1);
          if (inGrid[nIdx] === 1 && !visited[nIdx]) {
            visited[nIdx] = 1;
            queueHc.push(ch + 1);
            queueHgy.push(cy);
          }
        }
        if (cy > 0) {
          const nIdx = (cy - 1) * holeCols + ch;
          if (inGrid[nIdx] === 1 && !visited[nIdx]) {
            visited[nIdx] = 1;
            queueHc.push(ch);
            queueHgy.push(cy - 1);
          }
        }
        if (cy + 1 < holeRows) {
          const nIdx = (cy + 1) * holeCols + ch;
          if (inGrid[nIdx] === 1 && !visited[nIdx]) {
            visited[nIdx] = 1;
            queueHc.push(ch);
            queueHgy.push(cy + 1);
          }
        }
      }

      components.push(comp);
    }
  }

  return components;
}

function bridgeDisconnectedComponents(
  inGrid: Uint8Array,
  holeCols: number,
  holeRows: number,
): void {
  while (true) {
    const components = findConnectedComponents(inGrid, holeCols, holeRows);
    if (components.length <= 1) break;

    const comp0 = components[0];
    let bestDistSq = Infinity;
    let bestA = comp0[0];
    let bestB = components[1][0];

    for (let k = 1; k < components.length; k++) {
      const compK = components[k];
      for (const a of comp0) {
        for (const b of compK) {
          const dx = a.hc - b.hc;
          const dy = a.hgy - b.hgy;
          const dSq = dx * dx + dy * dy;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestA = a;
            bestB = b;
          }
        }
      }
    }

    const stepC = bestB.hc >= bestA.hc ? 1 : -1;
    for (let hc = bestA.hc; ; hc += stepC) {
      inGrid[bestA.hgy * holeCols + hc] = 1;
      if (hc === bestB.hc) break;
    }
    const stepY = bestB.hgy >= bestA.hgy ? 1 : -1;
    for (let hgy = bestA.hgy; ; hgy += stepY) {
      inGrid[hgy * holeCols + bestB.hc] = 1;
      if (hgy === bestB.hgy) break;
    }
  }
}

function fillInteriorCavities(
  inGrid: Uint8Array,
  holeCols: number,
  holeRows: number,
): void {
  const pw = holeCols + 2;
  const ph = holeRows + 2;
  const visited = new Uint8Array(pw * ph);
  const queueX: number[] = [0];
  const queueY: number[] = [0];
  visited[0] = 1;

  const isPassable = (px: number, py: number): boolean => {
    if (px === 0 || px === pw - 1 || py === 0 || py === ph - 1) return true;
    return inGrid[(py - 1) * holeCols + (px - 1)] === 0;
  };

  let head = 0;
  while (head < queueX.length) {
    const px = queueX[head];
    const py = queueY[head];
    head++;

    const neighbors: Array<[number, number]> = [
      [px - 1, py],
      [px + 1, py],
      [px, py - 1],
      [px, py + 1],
    ];
    for (const [nx, ny] of neighbors) {
      if (nx < 0 || nx >= pw || ny < 0 || ny >= ph) continue;
      const nIdx = ny * pw + nx;
      if (visited[nIdx] || !isPassable(nx, ny)) continue;
      visited[nIdx] = 1;
      queueX.push(nx);
      queueY.push(ny);
    }
  }

  for (let hgy = 0; hgy < holeRows; hgy++) {
    for (let hc = 0; hc < holeCols; hc++) {
      const idx = hgy * holeCols + hc;
      if (inGrid[idx] === 0 && !visited[(hgy + 1) * pw + (hc + 1)]) {
        inGrid[idx] = 1;
      }
    }
  }
}

function buildCellDomain(
  pattern: PatternGrid,
  settings: GeometrySettings,
  pitch: number,
): Uint8Array {
  const cols = Math.max(1, pattern.width);
  const rows = Math.max(1, pattern.height);
  const holeCols = cols + 1;
  const holeRows = rows + 1;
  const inGrid = new Uint8Array(holeCols * holeRows);

  if (settings.shape === 'contour') {
    const contourMargin =
      settings.holeMaskMode === 'pattern-only' ? settings.patternMaskMarginCells : 0;
    const silhouetteCells = computeEffectiveSilhouetteCells(pattern, contourMargin);
    let anyActive = false;

    const markCellCorners = (c: number, r: number): void => {
      const hgy0 = rows - r;
      const hgy1 = rows - (r + 1);
      inGrid[hgy0 * holeCols + c] = 1;
      inGrid[hgy0 * holeCols + (c + 1)] = 1;
      inGrid[hgy1 * holeCols + c] = 1;
      inGrid[hgy1 * holeCols + (c + 1)] = 1;
    };

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (silhouetteCells[r * cols + c]) {
          markCellCorners(c, r);
          anyActive = true;
        }
      }
    }

    if (!anyActive) {
      markCellCorners(Math.floor(cols / 2), Math.floor(rows / 2));
    }

    bridgeDisconnectedComponents(inGrid, holeCols, holeRows);
    fillInteriorCavities(inGrid, holeCols, holeRows);
    repairDiagonalPinchVertices(inGrid, holeCols, holeRows);
    fillInteriorCavities(inGrid, holeCols, holeRows);
    return inGrid;
  }

  if (settings.shape !== 'circle') {
    inGrid.fill(1);
    return inGrid;
  }

  let radius = Math.max(holeCols, holeRows) * 0.5 * pitch;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (pattern.cells[r * cols + c] >= 0) {
        const corners: Array<[number, number]> = [
          [c, r],
          [c + 1, r],
          [c, r + 1],
          [c + 1, r + 1],
        ];
        for (const [hc, hr] of corners) {
          const holeCenter = computeHoleCenterWorld(hc, hr, cols, rows, pitch);
          const dist = Math.hypot(holeCenter.x, holeCenter.y) + 1e-4;
          if (dist > radius) radius = dist;
        }
      }
    }
  }

  for (let hgy = 0; hgy < holeRows; hgy++) {
    const hr = rows - hgy;
    for (let hc = 0; hc < holeCols; hc++) {
      const holeCenter = computeHoleCenterWorld(hc, hr, cols, rows, pitch);
      if (Math.hypot(holeCenter.x, holeCenter.y) <= radius) {
        inGrid[hgy * holeCols + hc] = 1;
      }
    }
  }

  // Fallback for very small odd/even grids: ensure at least center cell exists
  let count = 0;
  for (let i = 0; i < inGrid.length; i++) count += inGrid[i];
  if (count === 0) {
    inGrid[Math.floor(holeRows / 2) * holeCols + Math.floor(holeCols / 2)] = 1;
  }

  // Repair any diagonal pinch vertices to guarantee a simple 4-connected boundary loop
  repairDiagonalPinchVertices(inGrid, holeCols, holeRows);

  return inGrid;
}

function extractGridBoundaryLoop(
  inGrid: Uint8Array,
  cols: number,
  rows: number,
  pitch: number,
): Point2D[] {
  const edges = new Map<string, { sx: number; sy: number; ex: number; ey: number }>();
  let firstKey: string | null = null;

  const addEdge = (sx: number, sy: number, ex: number, ey: number): void => {
    const key = `${sx},${sy}`;
    edges.set(key, { sx, sy, ex, ey });
    if (firstKey === null) firstKey = key;
  };

  for (let gy = 0; gy < rows; gy++) {
    for (let c = 0; c < cols; c++) {
      if (inGrid[gy * cols + c] === 0) continue;

      // Bottom neighbor missing
      if (gy === 0 || inGrid[(gy - 1) * cols + c] === 0) {
        for (let i = 0; i < K; i++) {
          addEdge(c * K + i, gy * K, c * K + i + 1, gy * K);
        }
      }
      // Right neighbor missing
      if (c === cols - 1 || inGrid[gy * cols + (c + 1)] === 0) {
        for (let i = 0; i < K; i++) {
          addEdge((c + 1) * K, gy * K + i, (c + 1) * K, gy * K + i + 1);
        }
      }
      // Top neighbor missing
      if (gy === rows - 1 || inGrid[(gy + 1) * cols + c] === 0) {
        for (let i = 0; i < K; i++) {
          addEdge((c + 1) * K - i, (gy + 1) * K, (c + 1) * K - i - 1, (gy + 1) * K);
        }
      }
      // Left neighbor missing
      if (c === 0 || inGrid[gy * cols + (c - 1)] === 0) {
        for (let i = 0; i < K; i++) {
          addEdge(c * K, (gy + 1) * K - i, c * K, (gy + 1) * K - i - 1);
        }
      }
    }
  }

  const loop: Point2D[] = [];
  const startKey = firstKey as string | null;
  if (startKey === null) return loop;

  let curKey: string = startKey;
  const maxSteps = edges.size + 1;
  for (let step = 0; step < maxSteps; step++) {
    const edge = edges.get(curKey);
    if (!edge) break;
    loop.push(gridCoordToWorld(edge.sx, edge.sy, cols, rows, pitch));
    curKey = `${edge.ex},${edge.ey}`;
    if (curKey === startKey) break;
  }

  return loop;
}

function collectCollinearInteriorVertices(
  idxA: number,
  idxB: number,
  idxC: number,
  allRingPoints: Point2D[],
): number[] {
  const a = allRingPoints[idxA];
  const b = allRingPoints[idxB];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const segLenSq = dx * dx + dy * dy;
  if (segLenSq < 1e-18) return [];

  const segLen = Math.sqrt(segLenSq);
  const invLenSq = 1 / segLenSq;
  const minX = Math.min(a.x, b.x) - 1e-6;
  const maxX = Math.max(a.x, b.x) + 1e-6;
  const minY = Math.min(a.y, b.y) - 1e-6;
  const maxY = Math.max(a.y, b.y) + 1e-6;

  const hits: Array<{ idx: number; proj: number }> = [];
  for (let i = 0; i < allRingPoints.length; i++) {
    if (i === idxA || i === idxB || i === idxC) continue;
    const m = allRingPoints[i];
    if (m.x < minX || m.x > maxX || m.y < minY || m.y > maxY) continue;

    const perp = Math.abs((m.x - a.x) * dy - (m.y - a.y) * dx) / segLen;
    if (perp >= 1e-6) continue;

    const proj = ((m.x - a.x) * dx + (m.y - a.y) * dy) * invLenSq;
    if (proj > 1e-6 && proj < 1 - 1e-6) {
      hits.push({ idx: i, proj });
    }
  }

  if (hits.length > 1) {
    hits.sort((u, v) => u.proj - v.proj);
  }
  return hits.map((h) => h.idx);
}

export function generateTemplateMesh(
  pattern: PatternGrid,
  settings: GeometrySettings,
): MeshGenerationResult {
  const t0 = performance.now();

  const cols = Math.max(1, pattern.width);
  const rows = Math.max(1, pattern.height);
  const holeCols = cols + 1;
  const holeRows = rows + 1;
  const pitch = Math.max(1.2, settings.pitchMm);
  const rHole = Math.max(0.25, Math.min(settings.holeDiameterMm / 2, pitch / 2 - 0.15));
  const plateH = Math.max(0.6, settings.plateThicknessMm);
  const rimH = Math.max(0, settings.frameHeightMm);
  const outerH = plateH + rimH;
  const border = Math.max(0.6, settings.borderWidthMm);
  const angleDeg = Number.isFinite(settings.attachmentAngleDeg)
    ? ((settings.attachmentAngleDeg % 360) + 360) % 360
    : 90;

  const customLoopsGrid = settings.shape === 'contour' ? getEffectiveCustomLoops(pattern) : [];
  const hasFreehandContour = customLoopsGrid.length > 0;

  let holeMask: boolean[];
  let inGrid: Uint8Array;
  let freehandWorldLoops: Point2D[][] | null = null;

  if (hasFreehandContour) {
    freehandWorldLoops = customLoopsGrid.map((loop) =>
      contourGridToWorld(loop, cols, rows, pitch),
    );
    inGrid = new Uint8Array(holeCols * holeRows);
    holeMask = new Array<boolean>(holeCols * holeRows).fill(false);

    const markTilesForCell = (c: number, r: number, markHole: boolean): void => {
      const hgy0 = rows - r;
      const hgy1 = rows - (r + 1);
      inGrid[hgy0 * holeCols + c] = 1;
      inGrid[hgy0 * holeCols + (c + 1)] = 1;
      inGrid[hgy1 * holeCols + c] = 1;
      inGrid[hgy1 * holeCols + (c + 1)] = 1;

      if (markHole) {
        holeMask[r * holeCols + c] = true;
        holeMask[r * holeCols + (c + 1)] = true;
        holeMask[(r + 1) * holeCols + c] = true;
        holeMask[(r + 1) * holeCols + (c + 1)] = true;
      }
    };

    let anyMarked = false;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cellIdx = r * cols + c;
        const { x: cx, y: cy } = computeCellCenterWorld(c, r, cols, rows, pitch);
        const insideFreehand = freehandWorldLoops.some((loop) =>
          isPointInsidePolygon(cx, cy, loop),
        );
        const override = pattern.silhouetteMask?.[cellIdx] ?? 0;

        if (insideFreehand && override !== -1 && pattern.cells[cellIdx] >= 0) {
          markTilesForCell(c, r, true);
          anyMarked = true;
        } else if (override === 1) {
          markTilesForCell(c, r, false);
          anyMarked = true;
        }
      }
    }

    if (!anyMarked) {
      let sumX = 0;
      let sumY = 0;
      const primaryLoop = freehandWorldLoops[0];
      for (const p of primaryLoop) {
        sumX += p.x;
        sumY += p.y;
      }
      const fx = primaryLoop.length > 0 ? sumX / primaryLoop.length : 0;
      const fy = primaryLoop.length > 0 ? sumY / primaryLoop.length : 0;

      let bestInsideDistSq = Infinity;
      let bestInsideTile: { hc: number; hgy: number } | null = null;
      let bestAnyDistSq = Infinity;
      let bestAnyTile = { hc: Math.floor(holeCols / 2), hgy: Math.floor(holeRows / 2) };

      for (let hgy = 0; hgy < holeRows; hgy++) {
        const hr = rows - hgy;
        for (let hc = 0; hc < holeCols; hc++) {
          const { x: hx, y: hy } = computeHoleCenterWorld(hc, hr, cols, rows, pitch);
          const dx = hx - fx;
          const dy = hy - fy;
          const dSq = dx * dx + dy * dy;
          if (dSq < bestAnyDistSq) {
            bestAnyDistSq = dSq;
            bestAnyTile = { hc, hgy };
          }
          if (
            dSq < bestInsideDistSq &&
            freehandWorldLoops.some((loop) => isPointInsidePolygon(hx, hy, loop))
          ) {
            bestInsideDistSq = dSq;
            bestInsideTile = { hc, hgy };
          }
        }
      }

      const chosen = bestInsideTile ?? bestAnyTile;
      inGrid[chosen.hgy * holeCols + chosen.hc] = 1;
    }

    bridgeDisconnectedComponents(inGrid, holeCols, holeRows);
    fillInteriorCavities(inGrid, holeCols, holeRows);
    repairDiagonalPinchVertices(inGrid, holeCols, holeRows);
    fillInteriorCavities(inGrid, holeCols, holeRows);
  } else {
    const contourMargin =
      settings.holeMaskMode === 'pattern-only' ? settings.patternMaskMarginCells : 0;
    holeMask =
      settings.shape === 'contour'
        ? computeHoleMask(pattern, 'pattern-only', contourMargin)
        : computeHoleMask(pattern, settings.holeMaskMode, settings.patternMaskMarginCells);
    inGrid = buildCellDomain(pattern, settings, pitch);
  }

  const gridBoundaryLoop = extractGridBoundaryLoop(inGrid, holeCols, holeRows, pitch);

  // Measure grid bounding box & max corner radius
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let maxGridRadius = 0;

  for (const p of gridBoundaryLoop) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    const rad = Math.hypot(p.x, p.y);
    if (rad > maxGridRadius) maxGridRadius = rad;
  }

  // Build smooth outer contour (CCW) & attachment holes (CW)
  let outerContour: Point2D[] = [];
  const extraHoles: Point2D[][] = [];

  if (settings.shape === 'contour') {
    const silhouette =
      freehandWorldLoops && freehandWorldLoops.length > 0
        ? buildFreehandOuterContour({
            inGrid,
            holeCols,
            holeRows,
            stitchCols: cols,
            stitchRows: rows,
            pitch,
            border,
            attachment: settings.attachment,
            attachmentAngleDeg: angleDeg,
            gridBoundaryLoop,
            freehandWorldLoops,
          })
        : buildSilhouetteOuterContour({
            inGrid,
            holeCols,
            holeRows,
            stitchCols: cols,
            stitchRows: rows,
            pitch,
            border,
            attachment: settings.attachment,
            attachmentAngleDeg: angleDeg,
            gridBoundaryLoop,
          });
    outerContour = silhouette.outerContour;
    if (silhouette.extraHole) {
      extraHoles.push(
        buildCwCircle(
          silhouette.extraHole.cx,
          silhouette.extraHole.cy,
          silhouette.extraHole.radius,
          24,
        ),
      );
    }
  } else if (settings.shape === 'circle') {
    const rOuter = maxGridRadius + border;
    if (settings.attachment === 'none') {
      outerContour = buildArcPoints(0, 0, rOuter, 0, 2 * Math.PI, 72);
      outerContour.pop();
    } else {
      const theta = (angleDeg * Math.PI) / 180;
      const isKeychain = settings.attachment === 'keychain';
      const tabHalfW = Math.min(isKeychain ? 6.0 : 5.5, rOuter * 0.65);
      const tabOut = isKeychain ? 3.5 : 3.2;
      const holeR = Math.min(isKeychain ? 2.25 : 2.0, tabHalfW * 0.4);
      const delta = Math.asin(Math.min(0.85, tabHalfW / rOuter));

      const circleArc = buildArcPoints(
        0,
        0,
        rOuter,
        theta + delta,
        theta - delta + 2 * Math.PI,
        64,
      );
      const tabCenterX = Math.cos(theta) * (rOuter + tabOut);
      const tabCenterY = Math.sin(theta) * (rOuter + tabOut);
      const tabArc = buildArcPoints(
        tabCenterX,
        tabCenterY,
        tabHalfW,
        theta - Math.PI / 2,
        theta + Math.PI / 2,
        16,
      );
      outerContour = cleanLoopPoints([...circleArc, ...tabArc]);
      extraHoles.push(buildCwCircle(tabCenterX, tabCenterY, holeR, 24));
    }
  } else {
    const baseLeft = minX - border;
    const baseRight = maxX + border;
    const baseBottom = minY - border;
    const baseTop = maxY + border;

    const theta = (angleDeg * Math.PI) / 180;
    const ux = Math.cos(theta);
    const uy = Math.sin(theta);

    type HitSide = 'right' | 'left' | 'top' | 'bottom';
    let bestT = Infinity;
    let hitSide: HitSide = 'top';
    if (ux > 1e-9) {
      const t = baseRight / ux;
      if (t > 0 && t < bestT) {
        bestT = t;
        hitSide = 'right';
      }
    } else if (ux < -1e-9) {
      const t = baseLeft / ux;
      if (t > 0 && t < bestT) {
        bestT = t;
        hitSide = 'left';
      }
    }
    if (uy > 1e-9) {
      const t = baseTop / uy;
      if (t > 0 && t < bestT) {
        bestT = t;
        hitSide = 'top';
      }
    } else if (uy < -1e-9) {
      const t = baseBottom / uy;
      if (t > 0 && t < bestT) {
        bestT = t;
        hitSide = 'bottom';
      }
    }
    const hitX = bestT * ux;
    const hitY = bestT * uy;

    let minXOut = baseLeft;
    let maxXOut = baseRight;
    let minYOut = baseBottom;
    let maxYOut = baseTop;

    if (settings.attachment === 'hanger') {
      const hangerBorder = Math.max(border, 8.5);
      if (hitSide === 'right') maxXOut = maxX + hangerBorder;
      else if (hitSide === 'left') minXOut = minX - hangerBorder;
      else if (hitSide === 'top') maxYOut = maxY + hangerBorder;
      else minYOut = minY - hangerBorder;
    }

    const outerW = maxXOut - minXOut;
    const outerH2d = maxYOut - minYOut;
    const maxSafeCornerR = Math.max(0.4, (border * Math.SQRT2 - 0.25) / (Math.SQRT2 - 1));
    let cornerR =
      settings.shape === 'rounded'
        ? Math.min(
            Math.max(0.4, settings.cornerRadiusMm),
            Math.min(outerW, outerH2d) * 0.45,
            maxSafeCornerR,
          )
        : 0;

    const isHorizontalSide = hitSide === 'top' || hitSide === 'bottom';
    const sideMin = isHorizontalSide ? minXOut : minYOut;
    const sideMax = isHorizontalSide ? maxXOut : maxYOut;
    const sideSpan = sideMax - sideMin;
    const rawAlong = isHorizontalSide ? hitX : hitY;

    if (settings.attachment === 'hanger') {
      const holeR = Math.max(0.8, Math.min(2.0, (sideSpan - 1.2) * 0.25));
      if (cornerR > 0) {
        const maxCornerForHanger = (sideSpan - 2 * (holeR + 1.5)) * 0.5;
        if (cornerR > maxCornerForHanger) {
          cornerR = Math.max(0.2, maxCornerForHanger);
        }
      }
      const clampMin = sideMin + cornerR + holeR + 1.5;
      const clampMax = sideMax - cornerR - holeR - 1.5;
      const along =
        clampMin <= clampMax
          ? Math.max(clampMin, Math.min(clampMax, rawAlong))
          : (sideMin + sideMax) * 0.5;

      let hx = along;
      let hy = along;
      if (hitSide === 'right') hx = maxXOut - 4.25;
      else if (hitSide === 'left') hx = minXOut + 4.25;
      else if (hitSide === 'top') hy = maxYOut - 4.25;
      else hy = minYOut + 4.25;

      extraHoles.push(buildCwCircle(hx, hy, holeR, 24));
    }

    let bottomTabPts: Point2D[] = [];
    let rightTabPts: Point2D[] = [];
    let topTabPts: Point2D[] = [];
    let leftTabPts: Point2D[] = [];

    if (settings.attachment === 'keychain') {
      let tabHalfW = 6.0;
      if (2 * tabHalfW > sideSpan - 0.8) {
        tabHalfW = Math.max(1.2, (sideSpan - 0.8) * 0.5);
      }
      if (cornerR > 0) {
        const maxCornerForTab = (sideSpan - 2 * tabHalfW - 0.4) * 0.5;
        if (cornerR > maxCornerForTab) {
          cornerR = Math.max(0.2, maxCornerForTab);
        }
      }
      const clampMin = sideMin + cornerR + 0.2 + tabHalfW;
      const clampMax = sideMax - cornerR - 0.2 - tabHalfW;
      const along =
        clampMin <= clampMax
          ? Math.max(clampMin, Math.min(clampMax, rawAlong))
          : (sideMin + sideMax) * 0.5;

      const tabOut = 3.5;
      const holeR = Math.min(2.25, tabHalfW * 0.4);

      if (hitSide === 'bottom') {
        const cx = along;
        const cy = minYOut - tabOut;
        bottomTabPts = [
          { x: cx - tabHalfW, y: minYOut },
          ...buildArcPoints(cx, cy, tabHalfW, Math.PI, 2 * Math.PI, 16),
          { x: cx + tabHalfW, y: minYOut },
        ];
        extraHoles.push(buildCwCircle(cx, cy, holeR, 24));
      } else if (hitSide === 'right') {
        const cx = maxXOut + tabOut;
        const cy = along;
        rightTabPts = [
          { x: maxXOut, y: cy - tabHalfW },
          ...buildArcPoints(cx, cy, tabHalfW, -Math.PI / 2, Math.PI / 2, 16),
          { x: maxXOut, y: cy + tabHalfW },
        ];
        extraHoles.push(buildCwCircle(cx, cy, holeR, 24));
      } else if (hitSide === 'top') {
        const cx = along;
        const cy = maxYOut + tabOut;
        topTabPts = [
          { x: cx + tabHalfW, y: maxYOut },
          ...buildArcPoints(cx, cy, tabHalfW, 0, Math.PI, 16),
          { x: cx - tabHalfW, y: maxYOut },
        ];
        extraHoles.push(buildCwCircle(cx, cy, holeR, 24));
      } else {
        const cx = minXOut - tabOut;
        const cy = along;
        leftTabPts = [
          { x: minXOut, y: cy + tabHalfW },
          ...buildArcPoints(cx, cy, tabHalfW, Math.PI / 2, 1.5 * Math.PI, 16),
          { x: minXOut, y: cy - tabHalfW },
        ];
        extraHoles.push(buildCwCircle(cx, cy, holeR, 24));
      }
    }

    if (settings.shape === 'rectangle') {
      const raw: Point2D[] = [
        { x: minXOut, y: minYOut },
        ...bottomTabPts,
        { x: maxXOut, y: minYOut },
        ...rightTabPts,
        { x: maxXOut, y: maxYOut },
        ...topTabPts,
        { x: minXOut, y: maxYOut },
        ...leftTabPts,
      ];
      outerContour = cleanLoopPoints(raw);
    } else {
      const bl = buildArcPoints(minXOut + cornerR, minYOut + cornerR, cornerR, Math.PI, 1.5 * Math.PI, 8);
      const br = buildArcPoints(maxXOut - cornerR, minYOut + cornerR, cornerR, 1.5 * Math.PI, 2 * Math.PI, 8);
      const tr = buildArcPoints(maxXOut - cornerR, maxYOut - cornerR, cornerR, 0, 0.5 * Math.PI, 8);
      const tl = buildArcPoints(minXOut + cornerR, maxYOut - cornerR, cornerR, 0.5 * Math.PI, Math.PI, 8);
      outerContour = cleanLoopPoints([
        ...bl,
        ...bottomTabPts,
        ...br,
        ...rightTabPts,
        ...tr,
        ...topTabPts,
        ...tl,
        ...leftTabPts,
      ]);
    }
  }

  // Dynamic triangle accumulator
  const coordsList: number[] = [];
  const pushTri = (
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
  ): void => {
    coordsList.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  };

  let holeCount = 0;

  // 1. Emit analytical cell tiles (top z=plateH, bottom z=0, and hole barrel walls)
  const S = 4 * K; // 16 segments
  const px = new Float64Array(S);
  const py = new Float64Array(S);
  const hx = new Float64Array(S);
  const hy = new Float64Array(S);

  for (let hgy = 0; hgy < holeRows; hgy++) {
    const hr = rows - hgy;
    for (let hc = 0; hc < holeCols; hc++) {
      if (inGrid[hgy * holeCols + hc] === 0) continue;

      const center = computeHoleCenterWorld(hc, hr, cols, rows, pitch);
      const cx = center.x;
      const cy = center.y;

      // Exact CCW perimeter coordinates using shared integer sub-grid coordinates
      let idx = 0;
      for (let i = 0; i < K; i++) {
        const pt = gridCoordToWorld(hc * K + i, hgy * K, holeCols, holeRows, pitch);
        px[idx] = pt.x;
        py[idx] = pt.y;
        idx++;
      }
      for (let i = 0; i < K; i++) {
        const pt = gridCoordToWorld((hc + 1) * K, hgy * K + i, holeCols, holeRows, pitch);
        px[idx] = pt.x;
        py[idx] = pt.y;
        idx++;
      }
      for (let i = 0; i < K; i++) {
        const pt = gridCoordToWorld((hc + 1) * K - i, (hgy + 1) * K, holeCols, holeRows, pitch);
        px[idx] = pt.x;
        py[idx] = pt.y;
        idx++;
      }
      for (let i = 0; i < K; i++) {
        const pt = gridCoordToWorld(hc * K, (hgy + 1) * K - i, holeCols, holeRows, pitch);
        px[idx] = pt.x;
        py[idx] = pt.y;
        idx++;
      }

      const isHole = holeMask[hr * holeCols + hc];
      if (isHole) {
        holeCount++;
        for (let j = 0; j < S; j++) {
          const angle = Math.atan2(py[j] - cy, px[j] - cx);
          const cosA = Math.cos(angle);
          const sinA = Math.sin(angle);
          if (settings.holeShape === 'rounded-square') {
            const ca = Math.abs(cosA);
            const sa = Math.abs(sinA);
            const scale = rHole / Math.pow(Math.pow(ca, 4) + Math.pow(sa, 4), 0.25);
            hx[j] = cx + scale * cosA;
            hy[j] = cy + scale * sinA;
          } else {
            hx[j] = cx + rHole * cosA;
            hy[j] = cy + rHole * sinA;
          }
        }

        for (let j = 0; j < S; j++) {
          const jn = (j + 1) % S;
          // Top face (z = plateH, +Z)
          pushTri(px[j], py[j], plateH, px[jn], py[jn], plateH, hx[jn], hy[jn], plateH);
          pushTri(px[j], py[j], plateH, hx[jn], hy[jn], plateH, hx[j], hy[j], plateH);
          // Bottom face (z = 0, -Z)
          pushTri(px[j], py[j], 0, hx[jn], hy[jn], 0, px[jn], py[jn], 0);
          pushTri(px[j], py[j], 0, hx[j], hy[j], 0, hx[jn], hy[jn], 0);
          // Hole barrel wall (inward toward hole center)
          pushTri(hx[j], hy[j], plateH, hx[jn], hy[jn], plateH, hx[jn], hy[jn], 0);
          pushTri(hx[j], hy[j], plateH, hx[jn], hy[jn], 0, hx[j], hy[j], 0);
        }
      } else {
        // Solid cell
        for (let j = 0; j < S; j++) {
          const jn = (j + 1) % S;
          // Top face (z = plateH, +Z)
          pushTri(cx, cy, plateH, px[j], py[j], plateH, px[jn], py[jn], plateH);
          // Bottom face (z = 0, -Z)
          pushTri(cx, cy, 0, px[jn], py[jn], 0, px[j], py[j], 0);
        }
      }
    }
  }

  // 2. Outer Ring Triangulation via Earcut
  const flatCoords: number[] = [];
  const allRingPoints: Point2D[] = [];
  const holeIndices: number[] = [];

  for (const p of outerContour) {
    flatCoords.push(p.x, p.y);
    allRingPoints.push(p);
  }

  // gridBoundaryLoop is CCW, Earcut expects holes in CW order (so reverse copy for Earcut)
  const gridHoleForEarcut = gridBoundaryLoop.slice().reverse();
  holeIndices.push(allRingPoints.length);
  for (const p of gridHoleForEarcut) {
    flatCoords.push(p.x, p.y);
    allRingPoints.push(p);
  }

  for (const hole of extraHoles) {
    holeIndices.push(allRingPoints.length);
    for (const p of hole) {
      flatCoords.push(p.x, p.y);
      allRingPoints.push(p);
    }
  }

  const earcutIndices = earcut(flatCoords, holeIndices, 2);

  const splitTriangleAlongEdge = (
    tris: Array<[number, number, number]>,
    u: number,
    v: number,
    mids: number[],
  ): Array<[number, number, number]> => {
    if (mids.length === 0) return tris;
    const next: Array<[number, number, number]> = [];
    for (const [t0, t1, t2] of tris) {
      let apex = -1;
      let matched = false;
      if (t0 === u && t1 === v) {
        apex = t2;
        matched = true;
      } else if (t1 === u && t2 === v) {
        apex = t0;
        matched = true;
      } else if (t2 === u && t0 === v) {
        apex = t1;
        matched = true;
      }

      if (!matched) {
        next.push([t0, t1, t2]);
      } else {
        let prev = u;
        for (const m of mids) {
          next.push([prev, m, apex]);
          prev = m;
        }
        next.push([prev, v, apex]);
      }
    }
    return next;
  };

  for (let i = 0; i < earcutIndices.length; i += 3) {
    const ia = earcutIndices[i];
    let ib = earcutIndices[i + 1];
    let ic = earcutIndices[i + 2];

    const a = allRingPoints[ia];
    const b = allRingPoints[ib];
    const c = allRingPoints[ic];
    const area2 = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (Math.abs(area2) < 1e-9) continue;
    if (area2 < 0) {
      const tmp = ib;
      ib = ic;
      ic = tmp;
    }

    const sAB = collectCollinearInteriorVertices(ia, ib, ic, allRingPoints);
    const sBC = collectCollinearInteriorVertices(ib, ic, ia, allRingPoints);
    const sCA = collectCollinearInteriorVertices(ic, ia, ib, allRingPoints);

    let tris: Array<[number, number, number]> = [[ia, ib, ic]];
    tris = splitTriangleAlongEdge(tris, ia, ib, sAB);
    tris = splitTriangleAlongEdge(tris, ib, ic, sBC);
    tris = splitTriangleAlongEdge(tris, ic, ia, sCA);

    for (const [ta, tb, tc] of tris) {
      const pa = allRingPoints[ta];
      const pb = allRingPoints[tb];
      const pc = allRingPoints[tc];
      // Ring top (z = outerH, +Z)
      pushTri(pa.x, pa.y, outerH, pb.x, pb.y, outerH, pc.x, pc.y, outerH);
      // Ring bottom (z = 0, -Z)
      pushTri(pa.x, pa.y, 0, pc.x, pc.y, 0, pb.x, pb.y, 0);
    }
  }

  // 3. Outer Vertical Wall along outerContour (CCW, z = 0..outerH)
  for (let i = 0; i < outerContour.length; i++) {
    const p = outerContour[i];
    const q = outerContour[(i + 1) % outerContour.length];
    pushTri(p.x, p.y, 0, q.x, q.y, 0, q.x, q.y, outerH);
    pushTri(p.x, p.y, 0, q.x, q.y, outerH, p.x, p.y, outerH);
  }

  // 4. Extra Hole Barrel Walls (CW, z = 0..outerH)
  for (const hole of extraHoles) {
    for (let i = 0; i < hole.length; i++) {
      const u = hole[i];
      const v = hole[(i + 1) % hole.length];
      pushTri(u.x, u.y, 0, v.x, v.y, 0, v.x, v.y, outerH);
      pushTri(u.x, u.y, 0, v.x, v.y, outerH, u.x, u.y, outerH);
    }
  }

  // 5. Inner Riser Wall along gridBoundaryLoop (CCW, z = plateH..outerH, only if rimH > 0)
  if (rimH > 0) {
    for (let i = 0; i < gridBoundaryLoop.length; i++) {
      const a = gridBoundaryLoop[i];
      const b = gridBoundaryLoop[(i + 1) % gridBoundaryLoop.length];
      pushTri(a.x, a.y, plateH, a.x, a.y, outerH, b.x, b.y, outerH);
      pushTri(a.x, a.y, plateH, b.x, b.y, outerH, b.x, b.y, plateH);
    }
  }

  // Pack positions, compute flat unit normals, and measure overall bounds
  const positions = new Float32Array(coordsList);
  const normals = new Float32Array(positions.length);
  const triangleCount = positions.length / 9;

  let bMinX = Infinity;
  let bMaxX = -Infinity;
  let bMinY = Infinity;
  let bMaxY = -Infinity;

  for (const p of outerContour) {
    if (p.x < bMinX) bMinX = p.x;
    if (p.x > bMaxX) bMaxX = p.x;
    if (p.y < bMinY) bMinY = p.y;
    if (p.y > bMaxY) bMaxY = p.y;
  }

  for (let t = 0; t < triangleCount; t++) {
    const off = t * 9;
    const ax = positions[off];
    const ay = positions[off + 1];
    const az = positions[off + 2];
    const bx = positions[off + 3];
    const by = positions[off + 4];
    const bz = positions[off + 5];
    const cx = positions[off + 6];
    const cy = positions[off + 7];
    const cz = positions[off + 8];

    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;

    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;

    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-12) {
      nx /= len;
      ny /= len;
      nz /= len;
    } else {
      nx = 0;
      ny = 0;
      nz = az >= plateH * 0.5 ? 1 : -1;
    }

    for (let v = 0; v < 3; v++) {
      const nOff = off + v * 3;
      normals[nOff] = nx;
      normals[nOff + 1] = ny;
      normals[nOff + 2] = nz;
    }
  }

  const generationMs = performance.now() - t0;

  return {
    positions,
    normals,
    triangleCount,
    holeCount,
    boundsMm: {
      width: bMaxX - bMinX,
      height: bMaxY - bMinY,
      depth: outerH,
    },
    minWallMm: computeMinWallMm(settings),
    generationMs,
    gridOriginX: (-holeCols / 2) * pitch,
    gridOriginY: (-holeRows / 2) * pitch,
  };
}
