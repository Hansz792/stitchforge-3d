import { describe, expect, it } from 'vitest';
import { computeHoleCenterWorld, generateTemplateMesh } from '../meshGenerator';
import { joinSplinePaths, mirrorSplinePath } from '../splineUtils';
import { DEFAULT_GEOMETRY, SAMPLE_TEMPLATES } from '../../data/sampleTemplates';
import type { ContourPoint, PatternGrid, SplinePath } from '../../types/project';

/**
 * Strict Watertight 2-Manifold Validator.
 * Verifies:
 * 1. Triangle count > 0 and no degenerate triangles (quantized at 1e-4 mm).
 * 2. Every directed half-edge appears strictly once (no duplicate faces / non-manifold edges).
 * 3. Every directed half-edge a -> b has its exact opposite b -> a with count === 1 (zero holes/cracks/T-junctions).
 * 4. Positive signed volume (outward-facing normals).
 */
export function assertWatertightManifold(positions: Float32Array, label: string): void {
  expect(positions.length, `${label}: positions length must be non-empty`).toBeGreaterThan(0);
  expect(positions.length % 9, `${label}: positions length must be divisible by 9`).toBe(0);

  const triCount = positions.length / 9;
  expect(triCount, `${label}: triangle count must be > 0`).toBeGreaterThan(0);

  const quantize = (v: number): number => Math.round(v * 10000) || 0;
  const vertexKey = (x: number, y: number, z: number): string =>
    `${quantize(x)},${quantize(y)},${quantize(z)}`;

  const halfEdges = new Map<string, number>();
  let signedVolume = 0;

  const addHalfEdge = (a: string, b: string): void => {
    const key = `${a}|${b}`;
    halfEdges.set(key, (halfEdges.get(key) ?? 0) + 1);
  };

  for (let t = 0; t < triCount; t++) {
    const o = t * 9;
    const x0 = positions[o];
    const y0 = positions[o + 1];
    const z0 = positions[o + 2];
    const x1 = positions[o + 3];
    const y1 = positions[o + 4];
    const z1 = positions[o + 5];
    const x2 = positions[o + 6];
    const y2 = positions[o + 7];
    const z2 = positions[o + 8];

    const k0 = vertexKey(x0, y0, z0);
    const k1 = vertexKey(x1, y1, z1);
    const k2 = vertexKey(x2, y2, z2);

    if (k0 === k1 || k1 === k2 || k0 === k2) {
      expect(k0 !== k1 && k1 !== k2 && k0 !== k2, `${label}: degenerate triangle ${t}`).toBe(true);
    }

    addHalfEdge(k0, k1);
    addHalfEdge(k1, k2);
    addHalfEdge(k2, k0);

    // Signed tetrahedron volume contribution: dot(v0, cross(v1, v2)) / 6
    const cx = y1 * z2 - z1 * y2;
    const cy = z1 * x2 - x1 * z2;
    const cz = x1 * y2 - y1 * x2;
    signedVolume += (x0 * cx + y0 * cy + z0 * cz) / 6;
  }

  for (const [edgeKey, count] of halfEdges.entries()) {
    if (count !== 1) {
      expect(count, `${label}: non-manifold or duplicate directed half-edge ${edgeKey}`).toBe(1);
    }

    const sep = edgeKey.indexOf('|');
    const a = edgeKey.slice(0, sep);
    const b = edgeKey.slice(sep + 1);
    const twinKey = `${b}|${a}`;
    const twinCount = halfEdges.get(twinKey);

    if (twinCount !== 1) {
      expect(
        twinCount,
        `${label}: boundary/crack/T-junction missing opposite half-edge for ${edgeKey}`,
      ).toBe(1);
    }
  }

  expect(signedVolume, `${label}: signed volume must be > 0 (outward normals)`).toBeGreaterThan(0);
}

function makePattern(width = 8, height = 8): PatternGrid {
  const cells = new Array<number>(width * height).fill(-1);
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      cells[y * width + x] = 0;
    }
  }
  return { width, height, cells };
}

describe('meshGenerator — Watertight 2-Manifold & Parametric Geometry', () => {
  it('1. rectangle + none + circle holes + frameHeightMm = 1.0', () => {
    const pattern = makePattern();
    const mesh = generateTemplateMesh(pattern, {
      ...DEFAULT_GEOMETRY,
      shape: 'rectangle',
      attachment: 'none',
      holeShape: 'circle',
      frameHeightMm: 1.0,
      holeMaskMode: 'full',
    });
    assertWatertightManifold(mesh.positions, 'rectangle+none+circle+frame1.0');
    expect(mesh.holeCount).toBe((pattern.width + 1) * (pattern.height + 1));
  });

  it('2. rectangle + none + circle holes + frameHeightMm = 0 (flush plate)', () => {
    const pattern = makePattern();
    const mesh = generateTemplateMesh(pattern, {
      ...DEFAULT_GEOMETRY,
      shape: 'rectangle',
      attachment: 'none',
      holeShape: 'circle',
      frameHeightMm: 0,
      holeMaskMode: 'full',
    });
    assertWatertightManifold(mesh.positions, 'rectangle+none+circle+frame0');
  });

  it('3. rounded + keychain + circle holes + frameHeightMm = 1.2', () => {
    const pattern = makePattern();
    const mesh = generateTemplateMesh(pattern, {
      ...DEFAULT_GEOMETRY,
      shape: 'rounded',
      attachment: 'keychain',
      holeShape: 'circle',
      frameHeightMm: 1.2,
      holeMaskMode: 'full',
    });
    assertWatertightManifold(mesh.positions, 'rounded+keychain+circle+frame1.2');
  });

  it('4. rounded + hanger + rounded-square holes + frameHeightMm = 0.8', () => {
    const pattern = makePattern();
    const mesh = generateTemplateMesh(pattern, {
      ...DEFAULT_GEOMETRY,
      shape: 'rounded',
      attachment: 'hanger',
      holeShape: 'rounded-square',
      frameHeightMm: 0.8,
      holeMaskMode: 'full',
    });
    assertWatertightManifold(mesh.positions, 'rounded+hanger+rounded-square+frame0.8');
  });

  it('5. circle + none + circle holes + frameHeightMm = 1.2 (Desert Cactus starter template)', () => {
    const cactus =
      SAMPLE_TEMPLATES.find((t) => t.name.toLowerCase().includes('cactus')) ??
      SAMPLE_TEMPLATES[0];
    const mesh = generateTemplateMesh(cactus.pattern, {
      ...cactus.geometry,
      shape: 'circle',
      attachment: 'none',
      holeShape: 'circle',
      frameHeightMm: 1.2,
    });
    assertWatertightManifold(mesh.positions, 'circle+none+circle+cactus+frame1.2');
  });

  it('6. circle + keychain + rounded-square holes + frameHeightMm = 1.0', () => {
    const pattern = makePattern();
    const mesh = generateTemplateMesh(pattern, {
      ...DEFAULT_GEOMETRY,
      shape: 'circle',
      attachment: 'keychain',
      holeShape: 'rounded-square',
      frameHeightMm: 1.0,
      holeMaskMode: 'full',
    });
    assertWatertightManifold(mesh.positions, 'circle+keychain+rounded-square+frame1.0');
  });

  it('7. circle + hanger + circle holes + frameHeightMm = 1.0', () => {
    const pattern = makePattern();
    const mesh = generateTemplateMesh(pattern, {
      ...DEFAULT_GEOMETRY,
      shape: 'circle',
      attachment: 'hanger',
      holeShape: 'circle',
      frameHeightMm: 1.0,
      holeMaskMode: 'full',
    });
    assertWatertightManifold(mesh.positions, 'circle+hanger+circle+frame1.0');
  });

  it('8. pattern-only hole mask mode (patternMaskMarginCells = 1) on rounded, rectangle, and circle', () => {
    const pattern = makePattern(10, 10);
    for (const shape of ['rounded', 'rectangle', 'circle'] as const) {
      const mesh = generateTemplateMesh(pattern, {
        ...DEFAULT_GEOMETRY,
        shape,
        attachment: 'none',
        holeShape: 'circle',
        frameHeightMm: 1.0,
        holeMaskMode: 'pattern-only',
        patternMaskMarginCells: 1,
      });
      assertWatertightManifold(mesh.positions, `pattern-only+margin1+${shape}`);
    }
  });

  it('9. all 4 SAMPLE_TEMPLATES pass strict manifold & positive volume validation', () => {
    expect(SAMPLE_TEMPLATES.length).toBe(4);
    for (const template of SAMPLE_TEMPLATES) {
      const mesh = generateTemplateMesh(template.pattern, template.geometry);
      assertWatertightManifold(mesh.positions, `sample-template:${template.name}`);
    }
  }, 15000);

  it('10. performance stress test: 50x50 full-hole grid builds watertight manifold mesh in < 1000 ms', () => {
    const pattern = makePattern(50, 50);
    const start = performance.now();
    const mesh = generateTemplateMesh(pattern, {
      ...DEFAULT_GEOMETRY,
      shape: 'rectangle',
      attachment: 'none',
      holeShape: 'circle',
      frameHeightMm: 1.0,
      holeMaskMode: 'full',
    });
    const elapsedMs = performance.now() - start;

    expect(elapsedMs).toBeLessThan(1000);
    assertWatertightManifold(mesh.positions, '50x50-stress-test');
    expect(mesh.holeCount).toBe(51 * 51);
  });

  it('11. minWallMm reports true unclamped wall thickness when hole diameter is dangerously large', () => {
    const pattern = makePattern(6, 6);
    const mesh = generateTemplateMesh(pattern, {
      ...DEFAULT_GEOMETRY,
      pitchMm: 2.5,
      holeDiameterMm: 2.4,
      shape: 'rectangle',
      attachment: 'none',
      holeShape: 'circle',
      frameHeightMm: 0.8,
      holeMaskMode: 'full',
    });

    // True pitch - diameter = 2.5 - 2.4 = 0.1 mm (dangerously thin, well below 0.8 mm)
    expect(mesh.minWallMm).toBeCloseTo(0.1, 4);
    expect(mesh.minWallMm).toBeLessThan(0.8);
  });

  it('12. 1x1 single-stitch corner-hole topology has 4 corner holes and solid plastic at stitch center (0, 0)', () => {
    const pitchMm = 3.0;
    const holeDiameterMm = 1.4;
    const rHole = holeDiameterMm / 2;
    const plateThicknessMm = DEFAULT_GEOMETRY.plateThicknessMm;
    const pattern: PatternGrid = { width: 1, height: 1, cells: [0] };

    const mesh = generateTemplateMesh(pattern, {
      ...DEFAULT_GEOMETRY,
      shape: 'rectangle',
      attachment: 'none',
      holeShape: 'circle',
      holeMaskMode: 'pattern-only',
      patternMaskMarginCells: 0,
      pitchMm,
      holeDiameterMm,
    });

    assertWatertightManifold(mesh.positions, '1x1-single-stitch-corner-holes');
    expect(mesh.holeCount).toBe(4);

    // Verify all 4 corner hole centers are at (±pitch/2, ±pitch/2)
    expect(computeHoleCenterWorld(0, 0, 1, 1, pitchMm)).toEqual({ x: -1.5, y: 1.5 });
    expect(computeHoleCenterWorld(1, 0, 1, 1, pitchMm)).toEqual({ x: 1.5, y: 1.5 });
    expect(computeHoleCenterWorld(0, 1, 1, 1, pitchMm)).toEqual({ x: -1.5, y: -1.5 });
    expect(computeHoleCenterWorld(1, 1, 1, 1, pitchMm)).toEqual({ x: 1.5, y: -1.5 });

    const pos = mesh.positions;
    const triCount = pos.length / 9;
    let topTrianglesCoveringOrigin = 0;
    let holeWallVertexCount = 0;
    const expectedHoleCenterDist = Math.hypot(pitchMm / 2, pitchMm / 2);

    const pointInTri2D = (
      px: number,
      py: number,
      ax: number,
      ay: number,
      bx: number,
      by: number,
      cx: number,
      cy: number,
    ): boolean => {
      const s1 = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
      const s2 = (cx - bx) * (py - by) - (cy - by) * (px - bx);
      const s3 = (ax - cx) * (py - cy) - (ay - cy) * (px - cx);
      return (s1 >= -1e-6 && s2 >= -1e-6 && s3 >= -1e-6) || (s1 <= 1e-6 && s2 <= 1e-6 && s3 <= 1e-6);
    };

    for (let t = 0; t < triCount; t++) {
      const o = t * 9;
      const x0 = pos[o];
      const y0 = pos[o + 1];
      const z0 = pos[o + 2];
      const x1 = pos[o + 3];
      const y1 = pos[o + 4];
      const z1 = pos[o + 5];
      const x2 = pos[o + 6];
      const y2 = pos[o + 7];
      const z2 = pos[o + 8];

      // Top plate surface triangles at z = plateThicknessMm covering stitch center (0, 0)
      if (
        Math.abs(z0 - plateThicknessMm) < 1e-4 &&
        Math.abs(z1 - plateThicknessMm) < 1e-4 &&
        Math.abs(z2 - plateThicknessMm) < 1e-4 &&
        pointInTri2D(0, 0, x0, y0, x1, y1, x2, y2)
      ) {
        topTrianglesCoveringOrigin++;
      }

      // Vertical wall triangles strictly inside the 2*pitch x 2*pitch hole grid belong to hole barrels
      const minZ = Math.min(z0, z1, z2);
      const maxZ = Math.max(z0, z1, z2);
      const insideGrid =
        Math.abs(x0) < pitchMm - 1e-3 &&
        Math.abs(y0) < pitchMm - 1e-3 &&
        Math.abs(x1) < pitchMm - 1e-3 &&
        Math.abs(y1) < pitchMm - 1e-3 &&
        Math.abs(x2) < pitchMm - 1e-3 &&
        Math.abs(y2) < pitchMm - 1e-3;

      if (minZ < 1e-4 && Math.abs(maxZ - plateThicknessMm) < 1e-4 && insideGrid) {
        for (const [vx, vy] of [
          [x0, y0],
          [x1, y1],
          [x2, y2],
        ]) {
          holeWallVertexCount++;
          const distFromOrigin = Math.hypot(vx, vy);
          expect(distFromOrigin).toBeGreaterThanOrEqual(expectedHoleCenterDist - rHole - 1e-3);
          expect(distFromOrigin).toBeLessThanOrEqual(expectedHoleCenterDist + rHole + 1e-3);
        }
      }
    }

    expect(topTrianglesCoveringOrigin).toBeGreaterThan(0);
    expect(holeWallVertexCount).toBeGreaterThan(0);
  });

  it('13. contour + none + frameHeightMm = 0.8 and 0 on Desert Cactus trims empty corners', () => {
    const cactus = SAMPLE_TEMPLATES.find((t) => t.id === 'desert-cactus');
    expect(cactus).toBeDefined();
    if (!cactus) return;

    const fullHoleCount = (cactus.pattern.width + 1) * (cactus.pattern.height + 1);

    for (const frameHeightMm of [0.8, 0]) {
      const mesh = generateTemplateMesh(cactus.pattern, {
        ...cactus.geometry,
        shape: 'contour',
        attachment: 'none',
        frameHeightMm,
      });
      assertWatertightManifold(mesh.positions, `contour+none+cactus+frame${frameHeightMm}`);
      expect(mesh.holeCount).toBeGreaterThan(0);
      expect(mesh.holeCount).toBeLessThan(fullHoleCount);
    }
  });

  it('14. contour + keychain on Heart Keychain produces watertight manifold', () => {
    const heart = SAMPLE_TEMPLATES.find((t) => t.id === 'heart-keychain');
    expect(heart).toBeDefined();
    if (!heart) return;

    const mesh = generateTemplateMesh(heart.pattern, {
      ...heart.geometry,
      shape: 'contour',
      attachment: 'keychain',
    });
    assertWatertightManifold(mesh.positions, 'contour+keychain+heart');
    expect(mesh.holeCount).toBeGreaterThan(0);
  });

  it('15. contour + hanger on Cozy Pixel Cat produces watertight manifold', () => {
    const cat = SAMPLE_TEMPLATES.find((t) => t.id === 'cozy-cat');
    expect(cat).toBeDefined();
    if (!cat) return;

    const mesh = generateTemplateMesh(cat.pattern, {
      ...cat.geometry,
      shape: 'contour',
      attachment: 'hanger',
    });
    assertWatertightManifold(mesh.positions, 'contour+hanger+cat');
    expect(mesh.holeCount).toBeGreaterThan(0);
  });

  it('16. contour on 9x9 Donut / O-ring with 3x3 empty center cavity fills interior cleanly', () => {
    const width = 9;
    const height = 9;
    const cells = new Array<number>(width * height).fill(0);
    for (let y = 3; y <= 5; y++) {
      for (let x = 3; x <= 5; x++) {
        cells[y * width + x] = -1;
      }
    }
    const pattern: PatternGrid = { width, height, cells };
    const plateThicknessMm = DEFAULT_GEOMETRY.plateThicknessMm;

    const mesh = generateTemplateMesh(pattern, {
      ...DEFAULT_GEOMETRY,
      shape: 'contour',
      attachment: 'none',
      holeShape: 'circle',
      frameHeightMm: 0.8,
    });

    assertWatertightManifold(mesh.positions, 'contour+donut-9x9');

    // Confirm the interior 3x3 cavity is filled as a single simple boundary (solid plate at center (0, 0))
    const pos = mesh.positions;
    const triCount = pos.length / 9;
    let topCoversCenter = false;
    let bottomCoversCenter = false;

    const pointInTri2D = (
      px: number,
      py: number,
      ax: number,
      ay: number,
      bx: number,
      by: number,
      cx: number,
      cy: number,
    ): boolean => {
      const s1 = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
      const s2 = (cx - bx) * (py - by) - (cy - by) * (px - bx);
      const s3 = (ax - cx) * (py - cy) - (ay - cy) * (px - cx);
      return (s1 >= -1e-6 && s2 >= -1e-6 && s3 >= -1e-6) || (s1 <= 1e-6 && s2 <= 1e-6 && s3 <= 1e-6);
    };

    for (let t = 0; t < triCount; t++) {
      const o = t * 9;
      const x0 = pos[o];
      const y0 = pos[o + 1];
      const z0 = pos[o + 2];
      const x1 = pos[o + 3];
      const y1 = pos[o + 4];
      const z1 = pos[o + 5];
      const x2 = pos[o + 6];
      const y2 = pos[o + 7];
      const z2 = pos[o + 8];

      if (
        Math.abs(z0 - plateThicknessMm) < 1e-4 &&
        Math.abs(z1 - plateThicknessMm) < 1e-4 &&
        Math.abs(z2 - plateThicknessMm) < 1e-4 &&
        pointInTri2D(0, 0, x0, y0, x1, y1, x2, y2)
      ) {
        topCoversCenter = true;
      }
      if (
        Math.abs(z0) < 1e-4 &&
        Math.abs(z1) < 1e-4 &&
        Math.abs(z2) < 1e-4 &&
        pointInTri2D(0, 0, x0, y0, x1, y1, x2, y2)
      ) {
        bottomCoversCenter = true;
      }
    }

    expect(topCoversCenter).toBe(true);
    expect(bottomCoversCenter).toBe(true);
  });

  it('17. contour on disconnected 2-island 15x7 pattern bridges islands into a watertight manifold', () => {
    const width = 15;
    const height = 7;
    const cells = new Array<number>(width * height).fill(-1);
    for (let y = 2; y <= 4; y++) {
      for (let x = 0; x <= 2; x++) {
        cells[y * width + x] = 0;
      }
      for (let x = 12; x <= 14; x++) {
        cells[y * width + x] = 0;
      }
    }
    const pattern: PatternGrid = { width, height, cells };

    const mesh = generateTemplateMesh(pattern, {
      ...DEFAULT_GEOMETRY,
      shape: 'contour',
      attachment: 'none',
      holeShape: 'circle',
      frameHeightMm: 0.8,
    });

    assertWatertightManifold(mesh.positions, 'contour+disconnected-2-islands');
    expect(mesh.holeCount).toBeGreaterThan(0);
    expect(mesh.boundsMm.width).toBeGreaterThan(12 * DEFAULT_GEOMETRY.pitchMm);
  });

  it('18. contour on 1x1 single stitch (patternMaskMarginCells = 0) has 4 corner holes and watertight manifold', () => {
    const pattern: PatternGrid = { width: 1, height: 1, cells: [0] };

    const mesh = generateTemplateMesh(pattern, {
      ...DEFAULT_GEOMETRY,
      shape: 'contour',
      attachment: 'none',
      holeShape: 'circle',
      holeMaskMode: 'pattern-only',
      patternMaskMarginCells: 0,
    });

    assertWatertightManifold(mesh.positions, 'contour+1x1-single-stitch');
    expect(mesh.holeCount).toBe(4);
  });

  it('19. contour performance stress test: 50x50 concave L-shape builds watertight manifold in < 1500 ms', () => {
    const width = 50;
    const height = 50;
    const cells = new Array<number>(width * height).fill(-1);
    for (let y = 2; y <= 47; y++) {
      for (let x = 2; x <= 47; x++) {
        if (x <= 18 || y >= 31) {
          cells[y * width + x] = 0;
        }
      }
    }
    const pattern: PatternGrid = { width, height, cells };

    const start = performance.now();
    const mesh = generateTemplateMesh(pattern, {
      ...DEFAULT_GEOMETRY,
      shape: 'contour',
      attachment: 'none',
      holeShape: 'circle',
      frameHeightMm: 0.8,
    });
    const elapsedMs = performance.now() - start;

    expect(elapsedMs).toBeLessThan(1500);
    assertWatertightManifold(mesh.positions, 'contour+50x50-L-shape-stress');
    expect(mesh.holeCount).toBeGreaterThan(0);
  });

  it('20. tight border (borderWidthMm = 0.6) produces watertight manifold on contour+none, contour+keychain, and rounded+none', () => {
    const cactus = SAMPLE_TEMPLATES.find((t) => t.id === 'desert-cactus');
    expect(cactus).toBeDefined();
    if (!cactus) return;

    const contourNone = generateTemplateMesh(cactus.pattern, {
      ...cactus.geometry,
      shape: 'contour',
      attachment: 'none',
      borderWidthMm: 0.6,
    });
    assertWatertightManifold(contourNone.positions, 'tight-border+contour+none+cactus');

    const contourKeychain = generateTemplateMesh(cactus.pattern, {
      ...cactus.geometry,
      shape: 'contour',
      attachment: 'keychain',
      borderWidthMm: 0.6,
      attachmentAngleDeg: 90,
    });
    assertWatertightManifold(contourKeychain.positions, 'tight-border+contour+keychain+cactus+90deg');

    const pattern = makePattern();
    const roundedNone = generateTemplateMesh(pattern, {
      ...DEFAULT_GEOMETRY,
      shape: 'rounded',
      attachment: 'none',
      borderWidthMm: 0.6,
      cornerRadiusMm: 4.0,
    });
    assertWatertightManifold(roundedNone.positions, 'tight-border+rounded+none+cr4.0');
  });

  it('21. 360-degree keychain placement across [0, 45, 90, 135, 180, 270] on contour, circle, rounded, and rectangle', () => {
    const heart = SAMPLE_TEMPLATES.find((t) => t.id === 'heart-keychain');
    expect(heart).toBeDefined();
    if (!heart) return;

    const pattern = makePattern();
    const angles = [0, 45, 90, 135, 180, 270];

    for (const angle of angles) {
      const contourMesh = generateTemplateMesh(heart.pattern, {
        ...heart.geometry,
        shape: 'contour',
        attachment: 'keychain',
        attachmentAngleDeg: angle,
      });
      assertWatertightManifold(contourMesh.positions, `keychain+contour+heart+${angle}deg`);

      for (const shape of ['circle', 'rounded', 'rectangle'] as const) {
        const mesh = generateTemplateMesh(pattern, {
          ...DEFAULT_GEOMETRY,
          shape,
          attachment: 'keychain',
          attachmentAngleDeg: angle,
        });
        assertWatertightManifold(mesh.positions, `keychain+${shape}+${angle}deg`);
      }
    }
  }, 15000);

  it('22. 360-degree hanger placement across [0, 90, 180, 270] on contour, rounded, and rectangle', () => {
    const cactus = SAMPLE_TEMPLATES.find((t) => t.id === 'desert-cactus');
    expect(cactus).toBeDefined();
    if (!cactus) return;

    const pattern = makePattern();
    const angles = [0, 90, 180, 270];

    for (const angle of angles) {
      const contourMesh = generateTemplateMesh(cactus.pattern, {
        ...cactus.geometry,
        shape: 'contour',
        attachment: 'hanger',
        attachmentAngleDeg: angle,
      });
      assertWatertightManifold(contourMesh.positions, `hanger+contour+cactus+${angle}deg`);

      for (const shape of ['rounded', 'rectangle'] as const) {
        const mesh = generateTemplateMesh(pattern, {
          ...DEFAULT_GEOMETRY,
          shape,
          attachment: 'hanger',
          attachmentAngleDeg: angle,
        });
        assertWatertightManifold(mesh.positions, `hanger+${shape}+${angle}deg`);
      }
    }
  }, 15000);

  it('23. directional bounding box check for contour + keychain at 0, 90, 180, 270 deg on desert-cactus', () => {
    const cactus = SAMPLE_TEMPLATES.find((t) => t.id === 'desert-cactus');
    expect(cactus).toBeDefined();
    if (!cactus) return;

    const getXYBounds = (positions: Float32Array) => {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < positions.length; i += 3) {
        const x = positions[i];
        const y = positions[i + 1];
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      return { minX, maxX, minY, maxY };
    };

    const boundsByAngle = new Map<number, ReturnType<typeof getXYBounds>>();
    for (const angle of [0, 90, 180, 270]) {
      const mesh = generateTemplateMesh(cactus.pattern, {
        ...cactus.geometry,
        shape: 'contour',
        attachment: 'keychain',
        attachmentAngleDeg: angle,
      });
      assertWatertightManifold(mesh.positions, `bbox+contour+keychain+cactus+${angle}deg`);
      boundsByAngle.set(angle, getXYBounds(mesh.positions));
    }

    const b0 = boundsByAngle.get(0)!;
    const b90 = boundsByAngle.get(90)!;
    const b180 = boundsByAngle.get(180)!;
    const b270 = boundsByAngle.get(270)!;

    expect(b0.maxX).toBeGreaterThan(b180.maxX + 5);
    expect(b180.minX).toBeLessThan(b0.minX - 5);
    expect(b90.maxY).toBeGreaterThan(b270.maxY + 5);
    expect(b270.minY).toBeLessThan(b90.minY - 5);
  });

  it('24. manual silhouette add (1) extends 3 columns outside 10x10 pattern with expanded X bounds and no extra holes', () => {
    const width = 10;
    const height = 10;
    const cells = new Array<number>(width * height).fill(-1);
    for (let y = 2; y <= 7; y++) {
      for (let x = 1; x <= 5; x++) {
        cells[y * width + x] = 0;
      }
    }

    const settings = {
      ...DEFAULT_GEOMETRY,
      shape: 'contour' as const,
      attachment: 'none' as const,
      holeMaskMode: 'pattern-only' as const,
      patternMaskMarginCells: 0,
    };

    const autoPattern: PatternGrid = { width, height, cells };
    const autoMesh = generateTemplateMesh(autoPattern, settings);
    assertWatertightManifold(autoMesh.positions, 'silhouette-add-auto-10x10');
    expect(autoMesh.holeCount).toBe(42); // (5 + 1) * (6 + 1) corner holes

    const silhouetteMask = new Array<number>(width * height).fill(0);
    for (let y = 2; y <= 7; y++) {
      for (let x = 6; x <= 8; x++) {
        silhouetteMask[y * width + x] = 1;
      }
    }

    const addedPattern: PatternGrid = { width, height, cells, silhouetteMask };
    const addedMesh = generateTemplateMesh(addedPattern, settings);
    assertWatertightManifold(addedMesh.positions, 'silhouette-add-manual-3cols');

    const getXBounds = (positions: Float32Array) => {
      let minX = Infinity;
      let maxX = -Infinity;
      for (let i = 0; i < positions.length; i += 3) {
        const x = positions[i];
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
      return { minX, maxX };
    };

    const autoX = getXBounds(autoMesh.positions);
    const addedX = getXBounds(addedMesh.positions);

    expect(addedMesh.boundsMm.width).toBeGreaterThan(autoMesh.boundsMm.width + 2.5 * settings.pitchMm);
    expect(addedX.maxX).toBeGreaterThan(autoX.maxX + 2.5 * settings.pitchMm);
    expect(addedX.minX).toBeCloseTo(autoX.minX, 3);
    // Unstitched solid manual extension must not punch extra holes
    expect(addedMesh.holeCount).toBe(autoMesh.holeCount);
  });

  it('25. manual silhouette cut (-1) carves a notch into desert-cactus with strictly lower holeCount', () => {
    const cactus = SAMPLE_TEMPLATES.find((t) => t.id === 'desert-cactus');
    expect(cactus).toBeDefined();
    if (!cactus) return;

    const uncutMesh = generateTemplateMesh(cactus.pattern, {
      ...cactus.geometry,
      shape: 'contour',
      attachment: 'none',
    });
    assertWatertightManifold(uncutMesh.positions, 'silhouette-cut-uncut-cactus');

    const { width, height } = cactus.pattern;
    const silhouetteMask = new Array<number>(width * height).fill(0);
    // Carve an exterior notch into the bottom-right of the terracotta pot
    for (let y = 17; y <= 19; y++) {
      for (let x = 12; x <= 15; x++) {
        silhouetteMask[y * width + x] = -1;
      }
    }

    const cutPattern: PatternGrid = {
      ...cactus.pattern,
      silhouetteMask,
    };
    const cutMesh = generateTemplateMesh(cutPattern, {
      ...cactus.geometry,
      shape: 'contour',
      attachment: 'none',
    });

    assertWatertightManifold(cutMesh.positions, 'silhouette-cut-notch-cactus');
    expect(cutMesh.holeCount).toBeGreaterThan(0);
    expect(cutMesh.holeCount).toBeLessThan(uncutMesh.holeCount);
  });

  it('26. completely erased silhouette (all -1) falls back gracefully to a watertight 2-manifold minimal plate', () => {
    const pattern = makePattern(8, 8);
    const erasedPattern: PatternGrid = {
      ...pattern,
      silhouetteMask: new Array<number>(pattern.width * pattern.height).fill(-1),
    };

    const mesh = generateTemplateMesh(erasedPattern, {
      ...DEFAULT_GEOMETRY,
      shape: 'contour',
      attachment: 'none',
    });

    assertWatertightManifold(mesh.positions, 'silhouette-all-erased-fallback');
    expect(mesh.triangleCount).toBeGreaterThan(0);
    expect(mesh.boundsMm.width).toBeGreaterThan(0);
    expect(mesh.boundsMm.height).toBeGreaterThan(0);
  });

  it('27. customContour: organic freehand loop around desert-cactus with external decorative bulge is watertight for none & keychain at 0/90/270 deg', () => {
    const cactus = SAMPLE_TEMPLATES.find((t) => t.id === 'desert-cactus');
    expect(cactus).toBeDefined();
    if (!cactus) return;

    const cx = cactus.pattern.width / 2;
    const cy = cactus.pattern.height / 2;
    const customContour: ContourPoint[] = [];
    const numPts = 48;
    for (let i = 0; i < numPts; i++) {
      const theta = (i / numPts) * 2 * Math.PI;
      // Asymmetric decorative bulge on the right (+X) extending outside [0..21] grid
      const angleDiff = Math.atan2(Math.sin(theta - 0.2), Math.cos(theta - 0.2));
      const bulge = 4.5 * Math.exp(-(angleDiff * angleDiff) / 0.18);
      const r = 10.6 + 0.7 * Math.sin(3 * theta) + 0.4 * Math.cos(5 * theta) + bulge;
      customContour.push({
        x: cx + r * Math.cos(theta),
        y: cy + r * Math.sin(theta),
      });
    }

    const freehandCactus: PatternGrid = {
      ...cactus.pattern,
      customContour,
    };

    const meshNone = generateTemplateMesh(freehandCactus, {
      ...cactus.geometry,
      shape: 'contour',
      attachment: 'none',
    });
    assertWatertightManifold(meshNone.positions, 'customContour+cactus+none');
    expect(meshNone.holeCount).toBeGreaterThan(0);

    for (const angle of [0, 90, 270]) {
      const meshKeychain = generateTemplateMesh(freehandCactus, {
        ...cactus.geometry,
        shape: 'contour',
        attachment: 'keychain',
        attachmentAngleDeg: angle,
      });
      assertWatertightManifold(
        meshKeychain.positions,
        `customContour+cactus+keychain+${angle}deg`,
      );
      expect(meshKeychain.holeCount).toBeGreaterThan(0);
    }
  });

  it('28. customContour: self-intersecting figure-8 freehand stroke produces watertight 2-manifold without throwing', () => {
    const pattern = makePattern(8, 8);
    const customContour: ContourPoint[] = [];
    const numPts = 48;
    for (let i = 0; i < numPts; i++) {
      const t = (i / numPts) * 2 * Math.PI;
      customContour.push({
        x: 4 + 3.6 * Math.cos(t),
        y: 4 + 2.8 * Math.sin(2 * t),
      });
    }

    const figure8Pattern: PatternGrid = {
      ...pattern,
      customContour,
    };

    const mesh = generateTemplateMesh(figure8Pattern, {
      ...DEFAULT_GEOMETRY,
      shape: 'contour',
      attachment: 'none',
    });
    assertWatertightManifold(mesh.positions, 'customContour+figure-8');
    expect(mesh.triangleCount).toBeGreaterThan(0);
  });

  it('29. customContour: freehand shape on completely blank pattern (all -1) produces watertight solid charm with holeCount === 0', () => {
    const width = 10;
    const height = 10;
    const blankPattern: PatternGrid = {
      width,
      height,
      cells: new Array<number>(width * height).fill(-1),
      customContour: Array.from({ length: 32 }, (_, i) => {
        const theta = (i / 32) * 2 * Math.PI;
        const r = 3.4 + 0.5 * Math.cos(5 * theta);
        return {
          x: width / 2 + r * Math.cos(theta),
          y: height / 2 + r * Math.sin(theta),
        };
      }),
    };

    const mesh = generateTemplateMesh(blankPattern, {
      ...DEFAULT_GEOMETRY,
      shape: 'contour',
      attachment: 'none',
    });

    assertWatertightManifold(mesh.positions, 'customContour+blank-solid-charm');
    expect(mesh.holeCount).toBe(0);
    expect(mesh.triangleCount).toBeGreaterThan(0);
  });

  it('30. customContour: freehand cropping half of desert-cactus yields watertight manifold with strictly fewer holes', () => {
    const cactus = SAMPLE_TEMPLATES.find((t) => t.id === 'desert-cactus');
    expect(cactus).toBeDefined();
    if (!cactus) return;

    const fullMesh = generateTemplateMesh(cactus.pattern, {
      ...cactus.geometry,
      shape: 'contour',
      attachment: 'none',
    });
    assertWatertightManifold(fullMesh.positions, 'customContour+crop-full-cactus');

    // Crop to only the left half of desert-cactus (x in ~1.5..10.5, y in ~1.5..19.5)
    const customContour: ContourPoint[] = Array.from({ length: 36 }, (_, i) => {
      const theta = (i / 36) * 2 * Math.PI;
      return {
        x: 6.0 + 4.5 * Math.cos(theta),
        y: 10.5 + 9.0 * Math.sin(theta),
      };
    });

    const croppedMesh = generateTemplateMesh(
      { ...cactus.pattern, customContour },
      {
        ...cactus.geometry,
        shape: 'contour',
        attachment: 'none',
      },
    );

    assertWatertightManifold(croppedMesh.positions, 'customContour+crop-half-cactus');
    expect(croppedMesh.holeCount).toBeGreaterThan(0);
    expect(croppedMesh.holeCount).toBeLessThan(fullMesh.holeCount);
  });

  it('31. customPaths: mirrored & joined half-spline around desert-cactus produces watertight 2-manifold for none & keychain (90 deg)', () => {
    const cactus = SAMPLE_TEMPLATES.find((t) => t.id === 'desert-cactus');
    expect(cactus).toBeDefined();
    if (!cactus) return;

    const cx = cactus.pattern.width / 2;
    const cy = cactus.pattern.height / 2;

    const leftHalf: SplinePath = {
      id: 'cactus-left-half',
      closed: false,
      nodes: [
        { x: cx, y: 0.5, inX: 0, inY: 0, outX: -4.2, outY: 0, smooth: false },
        { x: 3.2, y: 4.5, inX: 2.0, inY: -2.2, outX: -1.8, outY: 2.2, smooth: true },
        { x: 1.5, y: 11.0, inX: 0, inY: -3.0, outX: 0, outY: 3.2, smooth: true },
        { x: 4.0, y: 18.2, inX: -1.8, inY: -2.0, outX: 2.2, outY: 1.6, smooth: true },
        { x: cx, y: 20.5, inX: -3.0, inY: 0, outX: 0, outY: 0, smooth: false },
      ],
    };

    const rightHalf = mirrorSplinePath(leftHalf, 'horizontal', cx, cy);
    const joined = joinSplinePaths([leftHalf, rightHalf]);
    expect(joined.closed).toBe(true);

    const splineCactus: PatternGrid = {
      ...cactus.pattern,
      customPaths: [joined],
    };

    const meshNone = generateTemplateMesh(splineCactus, {
      ...cactus.geometry,
      shape: 'contour',
      attachment: 'none',
    });
    assertWatertightManifold(meshNone.positions, 'customPaths+mirrored-joined+cactus+none');
    expect(meshNone.holeCount).toBeGreaterThan(0);

    const meshKeychain = generateTemplateMesh(splineCactus, {
      ...cactus.geometry,
      shape: 'contour',
      attachment: 'keychain',
      attachmentAngleDeg: 90,
    });
    assertWatertightManifold(meshKeychain.positions, 'customPaths+mirrored-joined+cactus+keychain+90deg');
    expect(meshKeychain.holeCount).toBeGreaterThan(0);
  });

  it('32. customPaths: two separate unjoined closed splines around desert-cactus produce watertight 2-manifold', () => {
    const cactus = SAMPLE_TEMPLATES.find((t) => t.id === 'desert-cactus');
    expect(cactus).toBeDefined();
    if (!cactus) return;

    const makeClosedOval = (cx: number, cy: number, rx: number, ry: number, id: string): SplinePath => {
      const kx = 0.5522847498 * rx;
      const ky = 0.5522847498 * ry;
      return {
        id,
        closed: true,
        nodes: [
          { x: cx + rx, y: cy, inX: 0, inY: -ky, outX: 0, outY: ky, smooth: true },
          { x: cx, y: cy + ry, inX: kx, inY: 0, outX: -kx, outY: 0, smooth: true },
          { x: cx - rx, y: cy, inX: 0, inY: ky, outX: 0, outY: -ky, smooth: true },
          { x: cx, y: cy - ry, inX: -kx, inY: 0, outX: kx, outY: 0, smooth: true },
        ],
      };
    };

    const leftClosed = makeClosedOval(5.0, 10.5, 4.0, 7.5, 'cactus-left-oval');
    const rightClosed = makeClosedOval(16.0, 10.5, 4.0, 7.5, 'cactus-right-oval');

    const multiPathCactus: PatternGrid = {
      ...cactus.pattern,
      customPaths: [leftClosed, rightClosed],
    };

    const mesh = generateTemplateMesh(multiPathCactus, {
      ...cactus.geometry,
      shape: 'contour',
      attachment: 'none',
    });
    assertWatertightManifold(mesh.positions, 'customPaths+2-unjoined-closed+cactus');
    expect(mesh.holeCount).toBeGreaterThan(0);
  });
});
