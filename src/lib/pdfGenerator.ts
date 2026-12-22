import { jsPDF } from 'jspdf';
import type {
  GeometrySettings,
  Language,
  MeshGenerationResult,
  PageFormat,
  PaletteEntry,
  PatternGrid,
} from '../types/project';
import { PRINT_SYMBOLS } from '../data/dmcColors';
import { countStitchesByPalette } from './patternUtils';
import { t } from './i18n';

export interface PdfExportOptions {
  title: string;
  pattern: PatternGrid;
  palette: PaletteEntry[];
  geometry: GeometrySettings;
  meshStats: Pick<MeshGenerationResult, 'boundsMm' | 'holeCount' | 'minWallMm'>;
  pageFormat: PageFormat;
  lang: Language;
}

interface NormalizedPaletteItem {
  index: number;
  code: string;
  name: string;
  hex: string;
  rgb: [number, number, number];
  luminance: number;
  symbol: string;
  stitchCount: number;
  meters: number;
  skeins: number;
}

interface TileRange {
  start: number;
  end: number; // exclusive
}

interface GridTile {
  colRange: TileRange;
  rowRange: TileRange;
  tileIndex: number;
  totalTiles: number;
}

const FALLBACK_SYMBOLS = 'XOH#*+=@%&SABCDEFGHJKLMNPQRTUVWYZ23456789';

const BRAND_SLATE: [number, number, number] = [30, 41, 59];
const BRAND_INDIGO: [number, number, number] = [67, 56, 202];
const TEXT_DARK: [number, number, number] = [15, 23, 42];
const TEXT_MUTED: [number, number, number] = [100, 116, 139];
const BORDER_LIGHT: [number, number, number] = [203, 213, 225];
const BORDER_MAJOR: [number, number, number] = [51, 65, 85];
const CARD_BG: [number, number, number] = [248, 250, 252];
const COMPLETED_GRAY: [number, number, number] = [220, 224, 230];

/**
 * Replaces characters outside standard WinAnsi / ASCII (including Hungarian ő/ű
 * and Unicode symbols like arrows, multiplication signs, and comparison operators)
 * so jsPDF's built-in Helvetica font never renders missing-glyph boxes.
 */
function sanitizePdfText(input: string): string {
  const mapped = input
    .replace(/ő/g, 'o')
    .replace(/ű/g, 'u')
    .replace(/Ő/g, 'O')
    .replace(/Ű/g, 'U')
    .replace(/×/g, 'x')
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/•/g, '-')
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/…/g, '...')
    .replace(/✓/g, '[x]')
    .replace(/☐/g, '[ ]');

  let out = '';
  for (let i = 0; i < mapped.length; i++) {
    const code = mapped.charCodeAt(i);
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff)) {
      out += mapped[i];
    } else if (code === 0x0a || code === 0x09) {
      out += ' ';
    }
  }
  return out;
}

function pdfText(
  doc: jsPDF,
  text: string | string[],
  x: number,
  y: number,
  options?: Parameters<jsPDF['text']>[3],
): void {
  const clean = Array.isArray(text)
    ? text.map((line) => sanitizePdfText(line))
    : sanitizePdfText(text);
  doc.text(clean, x, y, options);
}

/**
 * Uses the project's i18n helper if a matching key resolves cleanly, otherwise
 * falls back to the supplied English/Hungarian copy.
 */
function tr(lang: Language, key: string, enFallback: string, huFallback: string): string {
  try {
    const fn = t as unknown as (arg1: unknown, arg2?: unknown) => unknown;
    const candidate = fn(lang, key);
    if (typeof candidate === 'string' && candidate.trim().length > 0 && candidate !== key) {
      return sanitizePdfText(candidate);
    }
  } catch {
    // Fallback when i18n key naming or signature differs
  }
  return sanitizePdfText(lang === 'hu' ? huFallback : enFallback);
}

function parseHexColor(hex: string): [number, number, number] {
  const cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return [
      parseInt(cleaned.slice(0, 2), 16),
      parseInt(cleaned.slice(2, 4), 16),
      parseInt(cleaned.slice(4, 6), 16),
    ];
  }
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return [
      parseInt(cleaned[0] + cleaned[0], 16),
      parseInt(cleaned[1] + cleaned[1], 16),
      parseInt(cleaned[2] + cleaned[2], 16),
    ];
  }
  return [128, 128, 128];
}

function getLuminance([r, g, b]: [number, number, number]): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function getContrastTextColor(rgb: [number, number, number]): [number, number, number] {
  return getLuminance(rgb) < 140 ? [255, 255, 255] : [18, 22, 30];
}

function mixWithWhite(rgb: [number, number, number], colorWeight: number): [number, number, number] {
  const w = Math.max(0, Math.min(1, colorWeight));
  return [
    Math.round(255 * (1 - w) + rgb[0] * w),
    Math.round(255 * (1 - w) + rgb[1] * w),
    Math.round(255 * (1 - w) + rgb[2] * w),
  ];
}

function getFlossRecommendation(pitchMm: number): string {
  if (pitchMm >= 3.8) return '4-6 strands (Needle #20-#22 Tapestry)';
  if (pitchMm >= 2.9) return '3-4 strands (Needle #22 Tapestry)';
  if (pitchMm >= 2.4) return '2-3 strands (Needle #24 Tapestry)';
  return '2 strands (Needle #24-#26 Tapestry)';
}

function estimateThreadMeters(
  stitchCount: number,
  pitchMm: number,
  plateThicknessMm: number,
): number {
  return (
    (stitchCount * (4 * Math.SQRT2 * pitchMm + 4 * plateThicknessMm) * 1.25) / 1000
  );
}

function estimateSkeins(meters: number): number {
  return Math.max(1, Math.ceil(meters / 8));
}

function readPatternCell(pattern: PatternGrid, x: number, y: number): number | null {
  if (x < 0 || y < 0 || x >= pattern.width || y >= pattern.height) return null;
  const raw = pattern as unknown as Record<string, unknown>;
  const cells = raw.cells ?? raw.grid ?? raw.data;
  if (!cells) return null;

  let value: unknown = null;
  if (Array.isArray(cells)) {
    if (Array.isArray(cells[y])) {
      value = (cells[y] as unknown[])[x];
    } else {
      value = cells[y * pattern.width + x];
    }
  } else if (ArrayBuffer.isView(cells)) {
    value = (cells as Int32Array | Uint16Array | Int16Array)[y * pattern.width + x];
  }

  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return value;
}

function getStitchCountsMap(
  pattern: PatternGrid,
  palette: PaletteEntry[],
): Map<number, number> {
  const counts = new Map<number, number>();
  try {
    const result = countStitchesByPalette(pattern, palette.length) as unknown;
    if (result instanceof Map) {
      result.forEach((v, k) => {
        if (typeof k === 'number' && typeof v === 'number' && v > 0) {
          counts.set(k, v);
        }
      });
    } else if (Array.isArray(result)) {
      result.forEach((v, idx) => {
        if (typeof v === 'number' && v > 0) {
          counts.set(idx, v);
        } else if (v && typeof v === 'object') {
          const item = v as Record<string, unknown>;
          const idxVal = typeof item.index === 'number' ? item.index : idx;
          const cntVal = typeof item.count === 'number' ? item.count : 0;
          if (cntVal > 0) counts.set(idxVal, cntVal);
        }
      });
    } else if (result && typeof result === 'object') {
      for (const [k, v] of Object.entries(result as Record<string, unknown>)) {
        const idx = Number(k);
        if (Number.isInteger(idx) && typeof v === 'number' && v > 0) {
          counts.set(idx, v);
        }
      }
    }
  } catch {
    // Fallback below if signature differs
  }

  if (counts.size === 0) {
    for (let y = 0; y < pattern.height; y++) {
      for (let x = 0; x < pattern.width; x++) {
        const idx = readPatternCell(pattern, x, y);
        if (idx !== null && idx < palette.length) {
          counts.set(idx, (counts.get(idx) ?? 0) + 1);
        }
      }
    }
  }
  return counts;
}

function normalizePalette(
  palette: PaletteEntry[],
  counts: Map<number, number>,
  geometry: GeometrySettings,
): NormalizedPaletteItem[] {
  const symbolPool =
    Array.isArray(PRINT_SYMBOLS) && PRINT_SYMBOLS.length > 0
      ? PRINT_SYMBOLS
      : FALLBACK_SYMBOLS.split('');

  return palette.map((entry, index) => {
    const raw = entry as unknown as Record<string, unknown>;
    const dmc = (raw.dmc && typeof raw.dmc === 'object'
      ? (raw.dmc as Record<string, unknown>)
      : raw) as Record<string, unknown>;

    const code = sanitizePdfText(String(dmc.code ?? raw.dmcCode ?? `C${index + 1}`));
    const name = sanitizePdfText(String(dmc.name ?? raw.name ?? 'Custom Color'));
    const hex = String(dmc.hex ?? raw.hex ?? '#808080');
    const rgb = parseHexColor(hex);
    const rawSymbol =
      typeof raw.symbol === 'string' && raw.symbol.trim().length > 0
        ? raw.symbol
        : symbolPool[index % symbolPool.length];
    const symbol = sanitizePdfText(rawSymbol).slice(0, 2) || '?';
    const stitchCount = counts.get(index) ?? 0;
    const meters = estimateThreadMeters(
      stitchCount,
      geometry.pitchMm,
      geometry.plateThicknessMm,
    );
    const skeins = stitchCount > 0 ? estimateSkeins(meters) : 0;

    return {
      index,
      code,
      name,
      hex,
      rgb,
      luminance: getLuminance(rgb),
      symbol,
      stitchCount,
      meters,
      skeins,
    };
  });
}

function extractBounds(boundsMm: MeshGenerationResult['boundsMm']): {
  width: number;
  height: number;
  depth: number;
} {
  const b = boundsMm as unknown as Record<string, unknown>;
  const width = Number(b.width ?? b.x ?? b.widthMm ?? 0);
  const height = Number(b.height ?? b.y ?? b.depthMm ?? b.length ?? 0);
  const depth = Number(b.depth ?? b.z ?? b.thicknessMm ?? 0);
  return {
    width: Number.isFinite(width) ? width : 0,
    height: Number.isFinite(height) ? height : 0,
    depth: Number.isFinite(depth) ? depth : 0,
  };
}

function describeShapeAndAttachment(geometry: GeometrySettings): string {
  const g = geometry as unknown as Record<string, unknown>;
  const shape = String(g.shape ?? g.plateShape ?? 'rectangle');
  const attachment = String(g.attachment ?? g.mountType ?? 'none');
  const hasKeychain = Boolean(g.keychainLoop) || attachment.toLowerCase().includes('key');
  const hasWallHook = Boolean(g.wallHook) || attachment.toLowerCase().includes('wall');
  const attachLabel = hasKeychain
    ? 'Keychain Loop'
    : hasWallHook
      ? 'Wall Hook'
      : attachment !== 'none' && attachment !== 'undefined'
        ? attachment
        : 'Standard';
  return sanitizePdfText(`${shape} / ${attachLabel}`);
}

function buildTiles(width: number, height: number): GridTile[] {
  if (width <= 36 && height <= 44) {
    return [
      {
        colRange: { start: 0, end: width },
        rowRange: { start: 0, end: height },
        tileIndex: 1,
        totalTiles: 1,
      },
    ];
  }

  const maxTileW = 32;
  const maxTileH = 40;
  const overlap = 2;

  const buildAxis = (total: number, maxSpan: number): TileRange[] => {
    if (total <= maxSpan) return [{ start: 0, end: total }];
    const ranges: TileRange[] = [];
    let start = 0;
    const step = maxSpan - overlap;
    while (start < total) {
      const end = Math.min(total, start + maxSpan);
      ranges.push({ start, end });
      if (end >= total) break;
      start += step;
    }
    return ranges;
  };

  const colRanges = buildAxis(width, maxTileW);
  const rowRanges = buildAxis(height, maxTileH);
  const totalTiles = colRanges.length * rowRanges.length;
  const tiles: GridTile[] = [];

  let tileIndex = 1;
  for (const rowRange of rowRanges) {
    for (const colRange of colRanges) {
      tiles.push({
        colRange,
        rowRange,
        tileIndex: tileIndex++,
        totalTiles,
      });
    }
  }
  return tiles;
}

function truncateToFit(doc: jsPDF, text: string, maxWidthMm: number): string {
  const clean = sanitizePdfText(text);
  if (doc.getTextWidth(clean) <= maxWidthMm) return clean;
  let cut = clean;
  while (cut.length > 3 && doc.getTextWidth(`${cut}...`) > maxWidthMm) {
    cut = cut.slice(0, -1);
  }
  return `${cut}...`;
}

function drawVectorPreview(
  doc: jsPDF,
  pattern: PatternGrid,
  paletteMap: Map<number, NormalizedPaletteItem>,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
): void {
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.setLineWidth(0.35);
  doc.roundedRect(boxX, boxY, boxW, boxH, 2, 2, 'FD');

  const pad = 4;
  const availW = boxW - pad * 2;
  const availH = boxH - pad * 2;
  const cellSize = Math.min(availW / Math.max(1, pattern.width), availH / Math.max(1, pattern.height));
  const gridW = cellSize * pattern.width;
  const gridH = cellSize * pattern.height;
  const startX = boxX + (boxW - gridW) / 2;
  const startY = boxY + (boxH - gridH) / 2;

  // Subtle grid background
  doc.setFillColor(248, 250, 252);
  doc.rect(startX, startY, gridW, gridH, 'F');
  doc.setDrawColor(232, 236, 242);
  doc.setLineWidth(0.08);
  for (let x = 0; x <= pattern.width; x++) {
    const px = startX + x * cellSize;
    doc.line(px, startY, px, startY + gridH);
  }
  for (let y = 0; y <= pattern.height; y++) {
    const py = startY + y * cellSize;
    doc.line(startX, py, startX + gridW, py);
  }

  // Colored X-stitches
  const inset = cellSize * 0.16;
  const strokeW = Math.max(0.22, Math.min(1.1, cellSize * 0.22));
  doc.setLineCap('round');
  doc.setLineWidth(strokeW);

  for (let y = 0; y < pattern.height; y++) {
    for (let x = 0; x < pattern.width; x++) {
      const idx = readPatternCell(pattern, x, y);
      if (idx === null) continue;
      const item = paletteMap.get(idx);
      if (!item) continue;

      const cx = startX + x * cellSize;
      const cy = startY + y * cellSize;
      doc.setDrawColor(item.rgb[0], item.rgb[1], item.rgb[2]);
      doc.line(cx + inset, cy + inset, cx + cellSize - inset, cy + cellSize - inset);
      doc.line(cx + cellSize - inset, cy + inset, cx + inset, cy + cellSize - inset);
    }
  }
  doc.setLineCap('butt');

  doc.setDrawColor(...BORDER_MAJOR);
  doc.setLineWidth(0.3);
  doc.rect(startX, startY, gridW, gridH, 'S');
}

function drawCoverAndShoppingList(
  doc: jsPDF,
  options: PdfExportOptions,
  items: NormalizedPaletteItem[],
  paletteMap: Map<number, NormalizedPaletteItem>,
  totalStitches: number,
): void {
  const { title, pattern, geometry, meshStats, lang } = options;
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentW = pageW - margin * 2;

  // Header Banner
  doc.setFillColor(...BRAND_SLATE);
  doc.rect(0, 0, pageW, 28, 'F');
  doc.setFillColor(...BRAND_INDIGO);
  doc.rect(0, 26, pageW, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  const safeTitle = truncateToFit(doc, title || 'StitchForge 3D Pattern', contentW - 36);
  pdfText(doc, safeTitle, margin, 12.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  pdfText(
    doc,
    tr(
      lang,
      'pdfSubtitle',
      'StitchForge 3D - Printable Cross-Stitch Guide',
      'StitchForge 3D - Nyomtathato Keresztszemes Utmutato',
    ),
    margin,
    20,
  );

  const dateStr = new Date().toISOString().slice(0, 10);
  pdfText(doc, dateStr, pageW - margin, 20, { align: 'right' });

  // Two-column top layout: Left preview, Right summary & print profile
  const topY = 34;
  const previewW = 84;
  const previewH = 84;
  drawVectorPreview(doc, pattern, paletteMap, margin, topY, previewW, previewH);

  const rightX = margin + previewW + 6;
  const rightW = contentW - previewW - 6;

  // Card 1: Project Summary
  const bounds = extractBounds(meshStats.boundsMm);
  const wIn = (bounds.width / 25.4).toFixed(2);
  const hIn = (bounds.height / 25.4).toFixed(2);
  const summaryH = 40;

  doc.setFillColor(...CARD_BG);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.setLineWidth(0.3);
  doc.roundedRect(rightX, topY, rightW, summaryH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...BRAND_INDIGO);
  pdfText(
    doc,
    tr(lang, 'projectSummary', 'PROJECT SUMMARY', 'PROJEKT OSSZEFOGLALO'),
    rightX + 4,
    topY + 6,
  );

  const summaryRows: Array<[string, string]> = [
    [
      tr(lang, 'dimensions', 'Dimensions:', 'Meret:'),
      `${bounds.width.toFixed(1)} x ${bounds.height.toFixed(1)} x ${geometry.plateThicknessMm.toFixed(1)} mm (${wIn} x ${hIn} in)`,
    ],
    [
      tr(lang, 'gridSize', 'Grid Size:', 'Racsmeret:'),
      `${pattern.width} x ${pattern.height} (Pitch: ${geometry.pitchMm.toFixed(2)} mm)`,
    ],
    [
      tr(lang, 'stitchesHoles', 'Stitches / Holes:', 'Oltesek / Lyukak:'),
      `${totalStitches} stitches / ${meshStats.holeCount} holes`,
    ],
    [
      tr(lang, 'shapeAttach', 'Shape / Mount:', 'Forma / Rogzites:'),
      describeShapeAndAttachment(geometry),
    ],
    [
      tr(lang, 'minWall', 'Min Wall:', 'Min. falvastagsag:'),
      `${meshStats.minWallMm.toFixed(2)} mm${meshStats.minWallMm < 0.8 ? ' (Warning: < 0.8 mm)' : ' (OK)'}`,
    ],
  ];

  let ry = topY + 12.5;
  doc.setFontSize(8);
  for (const [label, val] of summaryRows) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...TEXT_DARK);
    pdfText(doc, label, rightX + 4, ry);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_MUTED);
    pdfText(doc, truncateToFit(doc, val, rightW - 35), rightX + 32, ry);
    ry += 5.8;
  }

  // Card 2: Recommended 3D Print Profile
  const profileY = topY + summaryH + 4;
  const profileH = previewH - summaryH - 4;
  doc.setFillColor(...CARD_BG);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.roundedRect(rightX, profileY, rightW, profileH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...BRAND_INDIGO);
  pdfText(
    doc,
    tr(lang, 'printProfile', 'RECOMMENDED 3D PRINT PROFILE', 'AJANLOTT 3D NYOMTATASI PROFIL'),
    rightX + 4,
    profileY + 6,
  );

  const profileRows: Array<[string, string]> = [
    ['Nozzle / Layer:', '0.4 mm nozzle | 0.20 mm layer height'],
    ['Walls / Infill:', '2-3 walls (Arachne) | 100% infill / 25% gyroid'],
    ['Material / Supp:', 'PLA or PETG | No supports'],
    ['Floss & Needle:', getFlossRecommendation(geometry.pitchMm)],
  ];

  let py = profileY + 12.5;
  doc.setFontSize(8);
  for (const [label, val] of profileRows) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...TEXT_DARK);
    pdfText(doc, label, rightX + 4, py);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_MUTED);
    pdfText(doc, truncateToFit(doc, val, rightW - 34), rightX + 31, py);
    py += 6.2;
  }

  // DMC Thread Shopping List & Legend Table
  const activeItems = items.filter((item) => item.stitchCount > 0);
  let tableY = topY + previewH + 9;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...TEXT_DARK);
  pdfText(
    doc,
    tr(
      lang,
      'shoppingList',
      'DMC Thread Shopping List & Color Legend',
      'DMC Fonal Bevasarlolista & Szinjelmagyarazat',
    ),
    margin,
    tableY,
  );
  tableY += 3.5;

  const colWidths = [16, 14, 22, contentW - 114, 22, 22, 18]; // sums to contentW
  const headers = ['Symbol', 'Swatch', 'DMC Code', 'Color Name', 'Stitches', 'Length (m)', '8m Skeins'];

  const drawTableHeader = (y: number): number => {
    doc.setFillColor(...BRAND_SLATE);
    doc.rect(margin, y, contentW, 7.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    let cx = margin;
    headers.forEach((h, i) => {
      const alignCenter = i === 0 || i === 1 || i === 6;
      const alignRight = i === 4 || i === 5;
      if (alignCenter) {
        pdfText(doc, h, cx + colWidths[i] / 2, y + 5, { align: 'center' });
      } else if (alignRight) {
        pdfText(doc, h, cx + colWidths[i] - 2, y + 5, { align: 'right' });
      } else {
        pdfText(doc, h, cx + 2, y + 5);
      }
      cx += colWidths[i];
    });
    return y + 7.5;
  };

  tableY = drawTableHeader(tableY);
  const rowH = 6.8;
  const bottomLimit = pageH - 18;

  let totalMeters = 0;
  let totalSkeins = 0;

  if (activeItems.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(...TEXT_MUTED);
    pdfText(doc, 'No stitches placed in the current pattern.', margin + 3, tableY + 6);
    return;
  }

  activeItems.forEach((item, idx) => {
    if (tableY + rowH > bottomLimit) {
      doc.addPage();
      tableY = 16;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(...TEXT_DARK);
      pdfText(doc, 'DMC Thread Shopping List (continued)', margin, tableY);
      tableY += 4;
      tableY = drawTableHeader(tableY);
    }

    totalMeters += item.meters;
    totalSkeins += item.skeins;

    if (idx % 2 === 1) {
      doc.setFillColor(...CARD_BG);
      doc.rect(margin, tableY, contentW, rowH, 'F');
    }
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.15);
    doc.line(margin, tableY + rowH, margin + contentW, tableY + rowH);

    let cx = margin;
    // Symbol
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...TEXT_DARK);
    pdfText(doc, item.symbol, cx + colWidths[0] / 2, tableY + 4.8, { align: 'center' });
    cx += colWidths[0];

    // Swatch
    doc.setFillColor(item.rgb[0], item.rgb[1], item.rgb[2]);
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.2);
    doc.rect(cx + 3, tableY + 1.4, colWidths[1] - 6, rowH - 2.8, 'FD');
    cx += colWidths[1];

    // DMC Code
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...TEXT_DARK);
    pdfText(doc, item.code, cx + 2, tableY + 4.8);
    cx += colWidths[2];

    // Color Name
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DARK);
    pdfText(doc, truncateToFit(doc, item.name, colWidths[3] - 4), cx + 2, tableY + 4.8);
    cx += colWidths[3];

    // Stitches
    pdfText(doc, String(item.stitchCount), cx + colWidths[4] - 2, tableY + 4.8, { align: 'right' });
    cx += colWidths[4];

    // Meters
    pdfText(doc, item.meters.toFixed(1), cx + colWidths[5] - 2, tableY + 4.8, { align: 'right' });
    cx += colWidths[5];

    // Skeins
    doc.setFont('helvetica', 'bold');
    pdfText(doc, String(item.skeins), cx + colWidths[6] / 2, tableY + 4.8, { align: 'center' });

    tableY += rowH;
  });

  // Totals row
  if (tableY + 8 > bottomLimit) {
    doc.addPage();
    tableY = 18;
  }
  doc.setFillColor(238, 242, 255);
  doc.setDrawColor(...BRAND_INDIGO);
  doc.setLineWidth(0.3);
  doc.rect(margin, tableY, contentW, 7.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...BRAND_INDIGO);
  pdfText(doc, `TOTAL (${activeItems.length} colors)`, margin + 3, tableY + 5);

  const stitchColRight = margin + colWidths[0] + colWidths[1] + colWidths[2] + colWidths[3] + colWidths[4] - 2;
  const meterColRight = stitchColRight + colWidths[5];
  const skeinColCenter = margin + contentW - colWidths[6] / 2;

  pdfText(doc, String(totalStitches), stitchColRight, tableY + 5, { align: 'right' });
  pdfText(doc, `${totalMeters.toFixed(1)} m`, meterColRight, tableY + 5, { align: 'right' });
  pdfText(doc, String(totalSkeins), skeinColCenter, tableY + 5, { align: 'center' });
}

function drawCenterMarkerTriangle(
  doc: jsPDF,
  tipX: number,
  tipY: number,
  dir: 'down' | 'up' | 'right' | 'left',
  size = 2.2,
): void {
  doc.setFillColor(...BRAND_INDIGO);
  if (dir === 'down') {
    doc.triangle(tipX, tipY, tipX - size * 0.7, tipY - size, tipX + size * 0.7, tipY - size, 'F');
  } else if (dir === 'up') {
    doc.triangle(tipX, tipY, tipX - size * 0.7, tipY + size, tipX + size * 0.7, tipY + size, 'F');
  } else if (dir === 'right') {
    doc.triangle(tipX, tipY, tipX - size, tipY - size * 0.7, tipX - size, tipY + size * 0.7, 'F');
  } else {
    doc.triangle(tipX, tipY, tipX + size, tipY - size * 0.7, tipX + size, tipY + size * 0.7, 'F');
  }
}

function drawPatternGridPages(
  doc: jsPDF,
  options: PdfExportOptions,
  paletteMap: Map<number, NormalizedPaletteItem>,
): void {
  const { title, pattern, lang } = options;
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const tiles = buildTiles(pattern.width, pattern.height);

  for (const tile of tiles) {
    doc.addPage();
    const colsCount = tile.colRange.end - tile.colRange.start;
    const rowsCount = tile.rowRange.end - tile.rowRange.start;

    // Header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...TEXT_DARK);
    pdfText(
      doc,
      tr(lang, 'patternGridTitle', 'Printable Pattern Grid', 'Nyomtathato Minta-terkep'),
      margin,
      15,
    );

    const tileDesc =
      tile.totalTiles > 1
        ? `Tile ${tile.tileIndex}/${tile.totalTiles}: Cols ${tile.colRange.start + 1}-${tile.colRange.end}, Rows ${tile.rowRange.start + 1}-${tile.rowRange.end}`
        : `${pattern.width} x ${pattern.height} stitches`;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...TEXT_MUTED);
    pdfText(doc, `${truncateToFit(doc, title, 90)} | ${tileDesc}`, pageW - margin, 15, {
      align: 'right',
    });

    const axisPad = 9;
    const gridTop = 24 + axisPad;
    const gridLeft = margin + axisPad;
    const availW = pageW - margin * 2 - axisPad * 2;
    const availH = pageH - gridTop - 22 - axisPad;
    const cellSize = Math.min(7.2, availW / Math.max(1, colsCount), availH / Math.max(1, rowsCount));

    const gridW = colsCount * cellSize;
    const gridH = rowsCount * cellSize;
    const startX = gridLeft + (availW - gridW) / 2;
    const startY = gridTop + (availH - gridH) / 2;

    // Cells
    const symbolFontSize = Math.max(4.5, Math.min(10.5, cellSize * 1.95));
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(symbolFontSize);

    for (let ry = 0; ry < rowsCount; ry++) {
      const gy = tile.rowRange.start + ry;
      for (let rx = 0; rx < colsCount; rx++) {
        const gx = tile.colRange.start + rx;
        const cx = startX + rx * cellSize;
        const cy = startY + ry * cellSize;
        const idx = readPatternCell(pattern, gx, gy);

        if (idx !== null) {
          const item = paletteMap.get(idx);
          if (item) {
            const tinted = mixWithWhite(item.rgb, 0.55);
            doc.setFillColor(tinted[0], tinted[1], tinted[2]);
            doc.rect(cx, cy, cellSize, cellSize, 'F');
            const textColor = getContrastTextColor(tinted);
            doc.setTextColor(textColor[0], textColor[1], textColor[2]);
            pdfText(doc, item.symbol, cx + cellSize / 2, cy + cellSize * 0.68, {
              align: 'center',
            });
          }
        }
      }
    }

    // Thin grid lines
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.14);
    for (let rx = 0; rx <= colsCount; rx++) {
      const px = startX + rx * cellSize;
      doc.line(px, startY, px, startY + gridH);
    }
    for (let ry = 0; ry <= rowsCount; ry++) {
      const py = startY + ry * cellSize;
      doc.line(startX, py, startX + gridW, py);
    }

    // Bold 10x10 divider lines & outer border
    doc.setDrawColor(...BORDER_MAJOR);
    doc.setLineWidth(0.45);
    doc.rect(startX, startY, gridW, gridH, 'S');
    for (let rx = 0; rx <= colsCount; rx++) {
      const gx = tile.colRange.start + rx;
      if (gx % 10 === 0) {
        const px = startX + rx * cellSize;
        doc.line(px, startY, px, startY + gridH);
      }
    }
    for (let ry = 0; ry <= rowsCount; ry++) {
      const gy = tile.rowRange.start + ry;
      if (gy % 10 === 0) {
        const py = startY + ry * cellSize;
        doc.line(startX, py, startX + gridW, py);
      }
    }

    // Coordinate labels (every 5th / 10th)
    doc.setFontSize(7);
    for (let rx = 0; rx < colsCount; rx++) {
      const colNum = tile.colRange.start + rx + 1;
      if (colNum === 1 || colNum % 5 === 0 || rx === colsCount - 1) {
        const isMajor = colNum % 10 === 0;
        doc.setFont('helvetica', isMajor ? 'bold' : 'normal');
        doc.setTextColor(...(isMajor ? TEXT_DARK : TEXT_MUTED));
        const px = startX + (rx + 0.5) * cellSize;
        pdfText(doc, String(colNum), px, startY - 2.6, { align: 'center' });
      }
    }
    for (let ry = 0; ry < rowsCount; ry++) {
      const rowNum = tile.rowRange.start + ry + 1;
      if (rowNum === 1 || rowNum % 5 === 0 || ry === rowsCount - 1) {
        const isMajor = rowNum % 10 === 0;
        doc.setFont('helvetica', isMajor ? 'bold' : 'normal');
        doc.setTextColor(...(isMajor ? TEXT_DARK : TEXT_MUTED));
        const py = startY + (ry + 0.65) * cellSize;
        pdfText(doc, String(rowNum), startX - 2, py, { align: 'right' });
      }
    }

    // Center midpoint triangles on edges when center lies inside tile
    const centerCol = pattern.width / 2;
    const centerRow = pattern.height / 2;
    if (centerCol >= tile.colRange.start && centerCol <= tile.colRange.end) {
      const cx = startX + (centerCol - tile.colRange.start) * cellSize;
      drawCenterMarkerTriangle(doc, cx, startY - 0.3, 'down');
      drawCenterMarkerTriangle(doc, cx, startY + gridH + 0.3, 'up');
    }
    if (centerRow >= tile.rowRange.start && centerRow <= tile.rowRange.end) {
      const cy = startY + (centerRow - tile.rowRange.start) * cellSize;
      drawCenterMarkerTriangle(doc, startX - 0.3, cy, 'right');
      drawCenterMarkerTriangle(doc, startX + gridW + 0.3, cy, 'left');
    }

    if (tile.totalTiles > 1) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.setTextColor(...TEXT_MUTED);
      pdfText(
        doc,
        'Note: Adjacent tiles share a 2-stitch overlap along edges for seamless alignment.',
        margin,
        pageH - 16,
      );
    }
  }
}

function drawBasicsStepDiagram(
  doc: jsPDF,
  stepNum: number,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, w, h, 1.5, 1.5, 'FD');

  const cols = stepNum === 1 || stepNum === 4 ? 3 : 4;
  const rows = stepNum === 1 || stepNum === 4 ? 2 : 1;
  const cell = Math.min(12, (w - 16) / cols, (h - 10) / rows);
  const gx = x + (w - cols * cell) / 2;
  const gy = y + (h - rows * cell) / 2;

  // Draw base grid & holes
  doc.setDrawColor(190, 200, 212);
  doc.setLineWidth(0.2);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      doc.rect(gx + c * cell, gy + r * cell, cell, cell, 'S');
    }
  }
  doc.setFillColor(100, 116, 139);
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      doc.circle(gx + c * cell, gy + r * cell, 0.7, 'F');
    }
  }

  doc.setLineCap('round');
  if (stepNum === 1) {
    // Prepare & Anchor: dashed back tail + first rising diagonal
    doc.setDrawColor(...BRAND_INDIGO);
    doc.setLineWidth(0.6);
    doc.setLineDashPattern([1.5, 1.2], 0);
    doc.line(gx + cell * 0.2, gy + cell * 1.6, gx + cell * 1.8, gy + cell * 1.6);
    doc.setLineDashPattern([], 0);
    doc.setLineWidth(0.9);
    doc.line(gx, gy + cell, gx + cell, gy);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...BRAND_INDIGO);
    pdfText(doc, 'Tail tucked on back (~2 cm)', x + w / 2, gy + rows * cell + 5, {
      align: 'center',
    });
  } else if (stepNum === 2) {
    // First Pass (/) across row
    doc.setDrawColor(...BRAND_INDIGO);
    doc.setLineWidth(1.0);
    for (let c = 0; c < cols; c++) {
      const cx = gx + c * cell;
      doc.line(cx + 1.2, gy + cell - 1.2, cx + cell - 1.2, gy + 1.2);
    }
    // Direction arrow ->
    doc.setDrawColor(16, 185, 129);
    doc.setLineWidth(0.6);
    const ay = gy + cell + 4.5;
    doc.line(gx + 4, ay, gx + cols * cell - 4, ay);
    doc.line(gx + cols * cell - 6.5, ay - 1.5, gx + cols * cell - 4, ay);
    doc.line(gx + cols * cell - 6.5, ay + 1.5, gx + cols * cell - 4, ay);
  } else if (stepNum === 3) {
    // Return Pass (\) completing X crosses
    for (let c = 0; c < cols; c++) {
      const cx = gx + c * cell;
      doc.setDrawColor(129, 140, 248);
      doc.setLineWidth(0.85);
      doc.line(cx + 1.2, gy + cell - 1.2, cx + cell - 1.2, gy + 1.2);
      doc.setDrawColor(...BRAND_INDIGO);
      doc.setLineWidth(1.05);
      doc.line(cx + 1.2, gy + 1.2, cx + cell - 1.2, gy + cell - 1.2);
    }
    // Return arrow <-
    doc.setDrawColor(16, 185, 129);
    doc.setLineWidth(0.6);
    const ay = gy + cell + 4.5;
    doc.line(gx + 4, ay, gx + cols * cell - 4, ay);
    doc.line(gx + 6.5, ay - 1.5, gx + 4, ay);
    doc.line(gx + 6.5, ay + 1.5, gx + 4, ay);
  } else {
    // Finish & Trim: vertical back loops + woven horizontal tail
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.9);
    for (let c = 0; c < cols; c++) {
      const cx = gx + (c + 0.5) * cell;
      doc.line(cx, gy + 1.5, cx, gy + rows * cell - 1.5);
    }
    doc.setDrawColor(225, 29, 72);
    doc.setLineWidth(0.75);
    const wy = gy + cell;
    doc.line(gx + 1, wy, gx + cols * cell + 3, wy);
    // Trim mark
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.5);
    doc.line(gx + cols * cell + 2, wy - 2.5, gx + cols * cell + 4, wy + 2.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...TEXT_MUTED);
    pdfText(doc, 'Weave under 3-4 stitches & trim', x + w / 2, gy + rows * cell + 5, {
      align: 'center',
    });
  }
  doc.setLineCap('butt');
}

function drawBeginnerBasicsPage(doc: jsPDF, lang: Language): void {
  doc.addPage();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentW = pageW - margin * 2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...TEXT_DARK);
  pdfText(
    doc,
    tr(lang, 'basicsTitle', 'Beginner Stitching Basics', 'Kezdo Himzesi Alapok'),
    margin,
    18,
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...TEXT_MUTED);
  pdfText(
    doc,
    'How to stitch cleanly onto 3D-printed PLA or PETG templates (no embroidery hoop required).',
    margin,
    24,
  );

  const cards = [
    {
      num: 1,
      title: '1. Prepare & Anchor',
      body: 'Leave ~2 cm tail tucked behind the first stitches (no knots needed). Keep tension gentle so the tail locks flat.',
    },
    {
      num: 2,
      title: '2. First Pass (/)',
      body: 'Work bottom-left to top-right / half-stitches across the row. Keep all base diagonals facing the exact same direction.',
    },
    {
      num: 3,
      title: '3. Return Pass (\\)',
      body: 'Return top-left to bottom-right \\ so every cross lays flat and uniform across the rigid 3D-printed grid.',
    },
    {
      num: 4,
      title: '4. Finish & Trim',
      body: 'Weave thread tail under 3-4 stitches on the back and trim cleanly close to the surface.',
    },
  ];

  const gap = 6;
  const cardW = (contentW - gap) / 2;
  const cardH = (pageH - 78) / 2;
  const startY = 31;

  cards.forEach((card, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const cx = margin + col * (cardW + gap);
    const cy = startY + row * (cardH + gap);

    doc.setFillColor(...CARD_BG);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.35);
    doc.roundedRect(cx, cy, cardW, cardH, 2, 2, 'FD');

    doc.setFillColor(...BRAND_SLATE);
    doc.roundedRect(cx, cy, cardW, 8.5, 2, 2, 'F');
    doc.rect(cx, cy + 5, cardW, 3.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(255, 255, 255);
    pdfText(doc, card.title, cx + 4, cy + 5.8);

    const diagH = cardH - 34;
    drawBasicsStepDiagram(doc, card.num, cx + 4, cy + 11.5, cardW - 8, diagH);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...TEXT_DARK);
    const lines = doc.splitTextToSize(sanitizePdfText(card.body), cardW - 8) as string[];
    pdfText(doc, lines, cx + 4, cy + 16.5 + diagH);
  });

  // Tip box for 3D-printed PLA/PETG grids
  const tipY = startY + 2 * cardH + gap + 3;
  const tipH = pageH - tipY - 18;
  doc.setFillColor(238, 242, 255);
  doc.setDrawColor(...BRAND_INDIGO);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, tipY, contentW, Math.max(22, tipH), 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...BRAND_INDIGO);
  pdfText(doc, 'PRO TIPS FOR 3D-PRINTED PLA / PETG GRIDS', margin + 4, tipY + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...TEXT_DARK);
  const tips = [
    '- Always use a blunt-tip tapestry needle (#20-#26) so you never split strands or snag layer lines.',
    '- Inspect hole edges after printing; lightly deburr any stray stringing before threading.',
    '- Avoid pulling floss overly tight against rigid plastic corners; gentle tension gives fuller coverage.',
  ];
  pdfText(doc, tips, margin + 4, tipY + 12.5);
}

function drawStepByStepColorPages(
  doc: jsPDF,
  options: PdfExportOptions,
  items: NormalizedPaletteItem[],
): void {
  const { pattern, lang } = options;
  const active = items.filter((item) => item.stitchCount > 0);
  if (active.length === 0) return;

  // Sort: largest stitch count first, very dark outline colors (DMC 310 or luminance < 35) LAST
  const ordered = [...active].sort((a, b) => {
    const aOutline = a.code === '310' || a.luminance < 35;
    const bOutline = b.code === '310' || b.luminance < 35;
    if (aOutline !== bOutline) return aOutline ? 1 : -1;
    if (b.stitchCount !== a.stitchCount) return b.stitchCount - a.stitchCount;
    return a.index - b.index;
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentW = pageW - margin * 2;
  const twoPerPage = pattern.width <= 32 && pattern.height <= 32;
  const stepsPerPage = twoPerPage ? 2 : 1;

  const completedIndices = new Set<number>();

  for (let i = 0; i < ordered.length; i += stepsPerPage) {
    doc.addPage();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...TEXT_DARK);
    pdfText(
      doc,
      tr(
        lang,
        'stepByStepTitle',
        'Step-by-Step Color Stitching Phases',
        'Lepesrol lepesre Szin-fazisok',
      ),
      margin,
      15,
    );

    const slotTop = 20;
    const slotGap = 6;
    const usableH = pageH - slotTop - 18;
    const slotH = stepsPerPage === 2 ? (usableH - slotGap) / 2 : usableH;

    for (let s = 0; s < stepsPerPage && i + s < ordered.length; s++) {
      const stepIdx = i + s;
      const stepItem = ordered[stepIdx];
      const boxY = slotTop + s * (slotH + slotGap);

      // Step container
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(...BORDER_LIGHT);
      doc.setLineWidth(0.3);
      doc.roundedRect(margin, boxY, contentW, slotH, 2, 2, 'FD');

      // Step header bar
      doc.setFillColor(...BRAND_SLATE);
      doc.roundedRect(margin, boxY, contentW, 9, 2, 2, 'F');
      doc.rect(margin, boxY + 5, contentW, 4, 'F');

      // Color swatch badge inside header
      doc.setFillColor(stepItem.rgb[0], stepItem.rgb[1], stepItem.rgb[2]);
      doc.setDrawColor(255, 255, 255);
      doc.setLineWidth(0.25);
      doc.rect(margin + 3, boxY + 2, 5, 5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(255, 255, 255);
      const headerLabel = truncateToFit(
        doc,
        `Step ${stepIdx + 1} / ${ordered.length} - DMC ${stepItem.code} (${stepItem.name}) | ${stepItem.stitchCount} stitches`,
        contentW - 34,
      );
      pdfText(doc, headerLabel, margin + 10.5, boxY + 6);

      // Vector checkbox + Done
      const cbSize = 3.8;
      const cbX = margin + contentW - 18;
      const cbY = boxY + 2.6;
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(255, 255, 255);
      doc.rect(cbX, cbY, cbSize, cbSize, 'S');
      doc.setFontSize(8);
      pdfText(doc, 'Done', cbX + cbSize + 2, boxY + 5.8);

      // Mini / full step grid
      const gridPad = 4;
      const availW = contentW - gridPad * 2;
      const availH = slotH - 13;
      const cellSize = Math.min(availW / Math.max(1, pattern.width), availH / Math.max(1, pattern.height));
      const gridW = cellSize * pattern.width;
      const gridH = cellSize * pattern.height;
      const startX = margin + (contentW - gridW) / 2;
      const startY = boxY + 11 + (availH - gridH) / 2;

      const symSize = Math.max(3.6, Math.min(8.5, cellSize * 1.85));
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(symSize);

      for (let y = 0; y < pattern.height; y++) {
        for (let x = 0; x < pattern.width; x++) {
          const cellPaletteIdx = readPatternCell(pattern, x, y);
          const cx = startX + x * cellSize;
          const cy = startY + y * cellSize;

          if (cellPaletteIdx === stepItem.index) {
            // Current step: vivid DMC fill + contrasting symbol
            doc.setFillColor(stepItem.rgb[0], stepItem.rgb[1], stepItem.rgb[2]);
            doc.rect(cx, cy, cellSize, cellSize, 'F');
            if (cellSize >= 2.2) {
              const txtColor = getContrastTextColor(stepItem.rgb);
              doc.setTextColor(txtColor[0], txtColor[1], txtColor[2]);
              pdfText(doc, stepItem.symbol, cx + cellSize / 2, cy + cellSize * 0.7, {
                align: 'center',
              });
            }
          } else if (cellPaletteIdx !== null && completedIndices.has(cellPaletteIdx)) {
            // Previously completed: neutral light gray
            doc.setFillColor(...COMPLETED_GRAY);
            doc.rect(cx, cy, cellSize, cellSize, 'F');
          }
        }
      }

      // Faint grid lines
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.1);
      for (let x = 0; x <= pattern.width; x++) {
        const px = startX + x * cellSize;
        doc.line(px, startY, px, startY + gridH);
      }
      for (let y = 0; y <= pattern.height; y++) {
        const py = startY + y * cellSize;
        doc.line(startX, py, startX + gridW, py);
      }

      // Bold 10x10 dividers + outer frame
      doc.setDrawColor(...BORDER_MAJOR);
      doc.setLineWidth(0.3);
      doc.rect(startX, startY, gridW, gridH, 'S');
      for (let x = 10; x < pattern.width; x += 10) {
        const px = startX + x * cellSize;
        doc.line(px, startY, px, startY + gridH);
      }
      for (let y = 10; y < pattern.height; y += 10) {
        const py = startY + y * cellSize;
        doc.line(startX, py, startX + gridW, py);
      }

      completedIndices.add(stepItem.index);
    }
  }
}

function addFooters(doc: jsPDF): void {
  const totalPages = doc.getNumberOfPages();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.2);
    doc.line(margin, pageH - 12, pageW - margin, pageH - 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...TEXT_MUTED);
    pdfText(doc, 'Generated with StitchForge 3D', margin, pageH - 7.5);
    pdfText(doc, `Page ${p} of ${totalPages}`, pageW - margin, pageH - 7.5, {
      align: 'right',
    });
  }
}

export function generateStitchingPdf(options: PdfExportOptions): void {
  const format = String(options.pageFormat).toLowerCase() === 'letter' ? 'letter' : 'a4';
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format,
  });

  const counts = getStitchCountsMap(options.pattern, options.palette);
  const items = normalizePalette(options.palette, counts, options.geometry);
  const paletteMap = new Map<number, NormalizedPaletteItem>();
  let totalStitches = 0;
  for (const item of items) {
    paletteMap.set(item.index, item);
    totalStitches += item.stitchCount;
  }

  drawCoverAndShoppingList(doc, options, items, paletteMap, totalStitches);
  drawPatternGridPages(doc, options, paletteMap);
  drawBeginnerBasicsPage(doc, options.lang);
  drawStepByStepColorPages(doc, options, items);
  addFooters(doc);

  const safeFilename =
    sanitizePdfText(options.title || 'stitchforge_pattern')
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .toLowerCase() || 'stitchforge_pattern';

  doc.save(`${safeFilename}_stitching_guide.pdf`);
}
