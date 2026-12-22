export interface DmcColor {
  code: string;
  name: string;
  hex: string;
  r: number;
  g: number;
  b: number;
  lab: [number, number, number];
}

export interface PaletteEntry {
  id: string;
  dmc: DmcColor;
  symbolIndex: number;
}

export interface ContourPoint {
  x: number;
  y: number;
}

export interface SplineNode {
  x: number;
  y: number;
  inX: number;  // relative incoming Bezier handle offset from (x, y)
  inY: number;
  outX: number; // relative outgoing Bezier handle offset from (x, y)
  outY: number;
  smooth: boolean; // true = collinear handles, false = corner/independent
}

export interface SplinePath {
  id: string;
  nodes: SplineNode[];
  closed: boolean;
}

export interface PatternGrid {
  width: number;
  height: number;
  cells: number[]; // -1 = empty, >= 0 = index into palette
  silhouetteMask?: number[]; // 0 = auto from stitches, 1 = force include, -1 = force exclude
  customContour?: ContourPoint[]; // Freehand silhouette closed loop in stitch-grid coords
  customPaths?: SplinePath[];
}

export type EditMode = 'stitches' | 'silhouette';

export type TemplateShape = 'contour' | 'rectangle' | 'rounded' | 'circle';
export type HoleShape = 'circle' | 'rounded-square';
export type AttachmentType = 'none' | 'keychain' | 'hanger';
export type HoleMaskMode = 'full' | 'pattern-only';
export type PrinterPresetId = 'a1-mini' | 'a1-p1-x1' | 'custom';
export type Language = 'en' | 'hu';
export type ToolType = 'pencil' | 'eraser' | 'fill' | 'eyedropper' | 'freehand' | 'spline-edit';
export type PageFormat = 'a4' | 'letter';
export type ViewLayout = 'split' | '2d' | '3d';

export interface GeometrySettings {
  pitchMm: number;
  holeDiameterMm: number;
  holeShape: HoleShape;
  plateThicknessMm: number;
  borderWidthMm: number;
  frameHeightMm: number;
  cornerRadiusMm: number;
  shape: TemplateShape;
  attachment: AttachmentType;
  attachmentAngleDeg: number; // 0=Right (+X), 90=Top (+Y), 180=Left (-X), 270=Bottom (-Y); default 90
  holeMaskMode: HoleMaskMode;
  patternMaskMarginCells: number;
  filamentColor: string;
  printerPreset: PrinterPresetId;
  customBedMm: number;
}

export interface MeshGenerationResult {
  positions: Float32Array;
  normals: Float32Array;
  triangleCount: number;
  holeCount: number;
  boundsMm: { width: number; height: number; depth: number };
  minWallMm: number;
  generationMs: number;
  gridOriginX: number;
  gridOriginY: number;
}

export interface ProjectSnapshot {
  version: 1;
  title: string;
  pattern: PatternGrid;
  palette: PaletteEntry[];
  geometry: GeometrySettings;
}

export interface SampleTemplate {
  id: string;
  name: string;
  description: string;
  pattern: PatternGrid;
  palette: PaletteEntry[];
  geometry: GeometrySettings;
}
