import type { MeshGenerationResult } from '../types/project';

export function meshToBinaryStl(
  positions: Float32Array,
  normals: Float32Array,
  headerText = 'StitchForge 3D - Watertight Binary STL',
): ArrayBuffer {
  const triangleCount = Math.floor(positions.length / 9);
  const buffer = new ArrayBuffer(84 + triangleCount * 50);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // 80-byte ASCII header padded with spaces
  bytes.fill(0x20, 0, 80);
  const maxHeaderLen = Math.min(80, headerText.length);
  for (let i = 0; i < maxHeaderLen; i++) {
    bytes[i] = headerText.charCodeAt(i) & 0x7f;
  }

  view.setUint32(80, triangleCount, true);

  for (let t = 0; t < triangleCount; t++) {
    const outOff = 84 + t * 50;
    const pOff = t * 9;

    // Flat normal (first vertex normal of triangle)
    view.setFloat32(outOff, normals[pOff] ?? 0, true);
    view.setFloat32(outOff + 4, normals[pOff + 1] ?? 0, true);
    view.setFloat32(outOff + 8, normals[pOff + 2] ?? 1, true);

    // 3 vertices (9 float32 values)
    for (let i = 0; i < 9; i++) {
      view.setFloat32(outOff + 12 + i * 4, positions[pOff + i], true);
    }

    // Attribute byte count
    view.setUint16(outOff + 48, 0, true);
  }

  return buffer;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportMeshAsStl(
  mesh: MeshGenerationResult,
  filename: string,
  headerText?: string,
): void {
  const buffer = meshToBinaryStl(mesh.positions, mesh.normals, headerText);
  const safeName = filename.toLowerCase().endsWith('.stl')
    ? filename
    : `${filename}.stl`;
  const blob = new Blob([buffer], { type: 'model/stl' });
  downloadBlob(blob, safeName);
}
