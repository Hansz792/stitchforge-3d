import { describe, expect, it } from 'vitest';
import { generateTemplateMesh } from '../meshGenerator';
import { meshToBinaryStl } from '../stlExporter';
import { DEFAULT_GEOMETRY } from '../../data/sampleTemplates';
import type { PatternGrid } from '../../types/project';

describe('stlExporter — Binary STL Serialization', () => {
  it('writes a valid binary STL buffer with exact byte length, header, triangle count, and finite floats', () => {
    const pattern: PatternGrid = {
      width: 4,
      height: 4,
      cells: new Array<number>(16).fill(0),
    };
    const mesh = generateTemplateMesh(pattern, {
      ...DEFAULT_GEOMETRY,
      shape: 'rectangle',
      attachment: 'none',
      holeMaskMode: 'full',
    });

    const buffer = meshToBinaryStl(mesh.positions, mesh.normals, 'Test Header');
    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);

    expect(bytes.byteLength).toBe(84 + 50 * mesh.triangleCount);

    const headerText = new TextDecoder('ascii').decode(bytes.slice(0, 80));
    expect(headerText.startsWith('Test Header')).toBe(true);

    const triCountFromStl = view.getUint32(80, true);
    expect(triCountFromStl).toBe(mesh.triangleCount);

    let nonFiniteCount = 0;
    for (let t = 0; t < triCountFromStl; t++) {
      const base = 84 + t * 50;
      // 12 float32 values per triangle: normal (3) + v0 (3) + v1 (3) + v2 (3)
      for (let f = 0; f < 12; f++) {
        const val = view.getFloat32(base + f * 4, true);
        if (!Number.isFinite(val)) {
          nonFiniteCount++;
        }
      }
    }
    expect(nonFiniteCount).toBe(0);
  });
});
