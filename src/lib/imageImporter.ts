import type { PaletteEntry, PatternGrid } from '../types/project';
import { deltaE76, findClosestDmcColor, rgbToLab } from '../data/dmcColors';

export interface QuantizeOptions {
  maxColors: number;
  brightness: number;
  contrast: number;
  dithering: boolean;
  removeConfetti: boolean;
  alphaThreshold: number;
  removeBackground?: boolean;
}

function clampByte(v: number): number {
  if (v <= 0) return 0;
  if (v >= 255) return 255;
  return Math.round(v);
}

function patchSvgDimensions(svgText: string): string {
  const svgTagMatch = svgText.match(/<svg\b([^>]*)>/i);
  if (!svgTagMatch) return svgText;

  const fullTag = svgTagMatch[0];
  let attrs = svgTagMatch[1];

  let vbWidth = 512;
  let vbHeight = 512;
  const vbMatch = attrs.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
  if (vbMatch) {
    const parts = vbMatch[1]
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (parts.length === 4 && Number.isFinite(parts[2]) && parts[2] > 0 && Number.isFinite(parts[3]) && parts[3] > 0) {
      vbWidth = parts[2];
      vbHeight = parts[3];
    }
  }

  const widthAttrRe = /(^|\s)width\s*=\s*["']([^"']*)["']/i;
  const heightAttrRe = /(^|\s)height\s*=\s*["']([^"']*)["']/i;

  const wMatch = attrs.match(widthAttrRe);
  const hMatch = attrs.match(heightAttrRe);

  const isNumericDim = (val: string | undefined): boolean =>
    val !== undefined && /^\d+(?:\.\d+)?(?:px)?$/i.test(val.trim());

  if (!wMatch) {
    attrs += ` width="${vbWidth}"`;
  } else if (!isNumericDim(wMatch[2])) {
    attrs = attrs.replace(widthAttrRe, `$1width="${vbWidth}"`);
  }

  if (!hMatch) {
    attrs += ` height="${vbHeight}"`;
  } else if (!isNumericDim(hMatch[2])) {
    attrs = attrs.replace(heightAttrRe, `$1height="${vbHeight}"`);
  }

  const patchedTag = `<svg${attrs}>`;
  return svgText.replace(fullTag, patchedTag);
}

export async function loadImageSource(file: File): Promise<HTMLImageElement> {
  const isSvg =
    file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');

  let blob: Blob = file;
  if (isSvg) {
    const text = await file.text();
    const patched = patchSvgDimensions(text);
    blob = new Blob([patched], { type: 'image/svg+xml;charset=utf-8' });
  }

  const url = URL.createObjectURL(blob);
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Failed to load image: ${file.name}`));
    };
    img.src = url;
  });
}

export function sampleImageToImageData(
  img: HTMLImageElement,
  targetWidth: number,
  targetHeight: number,
): ImageData {
  const width = Math.max(1, Math.round(targetWidth));
  const height = Math.max(1, Math.round(targetHeight));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }

  ctx.clearRect(0, 0, width, height);

  const srcW = Math.max(1, img.naturalWidth || img.width || width);
  const srcH = Math.max(1, img.naturalHeight || img.height || height);
  const scale = Math.min(width / srcW, height / srcH);
  const drawW = srcW * scale;
  const drawH = srcH * scale;
  const offsetX = (width - drawW) / 2;
  const offsetY = (height - drawH) / 2;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

  return ctx.getImageData(0, 0, width, height);
}

interface UniqueColor {
  key: number;
  r: number;
  g: number;
  b: number;
  lab: [number, number, number];
  count: number;
}

export function quantizeImageToPattern(
  imgData: ImageData,
  options: QuantizeOptions,
): { pattern: PatternGrid; palette: PaletteEntry[] } {
  const width = Math.max(1, Math.round(imgData.width));
  const height = Math.max(1, Math.round(imgData.height));
  const totalPixels = width * height;
  const data = imgData.data;

  const maxColors = Math.max(2, Math.min(24, Math.round(options.maxColors)));
  const brightness = Math.max(-100, Math.min(100, options.brightness));
  const contrast = Math.max(-100, Math.min(100, options.contrast));
  const alphaThreshold = Math.max(0, Math.min(255, options.alphaThreshold));

  const bOffset = (brightness / 100) * 255;
  const cVal = (contrast / 100) * 255;
  const cFactor = (259 * (cVal + 255)) / (255 * (259 - cVal));

  const adjRgb = new Uint8Array(totalPixels * 3);
  const isOpaque = new Uint8Array(totalPixels);
  const workingOpaque = new Uint8Array(totalPixels);
  for (let i = 0; i < totalPixels; i++) {
    workingOpaque[i] = data[i * 4 + 3] >= alphaThreshold ? 1 : 0;
  }

  if (options.removeBackground === true) {
    const borderIndices: number[] = [];
    for (let x = 0; x < width; x++) {
      borderIndices.push(x);
      if (height > 1) {
        borderIndices.push((height - 1) * width + x);
      }
    }
    for (let y = 1; y < height - 1; y++) {
      borderIndices.push(y * width);
      if (width > 1) {
        borderIndices.push(y * width + (width - 1));
      }
    }

    let transparentBorderCount = 0;
    for (let i = 0; i < borderIndices.length; i++) {
      if (workingOpaque[borderIndices[i]] === 0) {
        transparentBorderCount++;
      }
    }

    if (
      borderIndices.length > 0 &&
      transparentBorderCount / borderIndices.length < 0.05
    ) {
      const labCache = new Map<number, [number, number, number]>();
      const getPixelLab = (idx: number): [number, number, number] => {
        const p4 = idx * 4;
        const r = data[p4];
        const g = data[p4 + 1];
        const b = data[p4 + 2];
        const key = (r << 16) | (g << 8) | b;
        let lab = labCache.get(key);
        if (!lab) {
          lab = rgbToLab(r, g, b);
          labCache.set(key, lab);
        }
        return lab;
      };

      const cornerCandidates = [
        0,
        width - 1,
        (height - 1) * width,
        (height - 1) * width + (width - 1),
      ];
      const uniqueCorners: number[] = [];
      for (const cIdx of cornerCandidates) {
        if (workingOpaque[cIdx] === 1 && !uniqueCorners.includes(cIdx)) {
          uniqueCorners.push(cIdx);
        }
      }

      if (uniqueCorners.length > 0) {
        let bestBgLab = getPixelLab(uniqueCorners[0]);
        let bestMatchCount = -1;

        for (const cIdx of uniqueCorners) {
          const cLab = getPixelLab(cIdx);
          let matchCount = 0;
          for (let i = 0; i < borderIndices.length; i++) {
            const bIdx = borderIndices[i];
            if (workingOpaque[bIdx] === 1 && deltaE76(getPixelLab(bIdx), cLab) < 14) {
              matchCount++;
            }
          }
          if (matchCount > bestMatchCount) {
            bestMatchCount = matchCount;
            bestBgLab = cLab;
          }
        }

        const visited = new Uint8Array(totalPixels);
        const queue = new Int32Array(totalPixels);
        let head = 0;
        let tail = 0;

        for (let i = 0; i < borderIndices.length; i++) {
          const bIdx = borderIndices[i];
          if (
            visited[bIdx] === 0 &&
            workingOpaque[bIdx] === 1 &&
            deltaE76(getPixelLab(bIdx), bestBgLab) < 14
          ) {
            visited[bIdx] = 1;
            workingOpaque[bIdx] = 0;
            queue[tail++] = bIdx;
          }
        }

        while (head < tail) {
          const cur = queue[head++];
          const cx = cur % width;
          const cy = (cur - cx) / width;

          if (cx > 0) {
            const nIdx = cur - 1;
            if (
              visited[nIdx] === 0 &&
              workingOpaque[nIdx] === 1 &&
              deltaE76(getPixelLab(nIdx), bestBgLab) < 14
            ) {
              visited[nIdx] = 1;
              workingOpaque[nIdx] = 0;
              queue[tail++] = nIdx;
            }
          }
          if (cx + 1 < width) {
            const nIdx = cur + 1;
            if (
              visited[nIdx] === 0 &&
              workingOpaque[nIdx] === 1 &&
              deltaE76(getPixelLab(nIdx), bestBgLab) < 14
            ) {
              visited[nIdx] = 1;
              workingOpaque[nIdx] = 0;
              queue[tail++] = nIdx;
            }
          }
          if (cy > 0) {
            const nIdx = cur - width;
            if (
              visited[nIdx] === 0 &&
              workingOpaque[nIdx] === 1 &&
              deltaE76(getPixelLab(nIdx), bestBgLab) < 14
            ) {
              visited[nIdx] = 1;
              workingOpaque[nIdx] = 0;
              queue[tail++] = nIdx;
            }
          }
          if (cy + 1 < height) {
            const nIdx = cur + width;
            if (
              visited[nIdx] === 0 &&
              workingOpaque[nIdx] === 1 &&
              deltaE76(getPixelLab(nIdx), bestBgLab) < 14
            ) {
              visited[nIdx] = 1;
              workingOpaque[nIdx] = 0;
              queue[tail++] = nIdx;
            }
          }
        }
      }
    }
  }

  const colorMap = new Map<number, UniqueColor>();
  let opaqueCount = 0;

  for (let i = 0; i < totalPixels; i++) {
    if (workingOpaque[i] === 0) {
      isOpaque[i] = 0;
      continue;
    }
    const p4 = i * 4;

    isOpaque[i] = 1;
    opaqueCount++;

    const r = clampByte(cFactor * (data[p4] - 128) + 128 + bOffset);
    const g = clampByte(cFactor * (data[p4 + 1] - 128) + 128 + bOffset);
    const b = clampByte(cFactor * (data[p4 + 2] - 128) + 128 + bOffset);

    const p3 = i * 3;
    adjRgb[p3] = r;
    adjRgb[p3 + 1] = g;
    adjRgb[p3 + 2] = b;

    const key = (r << 16) | (g << 8) | b;
    const existing = colorMap.get(key);
    if (existing) {
      existing.count++;
    } else {
      colorMap.set(key, {
        key,
        r,
        g,
        b,
        lab: rgbToLab(r, g, b),
        count: 1,
      });
    }
  }

  if (opaqueCount === 0) {
    return {
      pattern: {
        width,
        height,
        cells: new Array<number>(totalPixels).fill(-1),
      },
      palette: [],
    };
  }

  const uniqueColors = Array.from(colorMap.values()).sort((a, b) => a.key - b.key);
  const k = Math.min(maxColors, uniqueColors.length);

  // Deterministic k-means++ initialization in CIELAB space
  const centroidsLab: [number, number, number][] = [];
  let firstIdx = 0;
  for (let i = 1; i < uniqueColors.length; i++) {
    if (uniqueColors[i].count > uniqueColors[firstIdx].count) {
      firstIdx = i;
    }
  }
  centroidsLab.push([...uniqueColors[firstIdx].lab]);

  const minDistSq = new Float64Array(uniqueColors.length);
  minDistSq.fill(Infinity);

  let prngState = 0x517cc1b7;
  const nextRand = (): number => {
    prngState = (Math.imul(prngState, 1664525) + 1013904223) >>> 0;
    return prngState / 4294967296;
  };

  for (let c = 1; c < k; c++) {
    const lastCentroid = centroidsLab[c - 1];
    let totalWeight = 0;
    for (let u = 0; u < uniqueColors.length; u++) {
      const d = deltaE76(uniqueColors[u].lab, lastCentroid);
      const d2 = d * d;
      if (d2 < minDistSq[u]) {
        minDistSq[u] = d2;
      }
      totalWeight += minDistSq[u] * uniqueColors[u].count;
    }

    if (totalWeight <= 0) {
      centroidsLab.push([...uniqueColors[c % uniqueColors.length].lab]);
      continue;
    }

    const target = nextRand() * totalWeight;
    let accum = 0;
    let picked = uniqueColors.length - 1;
    for (let u = 0; u < uniqueColors.length; u++) {
      accum += minDistSq[u] * uniqueColors[u].count;
      if (accum >= target) {
        picked = u;
        break;
      }
    }
    centroidsLab.push([...uniqueColors[picked].lab]);
  }

  // Up to 16 k-means iterations
  const assignments = new Int32Array(uniqueColors.length);
  assignments.fill(-1);

  for (let iter = 0; iter < 16; iter++) {
    let changed = false;
    const sumL = new Float64Array(k);
    const sumA = new Float64Array(k);
    const sumB = new Float64Array(k);
    const weightSum = new Float64Array(k);

    for (let u = 0; u < uniqueColors.length; u++) {
      const uc = uniqueColors[u];
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const d = deltaE76(uc.lab, centroidsLab[c]);
        if (d < bestD) {
          bestD = d;
          bestC = c;
        }
      }
      if (assignments[u] !== bestC) {
        assignments[u] = bestC;
        changed = true;
      }
      sumL[bestC] += uc.lab[0] * uc.count;
      sumA[bestC] += uc.lab[1] * uc.count;
      sumB[bestC] += uc.lab[2] * uc.count;
      weightSum[bestC] += uc.count;
    }

    for (let c = 0; c < k; c++) {
      if (weightSum[c] > 0) {
        centroidsLab[c] = [
          sumL[c] / weightSum[c],
          sumA[c] / weightSum[c],
          sumB[c] / weightSum[c],
        ];
      }
    }

    if (!changed) break;
  }

  // Compute average RGB per cluster and sort clusters by pixel weight descending
  const clusterStats = Array.from({ length: k }, (_, index) => ({
    index,
    sumR: 0,
    sumG: 0,
    sumB: 0,
    count: 0,
  }));

  for (let u = 0; u < uniqueColors.length; u++) {
    const c = assignments[u];
    const uc = uniqueColors[u];
    clusterStats[c].sumR += uc.r * uc.count;
    clusterStats[c].sumG += uc.g * uc.count;
    clusterStats[c].sumB += uc.b * uc.count;
    clusterStats[c].count += uc.count;
  }

  clusterStats.sort((a, b) => b.count - a.count);

  const excludeCodes = new Set<string>();
  const initialPalette: PaletteEntry[] = [];

  for (const cluster of clusterStats) {
    if (cluster.count === 0) continue;
    const avgR = clampByte(cluster.sumR / cluster.count);
    const avgG = clampByte(cluster.sumG / cluster.count);
    const avgB = clampByte(cluster.sumB / cluster.count);
    const dmc = findClosestDmcColor(avgR, avgG, avgB, excludeCodes);

    if (!excludeCodes.has(dmc.code)) {
      excludeCodes.add(dmc.code);
      initialPalette.push({
        id: `dmc-${dmc.code}`,
        dmc,
        symbolIndex: initialPalette.length,
      });
    }
  }

  // Fallback if somehow empty
  if (initialPalette.length === 0) {
    const fallback = findClosestDmcColor(adjRgb[0], adjRgb[1], adjRgb[2]);
    initialPalette.push({
      id: `dmc-${fallback.code}`,
      dmc: fallback,
      symbolIndex: 0,
    });
  }

  const cells = new Array<number>(totalPixels).fill(-1);

  const findNearestPaletteIndex = (r: number, g: number, b: number): number => {
    const lab = rgbToLab(r, g, b);
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let p = 0; p < initialPalette.length; p++) {
      const dist = deltaE76(lab, initialPalette[p].dmc.lab);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = p;
      }
    }
    return bestIdx;
  };

  if (options.dithering) {
    const work = new Float32Array(totalPixels * 3);
    for (let i = 0; i < adjRgb.length; i++) {
      work[i] = adjRgb[i];
    }

    const diffuse = (nx: number, ny: number, er: number, eg: number, eb: number, weight: number): void => {
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) return;
      const nIdx = ny * width + nx;
      if (isOpaque[nIdx] === 0) return;
      const n3 = nIdx * 3;
      work[n3] = Math.max(0, Math.min(255, work[n3] + er * weight));
      work[n3 + 1] = Math.max(0, Math.min(255, work[n3 + 1] + eg * weight));
      work[n3 + 2] = Math.max(0, Math.min(255, work[n3 + 2] + eb * weight));
    };

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        if (isOpaque[idx] === 0) continue;

        const p3 = idx * 3;
        const r = clampByte(work[p3]);
        const g = clampByte(work[p3 + 1]);
        const b = clampByte(work[p3 + 2]);

        const bestIdx = findNearestPaletteIndex(r, g, b);
        cells[idx] = bestIdx;

        const chosen = initialPalette[bestIdx].dmc;
        const er = r - chosen.r;
        const eg = g - chosen.g;
        const eb = b - chosen.b;

        diffuse(x + 1, y, er, eg, eb, 7 / 16);
        diffuse(x - 1, y + 1, er, eg, eb, 3 / 16);
        diffuse(x, y + 1, er, eg, eb, 5 / 16);
        diffuse(x + 1, y + 1, er, eg, eb, 1 / 16);
      }
    }
  } else {
    const nearestCache = new Map<number, number>();
    for (let i = 0; i < totalPixels; i++) {
      if (isOpaque[i] === 0) continue;
      const p3 = i * 3;
      const r = adjRgb[p3];
      const g = adjRgb[p3 + 1];
      const b = adjRgb[p3 + 2];
      const key = (r << 16) | (g << 8) | b;
      let bestIdx = nearestCache.get(key);
      if (bestIdx === undefined) {
        bestIdx = findNearestPaletteIndex(r, g, b);
        nearestCache.set(key, bestIdx);
      }
      cells[i] = bestIdx;
    }
  }

  // Confetti removal: order-independent single pass from snapshot
  if (options.removeConfetti) {
    const snap = cells.slice();
    const dirs: readonly [number, number][] = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        const cur = snap[idx];
        if (cur < 0) continue;

        let matchesSelf = false;
        let validNeighbors = 0;
        const counts = new Map<number, number>();

        for (const [dx, dy] of dirs) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
          const nVal = snap[ny * width + nx];
          if (nVal < 0) continue;
          validNeighbors++;
          if (nVal === cur) {
            matchesSelf = true;
            break;
          }
          counts.set(nVal, (counts.get(nVal) ?? 0) + 1);
        }

        if (matchesSelf || validNeighbors < 2) continue;

        let bestNeighbor = cur;
        let bestCount = 0;
        for (const [colorIdx, count] of counts) {
          if (count > bestCount || (count === bestCount && colorIdx < bestNeighbor)) {
            bestCount = count;
            bestNeighbor = colorIdx;
          }
        }
        if (validNeighbors >= 2 || bestCount >= 2) {
          cells[idx] = bestNeighbor;
        }
      }
    }
  }

  // Compact/prune unused palette entries and assign sequential symbolIndex
  const usedFlags = new Uint8Array(initialPalette.length);
  for (let i = 0; i < totalPixels; i++) {
    const c = cells[i];
    if (c >= 0 && c < initialPalette.length) {
      usedFlags[c] = 1;
    }
  }

  const remap = new Int32Array(initialPalette.length);
  remap.fill(-1);
  const compactPalette: PaletteEntry[] = [];

  for (let i = 0; i < initialPalette.length; i++) {
    if (usedFlags[i] === 1) {
      const nextIndex = compactPalette.length;
      remap[i] = nextIndex;
      compactPalette.push({
        ...initialPalette[i],
        symbolIndex: nextIndex,
      });
    }
  }

  for (let i = 0; i < totalPixels; i++) {
    const c = cells[i];
    if (c >= 0) {
      cells[i] = remap[c];
    }
  }

  return {
    pattern: { width, height, cells },
    palette: compactPalette,
  };
}
