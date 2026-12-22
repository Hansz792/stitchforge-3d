import type {
  ContourPoint,
  GeometrySettings,
  HoleMaskMode,
  PaletteEntry,
  PatternGrid,
  ProjectSnapshot,
  SplinePath,
} from '../types/project';
import { cloneSplinePaths, sampleSplinePath } from './splineUtils';

export function contourGridToWorld(
  contour: ContourPoint[],
  stitchCols: number,
  stitchRows: number,
  pitch: number,
): Array<{ x: number; y: number }> {
  return contour.map((pt) => ({
    x: (pt.x - stitchCols / 2) * pitch,
    y: (stitchRows / 2 - pt.y) * pitch,
  }));
}

export function createBlankPattern(width: number, height: number): PatternGrid {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  return {
    width: w,
    height: h,
    cells: new Array<number>(w * h).fill(-1),
  };
}

export function resizePattern(
  pattern: PatternGrid,
  newWidth: number,
  newHeight: number,
): PatternGrid {
  const w = Math.max(1, Math.round(newWidth));
  const h = Math.max(1, Math.round(newHeight));
  const cells = new Array<number>(w * h).fill(-1);
  const silhouetteMask = pattern.silhouetteMask
    ? new Array<number>(w * h).fill(0)
    : undefined;

  const offsetX = Math.floor((w - pattern.width) / 2);
  const offsetY = Math.floor((h - pattern.height) / 2);

  for (let y = 0; y < h; y++) {
    const srcY = y - offsetY;
    if (srcY < 0 || srcY >= pattern.height) continue;
    for (let x = 0; x < w; x++) {
      const srcX = x - offsetX;
      if (srcX < 0 || srcX >= pattern.width) continue;
      const dstIdx = y * w + x;
      const srcIdx = srcY * pattern.width + srcX;
      cells[dstIdx] = pattern.cells[srcIdx];
      if (silhouetteMask && pattern.silhouetteMask) {
        silhouetteMask[dstIdx] = pattern.silhouetteMask[srcIdx];
      }
    }
  }

  const customContour = pattern.customContour
    ? pattern.customContour.map((p) => ({ x: p.x + offsetX, y: p.y + offsetY }))
    : undefined;

  const customPaths = pattern.customPaths
    ? pattern.customPaths.map((path) => ({
        ...path,
        nodes: path.nodes.map((n) => ({
          ...n,
          x: n.x + offsetX,
          y: n.y + offsetY,
        })),
      }))
    : undefined;

  return {
    width: w,
    height: h,
    cells,
    ...(silhouetteMask ? { silhouetteMask } : {}),
    ...(customContour ? { customContour } : {}),
    ...(customPaths ? { customPaths } : {}),
  };
}

export function floodFill(
  pattern: PatternGrid,
  startX: number,
  startY: number,
  newColorIdx: number,
): PatternGrid {
  const { width, height } = pattern;
  const cells = pattern.cells.slice();
  const silhouetteMask = pattern.silhouetteMask ? pattern.silhouetteMask.slice() : undefined;
  const maskFields = {
    ...(silhouetteMask ? { silhouetteMask } : {}),
    ...cloneCustomContourField(pattern),
  };

  if (startX < 0 || startX >= width || startY < 0 || startY >= height) {
    return { ...pattern, cells, ...maskFields };
  }

  const startIdx = startY * width + startX;
  const target = cells[startIdx];
  if (target === newColorIdx) {
    return { ...pattern, cells, ...maskFields };
  }

  const paintCell = (idx: number): void => {
    cells[idx] = newColorIdx;
    if (newColorIdx >= 0 && silhouetteMask && silhouetteMask[idx] === -1) {
      silhouetteMask[idx] = 0;
    }
  };

  const queue: number[] = [startIdx];
  paintCell(startIdx);

  let head = 0;
  while (head < queue.length) {
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx - x) / width;

    if (x > 0 && cells[idx - 1] === target) {
      paintCell(idx - 1);
      queue.push(idx - 1);
    }
    if (x + 1 < width && cells[idx + 1] === target) {
      paintCell(idx + 1);
      queue.push(idx + 1);
    }
    if (y > 0 && cells[idx - width] === target) {
      paintCell(idx - width);
      queue.push(idx - width);
    }
    if (y + 1 < height && cells[idx + width] === target) {
      paintCell(idx + width);
      queue.push(idx + width);
    }
  }

  return { ...pattern, cells, ...maskFields };
}

export function countStitchesByPalette(
  pattern: PatternGrid,
  paletteLength: number,
): number[] {
  const counts = new Array<number>(Math.max(0, paletteLength)).fill(0);
  for (let i = 0; i < pattern.cells.length; i++) {
    const c = pattern.cells[i];
    if (c >= 0 && c < counts.length) {
      counts[c]++;
    }
  }
  return counts;
}

export function getTotalStitchCount(pattern: PatternGrid): number {
  let total = 0;
  for (let i = 0; i < pattern.cells.length; i++) {
    if (pattern.cells[i] >= 0) {
      total++;
    }
  }
  return total;
}

function cloneSilhouetteMaskField(
  pattern: PatternGrid,
): { silhouetteMask?: number[]; customContour?: ContourPoint[]; customPaths?: SplinePath[] } {
  return {
    ...(pattern.silhouetteMask ? { silhouetteMask: pattern.silhouetteMask.slice() } : {}),
    ...cloneCustomContourField(pattern),
  };
}

function cloneCustomContourField(
  pattern: PatternGrid,
): { customContour?: ContourPoint[]; customPaths?: SplinePath[] } {
  return {
    ...(pattern.customContour
      ? { customContour: pattern.customContour.map((p) => ({ x: p.x, y: p.y })) }
      : {}),
    ...(pattern.customPaths
      ? { customPaths: cloneSplinePaths(pattern.customPaths) }
      : {}),
  };
}

export function mergePaletteColor(
  pattern: PatternGrid,
  palette: PaletteEntry[],
  fromIndex: number,
  toIndex: number,
): { pattern: PatternGrid; palette: PaletteEntry[] } {
  const maskFields = cloneSilhouetteMaskField(pattern);
  if (
    fromIndex < 0 ||
    fromIndex >= palette.length ||
    toIndex < 0 ||
    toIndex >= palette.length ||
    fromIndex === toIndex
  ) {
    return {
      pattern: { ...pattern, cells: pattern.cells.slice(), ...maskFields },
      palette: palette.map((entry, idx) => ({ ...entry, symbolIndex: idx })),
    };
  }

  const cells = pattern.cells.map((c) => {
    if (c < 0) return -1;
    const mapped = c === fromIndex ? toIndex : c;
    return mapped > fromIndex ? mapped - 1 : mapped;
  });

  const nextPalette = palette
    .filter((_, idx) => idx !== fromIndex)
    .map((entry, idx) => ({
      ...entry,
      symbolIndex: idx,
    }));

  return {
    pattern: { ...pattern, cells, ...maskFields },
    palette: nextPalette,
  };
}

export function removePaletteColor(
  pattern: PatternGrid,
  palette: PaletteEntry[],
  removeIndex: number,
): { pattern: PatternGrid; palette: PaletteEntry[] } {
  const maskFields = cloneSilhouetteMaskField(pattern);
  if (removeIndex < 0 || removeIndex >= palette.length) {
    return {
      pattern: { ...pattern, cells: pattern.cells.slice(), ...maskFields },
      palette: palette.map((entry, idx) => ({ ...entry, symbolIndex: idx })),
    };
  }

  const cells = pattern.cells.map((c) => {
    if (c === removeIndex) return -1;
    if (c > removeIndex) return c - 1;
    return c;
  });

  const nextPalette = palette
    .filter((_, idx) => idx !== removeIndex)
    .map((entry, idx) => ({
      ...entry,
      symbolIndex: idx,
    }));

  return {
    pattern: { ...pattern, cells, ...maskFields },
    palette: nextPalette,
  };
}

export function computeMinWallMm(settings: GeometrySettings): number {
  return settings.pitchMm - settings.holeDiameterMm;
}

function computeAutoActiveCells(pattern: PatternGrid, marginCells: number): Uint8Array {
  const { width, height, cells } = pattern;
  const len = width * height;
  const margin = Math.max(0, Math.round(marginCells));
  const rowActive = new Uint8Array(len);

  // Separable O(W*H) horizontal dilation over stitch cells
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    let windowSum = 0;
    for (let x = 0; x <= Math.min(width - 1, margin); x++) {
      if (cells[rowOff + x] >= 0) windowSum++;
    }
    for (let x = 0; x < width; x++) {
      if (windowSum > 0) rowActive[rowOff + x] = 1;
      const outX = x - margin;
      if (outX >= 0 && cells[rowOff + outX] >= 0) windowSum--;
      const inX = x + margin + 1;
      if (inX < width && cells[rowOff + inX] >= 0) windowSum++;
    }
  }

  // Separable O(W*H) vertical dilation
  const active = new Uint8Array(len);
  for (let sc = 0; sc < width; sc++) {
    let windowSum = 0;
    for (let sr = 0; sr <= Math.min(height - 1, margin); sr++) {
      windowSum += rowActive[sr * width + sc];
    }
    for (let sr = 0; sr < height; sr++) {
      if (windowSum > 0) active[sr * width + sc] = 1;
      const outY = sr - margin;
      if (outY >= 0) windowSum -= rowActive[outY * width + sc];
      const inY = sr + margin + 1;
      if (inY < height) windowSum += rowActive[inY * width + sc];
    }
  }

  return active;
}

export function computeEffectiveSilhouetteCells(
  pattern: PatternGrid,
  marginCells: number,
): boolean[] {
  const len = pattern.width * pattern.height;
  const active = computeAutoActiveCells(pattern, marginCells);
  const mask = pattern.silhouetteMask;
  const result = new Array<boolean>(len);

  for (let i = 0; i < len; i++) {
    const override = mask?.[i];
    if (override === 1) {
      result[i] = true;
    } else if (override === -1) {
      result[i] = false;
    } else {
      result[i] = active[i] === 1;
    }
  }

  return result;
}

export function floodFillSilhouette(
  pattern: PatternGrid,
  startX: number,
  startY: number,
  marginCells: number,
  targetState: 1 | -1,
): PatternGrid {
  const { width, height } = pattern;
  const cells = pattern.cells.slice();
  const silhouetteMask = pattern.silhouetteMask
    ? pattern.silhouetteMask.slice()
    : new Array<number>(width * height).fill(0);

  if (startX < 0 || startX >= width || startY < 0 || startY >= height) {
    return { ...pattern, cells, silhouetteMask, ...cloneCustomContourField(pattern) };
  }

  const effective = computeEffectiveSilhouetteCells(pattern, marginCells);
  const startIdx = startY * width + startX;
  const targetEffective = effective[startIdx];
  const visited = new Uint8Array(width * height);
  const queue: number[] = [startIdx];
  visited[startIdx] = 1;

  let head = 0;
  while (head < queue.length) {
    const idx = queue[head++];
    silhouetteMask[idx] = targetState;
    if (targetState === -1) {
      cells[idx] = -1;
    }

    const x = idx % width;
    const y = (idx - x) / width;

    if (x > 0) {
      const nIdx = idx - 1;
      if (!visited[nIdx] && effective[nIdx] === targetEffective) {
        visited[nIdx] = 1;
        queue.push(nIdx);
      }
    }
    if (x + 1 < width) {
      const nIdx = idx + 1;
      if (!visited[nIdx] && effective[nIdx] === targetEffective) {
        visited[nIdx] = 1;
        queue.push(nIdx);
      }
    }
    if (y > 0) {
      const nIdx = idx - width;
      if (!visited[nIdx] && effective[nIdx] === targetEffective) {
        visited[nIdx] = 1;
        queue.push(nIdx);
      }
    }
    if (y + 1 < height) {
      const nIdx = idx + width;
      if (!visited[nIdx] && effective[nIdx] === targetEffective) {
        visited[nIdx] = 1;
        queue.push(nIdx);
      }
    }
  }

  return { ...pattern, cells, silhouetteMask, ...cloneCustomContourField(pattern) };
}

export function getEffectiveCustomLoops(pattern: PatternGrid): ContourPoint[][] {
  if (pattern.customPaths && pattern.customPaths.length > 0) {
    return pattern.customPaths
      .filter((p) => p.nodes.length >= 3)
      .map((p) => sampleSplinePath(p, 16));
  }
  if (pattern.customContour && pattern.customContour.length >= 3) {
    return [pattern.customContour];
  }
  return [];
}

export function hasManualSilhouetteEdits(pattern: PatternGrid): boolean {
  return (
    (pattern.customPaths !== undefined && pattern.customPaths.length > 0) ||
    (pattern.customContour !== undefined && pattern.customContour.length >= 3) ||
    Boolean(pattern.silhouetteMask && pattern.silhouetteMask.some((v) => v !== 0))
  );
}

export function computeHoleMask(
  pattern: PatternGrid,
  mode: HoleMaskMode,
  marginCells: number,
): boolean[] {
  const { width, height } = pattern;
  const holeCols = width + 1;
  const holeRows = height + 1;
  const holeLen = holeCols * holeRows;

  if (mode === 'full') {
    return new Array<boolean>(holeLen).fill(true);
  }

  const active = computeAutoActiveCells(pattern, marginCells);
  const mask = new Array<boolean>(holeLen).fill(false);
  let anyMarked = false;

  for (let sr = 0; sr < height; sr++) {
    for (let sc = 0; sc < width; sc++) {
      const idx = sr * width + sc;
      if (active[idx] === 1 && pattern.silhouetteMask?.[idx] !== -1) {
        mask[sr * holeCols + sc] = true;
        mask[sr * holeCols + (sc + 1)] = true;
        mask[(sr + 1) * holeCols + sc] = true;
        mask[(sr + 1) * holeCols + (sc + 1)] = true;
        anyMarked = true;
      }
    }
  }

  if (!anyMarked) {
    const sc = Math.floor(width / 2);
    const sr = Math.floor(height / 2);
    mask[sr * holeCols + sc] = true;
    mask[sr * holeCols + (sc + 1)] = true;
    mask[(sr + 1) * holeCols + sc] = true;
    mask[(sr + 1) * holeCols + (sc + 1)] = true;
  }

  return mask;
}

export function serializeProject(snapshot: ProjectSnapshot): string {
  return JSON.stringify(snapshot, null, 2);
}

const VALID_SHAPES = new Set(['contour', 'rectangle', 'rounded', 'circle']);
const VALID_HOLE_SHAPES = new Set(['circle', 'rounded-square']);
const VALID_ATTACHMENTS = new Set(['none', 'keychain', 'hanger']);
const VALID_MASK_MODES = new Set(['full', 'pattern-only']);
const VALID_PRINTER_PRESETS = new Set(['a1-mini', 'a1-p1-x1', 'custom']);

export function parseProject(jsonStr: string): ProjectSnapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonStr);
  } catch (err) {
    throw new Error(
      `Invalid project JSON: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid project file: root must be a JSON object.');
  }

  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1) {
    throw new Error(`Unsupported project version: ${String(obj.version)}. Expected version 1.`);
  }

  if (typeof obj.title !== 'string') {
    throw new Error('Invalid project file: "title" must be a string.');
  }

  if (!Array.isArray(obj.palette)) {
    throw new Error('Invalid project file: "palette" must be an array.');
  }

  for (let i = 0; i < obj.palette.length; i++) {
    const entry = obj.palette[i] as Record<string, unknown> | null;
    if (!entry || typeof entry !== 'object') {
      throw new Error(`Invalid project file: palette[${i}] must be an object.`);
    }
    if (typeof entry.id !== 'string' || typeof entry.symbolIndex !== 'number') {
      throw new Error(`Invalid project file: palette[${i}] is missing valid id or symbolIndex.`);
    }
    const dmc = entry.dmc as Record<string, unknown> | null;
    if (
      !dmc ||
      typeof dmc !== 'object' ||
      typeof dmc.code !== 'string' ||
      typeof dmc.name !== 'string' ||
      typeof dmc.hex !== 'string' ||
      typeof dmc.r !== 'number' ||
      typeof dmc.g !== 'number' ||
      typeof dmc.b !== 'number' ||
      !Array.isArray(dmc.lab) ||
      dmc.lab.length !== 3 ||
      dmc.lab.some((v) => typeof v !== 'number' || !Number.isFinite(v))
    ) {
      throw new Error(`Invalid project file: palette[${i}].dmc is malformed.`);
    }
  }

  const pat = obj.pattern as Record<string, unknown> | null;
  if (!pat || typeof pat !== 'object') {
    throw new Error('Invalid project file: "pattern" must be an object.');
  }
  const width = pat.width;
  const height = pat.height;
  if (
    typeof width !== 'number' ||
    !Number.isInteger(width) ||
    width < 1 ||
    typeof height !== 'number' ||
    !Number.isInteger(height) ||
    height < 1
  ) {
    throw new Error('Invalid project file: pattern dimensions must be positive integers.');
  }
  if (!Array.isArray(pat.cells) || pat.cells.length !== width * height) {
    throw new Error(
      `Invalid project file: pattern.cells length must equal width * height (${width * height}).`,
    );
  }
  for (let i = 0; i < pat.cells.length; i++) {
    const cell = pat.cells[i];
    if (
      typeof cell !== 'number' ||
      !Number.isInteger(cell) ||
      cell < -1 ||
      cell >= obj.palette.length
    ) {
      throw new Error(
        `Invalid project file: pattern.cells[${i}] value (${String(cell)}) is out of range.`,
      );
    }
  }
  if (pat.silhouetteMask !== undefined) {
    if (!Array.isArray(pat.silhouetteMask) || pat.silhouetteMask.length !== width * height) {
      throw new Error(
        `Invalid project file: pattern.silhouetteMask length must equal width * height (${width * height}).`,
      );
    }
    for (let i = 0; i < pat.silhouetteMask.length; i++) {
      const val = pat.silhouetteMask[i];
      if (val !== -1 && val !== 0 && val !== 1) {
        throw new Error(
          `Invalid project file: pattern.silhouetteMask[${i}] value (${String(val)}) must be -1, 0, or 1.`,
        );
      }
    }
  }
  if (pat.customContour !== undefined) {
    if (!Array.isArray(pat.customContour) || pat.customContour.length < 3) {
      throw new Error(
        'Invalid project file: pattern.customContour must be an array of at least 3 points.',
      );
    }
    for (let i = 0; i < pat.customContour.length; i++) {
      const pt = pat.customContour[i] as Record<string, unknown> | null;
      if (
        !pt ||
        typeof pt !== 'object' ||
        Array.isArray(pt) ||
        typeof pt.x !== 'number' ||
        !Number.isFinite(pt.x) ||
        typeof pt.y !== 'number' ||
        !Number.isFinite(pt.y)
      ) {
        throw new Error(
          `Invalid project file: pattern.customContour[${i}] must be an object with finite numeric x and y.`,
        );
      }
    }
  }
  if (pat.customPaths !== undefined) {
    if (!Array.isArray(pat.customPaths)) {
      throw new Error('Invalid project file: pattern.customPaths must be an array.');
    }
    for (let i = 0; i < pat.customPaths.length; i++) {
      const sp = pat.customPaths[i] as Record<string, unknown> | null;
      if (
        !sp ||
        typeof sp !== 'object' ||
        Array.isArray(sp) ||
        typeof sp.id !== 'string' ||
        typeof sp.closed !== 'boolean' ||
        !Array.isArray(sp.nodes)
      ) {
        throw new Error(
          `Invalid project file: pattern.customPaths[${i}] must have string id, boolean closed, and nodes array.`,
        );
      }
      for (let j = 0; j < sp.nodes.length; j++) {
        const node = sp.nodes[j] as Record<string, unknown> | null;
        if (
          !node ||
          typeof node !== 'object' ||
          Array.isArray(node) ||
          typeof node.x !== 'number' ||
          !Number.isFinite(node.x) ||
          typeof node.y !== 'number' ||
          !Number.isFinite(node.y) ||
          typeof node.inX !== 'number' ||
          !Number.isFinite(node.inX) ||
          typeof node.inY !== 'number' ||
          !Number.isFinite(node.inY) ||
          typeof node.outX !== 'number' ||
          !Number.isFinite(node.outX) ||
          typeof node.outY !== 'number' ||
          !Number.isFinite(node.outY) ||
          typeof node.smooth !== 'boolean'
        ) {
          throw new Error(
            `Invalid project file: pattern.customPaths[${i}].nodes[${j}] is malformed.`,
          );
        }
      }
    }
  }

  const geo = obj.geometry as Record<string, unknown> | null;
  if (!geo || typeof geo !== 'object') {
    throw new Error('Invalid project file: "geometry" must be an object.');
  }

  const numericGeoFields = [
    'pitchMm',
    'holeDiameterMm',
    'plateThicknessMm',
    'borderWidthMm',
    'frameHeightMm',
    'cornerRadiusMm',
    'patternMaskMarginCells',
    'customBedMm',
  ] as const;

  for (const field of numericGeoFields) {
    const val = geo[field];
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      throw new Error(`Invalid project file: geometry.${field} must be a finite number.`);
    }
  }

  if ((geo.borderWidthMm as number) < 0.5) {
    throw new Error('Invalid project file: geometry.borderWidthMm must be at least 0.5.');
  }

  let normalizedAngle = 90;
  if (geo.attachmentAngleDeg !== undefined) {
    if (typeof geo.attachmentAngleDeg !== 'number' || !Number.isFinite(geo.attachmentAngleDeg)) {
      throw new Error('Invalid project file: geometry.attachmentAngleDeg must be a finite number.');
    }
    normalizedAngle = ((geo.attachmentAngleDeg % 360) + 360) % 360;
    if (normalizedAngle >= 360) normalizedAngle = 0;
  }
  geo.attachmentAngleDeg = normalizedAngle;

  if (typeof geo.shape !== 'string' || !VALID_SHAPES.has(geo.shape)) {
    throw new Error(`Invalid project file: geometry.shape "${String(geo.shape)}" is invalid.`);
  }
  if (typeof geo.holeShape !== 'string' || !VALID_HOLE_SHAPES.has(geo.holeShape)) {
    throw new Error(`Invalid project file: geometry.holeShape "${String(geo.holeShape)}" is invalid.`);
  }
  if (typeof geo.attachment !== 'string' || !VALID_ATTACHMENTS.has(geo.attachment)) {
    throw new Error(`Invalid project file: geometry.attachment "${String(geo.attachment)}" is invalid.`);
  }
  if (typeof geo.holeMaskMode !== 'string' || !VALID_MASK_MODES.has(geo.holeMaskMode)) {
    throw new Error(`Invalid project file: geometry.holeMaskMode "${String(geo.holeMaskMode)}" is invalid.`);
  }
  if (typeof geo.printerPreset !== 'string' || !VALID_PRINTER_PRESETS.has(geo.printerPreset)) {
    throw new Error(
      `Invalid project file: geometry.printerPreset "${String(geo.printerPreset)}" is invalid.`,
    );
  }
  if (typeof geo.filamentColor !== 'string') {
    throw new Error('Invalid project file: geometry.filamentColor must be a string.');
  }

  return raw as ProjectSnapshot;
}
