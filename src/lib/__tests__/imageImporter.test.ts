import { describe, expect, it } from 'vitest';
import { findClosestDmcColor } from '../../data/dmcColors';
import { smoothFreehandLoop } from '../contourGenerator';
import { quantizeImageToPattern } from '../imageImporter';
import {
  floodFill,
  floodFillSilhouette,
  mergePaletteColor,
  parseProject,
  resizePattern,
  serializeProject,
} from '../patternUtils';
import { SAMPLE_TEMPLATES } from '../../data/sampleTemplates';
import type { ContourPoint, PaletteEntry, PatternGrid, ProjectSnapshot } from '../../types/project';

function makeQuadrantImageData10x10(): ImageData {
  const width = 10;
  const height = 10;
  const data = new Uint8ClampedArray(width * height * 4);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      // Make outer corner pixels transparent
      if ((x === 0 && y === 0) || (x === 9 && y === 9)) {
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 0;
        continue;
      }

      if (y < 5 && x < 5) {
        // Quadrant 1: Black
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
      } else if (y < 5 && x >= 5) {
        // Quadrant 2: Bright Red
        data[idx] = 227;
        data[idx + 1] = 29;
        data[idx + 2] = 66;
      } else if (y >= 5 && x < 5) {
        // Quadrant 3: Royal Blue
        data[idx] = 0;
        data[idx + 1] = 75;
        data[idx + 2] = 155;
      } else {
        // Quadrant 4: Bright Yellow
        data[idx] = 255;
        data[idx + 1] = 220;
        data[idx + 2] = 0;
      }
      data[idx + 3] = 255;
    }
  }

  return { width, height, data } as ImageData;
}

describe('dmcColors & imageImporter', () => {
  it('maps pure black, pure white, and bright red to expected DMC codes', () => {
    const black = findClosestDmcColor(0, 0, 0);
    expect(black.code).toBe('310');

    const white = findClosestDmcColor(255, 255, 255);
    expect(['B5200', 'Blanc']).toContain(white.code);

    const red = findClosestDmcColor(227, 29, 66);
    expect(red.code).toBe('666');
  });

  it('quantizes 10x10 4-quadrant RGBA image with transparency cleanly', () => {
    const imgData = makeQuadrantImageData10x10();
    const { pattern, palette } = quantizeImageToPattern(imgData, {
      maxColors: 4,
      brightness: 0,
      contrast: 0,
      dithering: false,
      removeConfetti: false,
      alphaThreshold: 128,
    });

    expect(pattern.width).toBe(10);
    expect(pattern.height).toBe(10);
    expect(palette.length).toBeLessThanOrEqual(4);
    expect(palette.length).toBeGreaterThan(0);

    // Transparent corner pixels become -1
    expect(pattern.cells[0]).toBe(-1);
    expect(pattern.cells[99]).toBe(-1);

    // Symbol indices are sequential 0..n-1
    expect(palette.map((entry) => entry.symbolIndex)).toEqual(
      palette.map((_, i) => i),
    );

    // All cell indices are valid and sequential 0..n-1 palette indices are used
    const usedIndices = new Set<number>();
    for (const cell of pattern.cells) {
      expect(cell).toBeGreaterThanOrEqual(-1);
      expect(cell).toBeLessThan(palette.length);
      if (cell >= 0) usedIndices.add(cell);
    }

    const sortedUsed = [...usedIndices].sort((a, b) => a - b);
    expect(sortedUsed).toEqual(palette.map((_, i) => i));
  });

  it('removes an isolated 1-pixel outlier when removeConfetti is true', () => {
    const width = 10;
    const height = 10;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = 255;
      data[i * 4 + 1] = 255;
      data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    // Isolated black pixel in the center (5, 5)
    const outlierOffset = (5 * width + 5) * 4;
    data[outlierOffset] = 0;
    data[outlierOffset + 1] = 0;
    data[outlierOffset + 2] = 0;
    data[outlierOffset + 3] = 255;

    const { pattern } = quantizeImageToPattern(
      { width, height, data } as ImageData,
      {
        maxColors: 4,
        brightness: 0,
        contrast: 0,
        dithering: false,
        removeConfetti: true,
        alphaThreshold: 128,
      },
    );

    // Center pixel should now match the surrounding background color
    expect(pattern.cells[5 * width + 5]).toBe(pattern.cells[0]);
  });

  it('handles dithering: true and keeps all cell indices valid', () => {
    const imgData = makeQuadrantImageData10x10();
    const { pattern, palette } = quantizeImageToPattern(imgData, {
      maxColors: 4,
      brightness: 0,
      contrast: 0,
      dithering: true,
      removeConfetti: false,
      alphaThreshold: 128,
    });

    expect(palette.length).toBeLessThanOrEqual(4);
    for (const cell of pattern.cells) {
      expect(cell).toBeGreaterThanOrEqual(-1);
      expect(cell).toBeLessThan(palette.length);
    }
  });

  it('removeBackground: true removes outer white background while preserving enclosed white interior highlight', () => {
    const width = 12;
    const height = 12;
    const data = new Uint8ClampedArray(width * height * 4);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const onRingBorder =
          x >= 3 &&
          x <= 8 &&
          y >= 3 &&
          y <= 8 &&
          (x === 3 || x === 8 || y === 3 || y === 8);

        if (onRingBorder) {
          // Dark closed square border
          data[idx] = 0;
          data[idx + 1] = 0;
          data[idx + 2] = 0;
        } else {
          // Solid white outer background and enclosed white interior highlight
          data[idx] = 255;
          data[idx + 1] = 255;
          data[idx + 2] = 255;
        }
        data[idx + 3] = 255;
      }
    }

    const { pattern, palette } = quantizeImageToPattern(
      { width, height, data } as ImageData,
      {
        maxColors: 4,
        brightness: 0,
        contrast: 0,
        dithering: false,
        removeConfetti: false,
        alphaThreshold: 128,
        removeBackground: true,
      },
    );

    expect(palette.length).toBeGreaterThanOrEqual(2);

    const borderIndex = pattern.cells[3 * width + 3];
    expect(borderIndex).toBeGreaterThanOrEqual(0);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const cell = pattern.cells[y * width + x];
        const inSquare = x >= 3 && x <= 8 && y >= 3 && y <= 8;
        const onRingBorder =
          inSquare && (x === 3 || x === 8 || y === 3 || y === 8);
        const insideRing = x >= 4 && x <= 7 && y >= 4 && y <= 7;

        if (!inSquare) {
          // Outer white background cleanly removed
          expect(cell).toBe(-1);
        } else if (onRingBorder) {
          // Dark closed ring preserved
          expect(cell).toBe(borderIndex);
        } else if (insideRing) {
          // Enclosed white interior highlight preserved and distinct from dark border
          expect(cell).toBeGreaterThanOrEqual(0);
          expect(cell).not.toBe(borderIndex);
        }
      }
    }
  });
});

describe('patternUtils — floodFill, mergePaletteColor, project serialization', () => {
  it('floodFill replaces contiguous matching region only', () => {
    const pattern: PatternGrid = {
      width: 4,
      height: 4,
      cells: [
        0, 0, 1, 1,
        0, 0, 1, 1,
        1, 1, 0, 0,
        1, 1, 0, 0,
      ],
    };

    const filled = floodFill(pattern, 0, 0, 1);
    // Top-left 2x2 becomes 1
    expect(filled.cells[0]).toBe(1);
    expect(filled.cells[1]).toBe(1);
    expect(filled.cells[4]).toBe(1);
    expect(filled.cells[5]).toBe(1);
    // Bottom-right disconnected 2x2 of 0 remains 0
    expect(filled.cells[10]).toBe(0);
    expect(filled.cells[15]).toBe(0);
  });

  it('mergePaletteColor remaps cells and compacts palette indices', () => {
    const pattern: PatternGrid = {
      width: 3,
      height: 1,
      cells: [0, 1, 2],
    };
    const palette: PaletteEntry[] = [
      { id: 'dmc-310', dmc: findClosestDmcColor(0, 0, 0), symbolIndex: 0 },
      { id: 'dmc-666', dmc: findClosestDmcColor(227, 29, 66), symbolIndex: 1 },
      { id: 'dmc-B5200', dmc: findClosestDmcColor(255, 255, 255), symbolIndex: 2 },
    ];

    const merged = mergePaletteColor(pattern, palette, 1, 0);
    expect(merged.palette.length).toBe(2);
    expect(merged.palette.map((e) => e.symbolIndex)).toEqual([0, 1]);
    expect(merged.pattern.cells).toEqual([0, 0, 1]);
  });

  it('serializeProject and parseProject round-trip cleanly', () => {
    const template = SAMPLE_TEMPLATES[0];
    const project: ProjectSnapshot = {
      version: 1,
      title: 'Roundtrip Test',
      pattern: template.pattern,
      palette: template.palette,
      geometry: template.geometry,
    };

    const json = serializeProject(project);
    const parsed = parseProject(json);

    expect(parsed.version).toBe(1);
    expect(parsed.title).toBe(project.title);
    expect(parsed.pattern).toEqual(project.pattern);
    expect(parsed.palette).toEqual(project.palette);
    expect(parsed.geometry).toEqual(project.geometry);
  });

  it('floodFillSilhouette fills contiguous outside region with 1 and cuts inside region with -1 (clearing cells)', () => {
    // 7x7 pattern with an enclosed stitch ring at x,y in 1..5 border
    const width = 7;
    const height = 7;
    const ringCells = new Array<number>(width * height).fill(-1);
    for (let y = 1; y <= 5; y++) {
      for (let x = 1; x <= 5; x++) {
        if (x === 1 || x === 5 || y === 1 || y === 5) {
          ringCells[y * width + x] = 0;
        }
      }
    }
    const ringPattern: PatternGrid = { width, height, cells: ringCells };

    // Clicking outside at (0, 0) fills only the contiguous outside region with 1
    const outsideFilled = floodFillSilhouette(ringPattern, 0, 0, 0, 1);
    expect(outsideFilled.silhouetteMask).toBeDefined();
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        const isOutside = x === 0 || x === 6 || y === 0 || y === 6;
        expect(outsideFilled.silhouetteMask![idx]).toBe(isOutside ? 1 : 0);
      }
    }

    // Clicking inside the enclosed cavity at (3, 3) cuts only the contiguous inside region with -1
    const insideCut = floodFillSilhouette(ringPattern, 3, 3, 0, -1);
    expect(insideCut.silhouetteMask).toBeDefined();
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        const isInside = x >= 2 && x <= 4 && y >= 2 && y <= 4;
        const isRing = x >= 1 && x <= 5 && y >= 1 && y <= 5 && !isInside;
        expect(insideCut.silhouetteMask![idx]).toBe(isInside ? -1 : 0);
        expect(insideCut.cells[idx]).toBe(isRing ? 0 : -1);
      }
    }

    // Clicking inside a stitched interior island surrounded by an empty moat cuts with -1 and clears cells
    const islandCells = new Array<number>(width * height).fill(-1);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (x === 0 || x === 6 || y === 0 || y === 6) {
          islandCells[y * width + x] = 0;
        } else if (x >= 2 && x <= 4 && y >= 2 && y <= 4) {
          islandCells[y * width + x] = 1;
        }
      }
    }
    const islandPattern: PatternGrid = { width, height, cells: islandCells };
    const islandCut = floodFillSilhouette(islandPattern, 3, 3, 0, -1);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        const isOuterBorder = x === 0 || x === 6 || y === 0 || y === 6;
        const isInnerIsland = x >= 2 && x <= 4 && y >= 2 && y <= 4;
        expect(islandCut.silhouetteMask![idx]).toBe(isInnerIsland ? -1 : 0);
        expect(islandCut.cells[idx]).toBe(isOuterBorder ? 0 : -1);
      }
    }
  });

  it('resizePattern preserves silhouetteMask centered with 0 padding in lockstep with cells', () => {
    const pattern: PatternGrid = {
      width: 3,
      height: 3,
      cells: [
        0, -1, 1,
        -1, 0, -1,
        1, -1, 0,
      ],
      silhouetteMask: [
        1, 0, -1,
        0, 1, 0,
        -1, 0, 1,
      ],
    };

    const expanded = resizePattern(pattern, 5, 5);
    expect(expanded.width).toBe(5);
    expect(expanded.height).toBe(5);
    expect(expanded.cells).toEqual([
      -1, -1, -1, -1, -1,
      -1,  0, -1,  1, -1,
      -1, -1,  0, -1, -1,
      -1,  1, -1,  0, -1,
      -1, -1, -1, -1, -1,
    ]);
    expect(expanded.silhouetteMask).toEqual([
      0,  0,  0,  0, 0,
      0,  1,  0, -1, 0,
      0,  0,  1,  0, 0,
      0, -1,  0,  1, 0,
      0,  0,  0,  0, 0,
    ]);

    const cropped = resizePattern(expanded, 3, 3);
    expect(cropped.cells).toEqual(pattern.cells);
    expect(cropped.silhouetteMask).toEqual(pattern.silhouetteMask);

    const noMask = resizePattern({ width: 2, height: 2, cells: [0, -1, -1, 0] }, 4, 4);
    expect(noMask.silhouetteMask).toBeUndefined();
  });

  it('serializeProject and parseProject round-trip pattern.silhouetteMask cleanly', () => {
    const template = SAMPLE_TEMPLATES[0];
    const silhouetteMask = template.pattern.cells.map((_, i) =>
      i % 7 === 0 ? 1 : i % 11 === 0 ? -1 : 0,
    );
    const project: ProjectSnapshot = {
      version: 1,
      title: 'Silhouette Mask Roundtrip',
      pattern: {
        ...template.pattern,
        silhouetteMask,
      },
      palette: template.palette,
      geometry: template.geometry,
    };

    const json = serializeProject(project);
    const parsed = parseProject(json);

    expect(parsed.pattern.silhouetteMask).toEqual(silhouetteMask);
    expect(parsed.pattern).toEqual(project.pattern);
  });

  it('smoothFreehandLoop removes jittery micro-segments and produces a smooth closed loop with >= 3 finite points', () => {
    const rawPoints: ContourPoint[] = [];
    const baseSteps = 60;
    for (let i = 0; i < baseSteps; i++) {
      const theta = (i / baseSteps) * 2 * Math.PI;
      const baseX = 10 + 6 * Math.cos(theta);
      const baseY = 10 + 5 * Math.sin(theta);
      rawPoints.push({ x: baseX, y: baseY });
      // Insert 4 jittery micro-segments (~0.002-0.01 grid units) after each sample
      for (let j = 1; j <= 4; j++) {
        rawPoints.push({
          x: baseX + (j % 2 === 0 ? 0.003 : -0.002) * j,
          y: baseY + (j % 2 === 0 ? -0.002 : 0.003) * j,
        });
      }
    }

    const smoothed = smoothFreehandLoop(rawPoints);

    expect(smoothed.length).toBeGreaterThanOrEqual(3);
    expect(smoothed.length).toBeLessThan(rawPoints.length);

    let minSegLen = Infinity;
    for (let i = 0; i < smoothed.length; i++) {
      const curr = smoothed[i];
      const next = smoothed[(i + 1) % smoothed.length];
      expect(Number.isFinite(curr.x)).toBe(true);
      expect(Number.isFinite(curr.y)).toBe(true);
      expect(curr.x).toBeGreaterThan(2);
      expect(curr.x).toBeLessThan(18);
      expect(curr.y).toBeGreaterThan(3);
      expect(curr.y).toBeLessThan(17);

      const segLen = Math.hypot(next.x - curr.x, next.y - curr.y);
      if (segLen < minSegLen) minSegLen = segLen;
    }
    expect(minSegLen).toBeGreaterThan(0.01);
  });

  it('resizePattern shifts customContour points by (+offsetX, +offsetY) to stay aligned with centered stitches', () => {
    const customContour: ContourPoint[] = [
      { x: 0.5, y: 0.5 },
      { x: 3.5, y: 0.5 },
      { x: 3.5, y: 3.5 },
      { x: 0.5, y: 3.5 },
    ];
    const pattern: PatternGrid = {
      width: 4,
      height: 4,
      cells: new Array<number>(16).fill(0),
      customContour,
    };

    // offsetX = Math.floor((8 - 4) / 2) = 2, offsetY = Math.floor((6 - 4) / 2) = 1
    const expanded = resizePattern(pattern, 8, 6);
    expect(expanded.customContour).toBeDefined();
    expect(expanded.customContour).toHaveLength(customContour.length);
    expanded.customContour!.forEach((pt, idx) => {
      expect(pt.x).toBeCloseTo(customContour[idx].x + 2, 6);
      expect(pt.y).toBeCloseTo(customContour[idx].y + 1, 6);
    });

    // Shrinking back to 4x4 shifts by (-2, -1)
    const cropped = resizePattern(expanded, 4, 4);
    expect(cropped.customContour).toBeDefined();
    cropped.customContour!.forEach((pt, idx) => {
      expect(pt.x).toBeCloseTo(customContour[idx].x, 6);
      expect(pt.y).toBeCloseTo(customContour[idx].y, 6);
    });

    const withoutContour = resizePattern({ width: 2, height: 2, cells: [0, -1, -1, 0] }, 4, 4);
    expect(withoutContour.customContour).toBeUndefined();
  });

  it('serializeProject and parseProject round-trip pattern.customContour cleanly', () => {
    const template = SAMPLE_TEMPLATES[0];
    const customContour: ContourPoint[] = [
      { x: 1.25, y: 2.5 },
      { x: 19.75, y: 2.5 },
      { x: 22.0, y: 11.0 },
      { x: 19.75, y: 19.5 },
      { x: 1.25, y: 19.5 },
    ];
    const project: ProjectSnapshot = {
      version: 1,
      title: 'Custom Contour Roundtrip',
      pattern: {
        ...template.pattern,
        customContour,
      },
      palette: template.palette,
      geometry: template.geometry,
    };

    const json = serializeProject(project);
    const parsed = parseProject(json);

    expect(parsed.pattern.customContour).toEqual(customContour);
    expect(parsed.pattern).toEqual(project.pattern);
  });
});
