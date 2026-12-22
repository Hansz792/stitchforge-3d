import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  CornerDownRight,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  GitMerge,
  Grid3X3,
  Hash,
  Link2,
  Maximize2,
  MousePointer2,
  PaintBucket,
  PenTool,
  Pencil,
  Pipette,
  Redo2,
  RotateCcw,
  Trash,
  Trash2,
  Undo2,
  Unlink2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  ContourPoint,
  EditMode,
  Language,
  PaletteEntry,
  PatternGrid,
  SplinePath,
  TemplateShape,
  ToolType,
} from '../types/project';
import { getSymbolForIndex } from '../data/dmcColors';
import { isPointInsidePolygon } from '../lib/contourGenerator';
import {
  computeEffectiveSilhouetteCells,
  createBlankPattern,
  floodFill,
  floodFillSilhouette,
  getEffectiveCustomLoops,
  hasManualSilhouetteEdits,
} from '../lib/patternUtils';
import {
  cloneSplinePaths,
  deleteSplineNode,
  duplicateSplinePath,
  findClosestPointOnSpline,
  fitFreehandToSplinePath,
  insertSplineNode,
  joinSplinePaths,
  mirrorSplinePath,
  moveSplineHandle,
  sampleSplinePath,
  toggleSplineNodeSmooth,
  translateSplinePath,
} from '../lib/splineUtils';
import { t } from '../lib/i18n';

export interface PatternEditorCanvasProps {
  pattern: PatternGrid;
  palette: PaletteEntry[];
  selectedColorIndex: number;
  activeTool: ToolType;
  onToolChange: (tool: ToolType) => void;
  onSelectColor: (index: number) => void;
  onPreviewPattern: (pattern: PatternGrid) => void;
  onCommitPattern: (nextPattern: PatternGrid, previousPattern?: PatternGrid) => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  lang: Language;
  editMode: EditMode;
  onEditModeChange: (mode: EditMode) => void;
  templateShape: TemplateShape;
  silhouetteMarginCells: number;
  onResetSilhouette: () => void;
}

function getContrastColor(hex: string): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.58 ? '#0f172a' : '#f8fafc';
}

function patternsEqual(a: PatternGrid, b: PatternGrid): boolean {
  if (a.width !== b.width || a.height !== b.height) return false;
  if (a.cells.length !== b.cells.length) return false;
  for (let i = 0; i < a.cells.length; i++) {
    if (a.cells[i] !== b.cells[i]) return false;
  }
  const len = a.width * a.height;
  const maskA = a.silhouetteMask;
  const maskB = b.silhouetteMask;
  for (let i = 0; i < len; i++) {
    const va = maskA?.[i] ?? 0;
    const vb = maskB?.[i] ?? 0;
    if (va !== vb) return false;
  }
  const contourA = a.customContour;
  const contourB = b.customContour;
  if ((contourA?.length ?? 0) !== (contourB?.length ?? 0)) return false;
  if (contourA && contourB) {
    for (let i = 0; i < contourA.length; i++) {
      if (
        Math.abs(contourA[i].x - contourB[i].x) > 1e-6 ||
        Math.abs(contourA[i].y - contourB[i].y) > 1e-6
      ) {
        return false;
      }
    }
  }
  const pathsA = a.customPaths;
  const pathsB = b.customPaths;
  if ((pathsA?.length ?? 0) !== (pathsB?.length ?? 0)) return false;
  if (pathsA && pathsB) {
    for (let i = 0; i < pathsA.length; i++) {
      const pa = pathsA[i];
      const pb = pathsB[i];
      if (pa.id !== pb.id || pa.closed !== pb.closed) return false;
      if (pa.nodes.length !== pb.nodes.length) return false;
      for (let j = 0; j < pa.nodes.length; j++) {
        const na = pa.nodes[j];
        const nb = pb.nodes[j];
        if (
          na.smooth !== nb.smooth ||
          Math.abs(na.x - nb.x) > 1e-6 ||
          Math.abs(na.y - nb.y) > 1e-6 ||
          Math.abs(na.inX - nb.inX) > 1e-6 ||
          Math.abs(na.inY - nb.inY) > 1e-6 ||
          Math.abs(na.outX - nb.outX) > 1e-6 ||
          Math.abs(na.outY - nb.outY) > 1e-6
        ) {
          return false;
        }
      }
    }
  }
  return true;
}

function getEditablePaths(pattern: PatternGrid): SplinePath[] {
  if (pattern.customPaths && pattern.customPaths.length > 0) {
    return pattern.customPaths;
  }
  if (pattern.customContour && pattern.customContour.length >= 3) {
    return [fitFreehandToSplinePath(pattern.customContour, true)];
  }
  return [];
}

function traceSplinePath(
  ctx: CanvasRenderingContext2D,
  path: SplinePath,
  originX: number,
  originY: number,
  cellSize: number,
): void {
  const nodes = path.nodes;
  if (nodes.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(originX + nodes[0].x * cellSize, originY + nodes[0].y * cellSize);
  const segCount = path.closed ? nodes.length : nodes.length - 1;
  for (let i = 0; i < segCount; i++) {
    const a = nodes[i];
    const b = nodes[(i + 1) % nodes.length];
    ctx.bezierCurveTo(
      originX + (a.x + a.outX) * cellSize,
      originY + (a.y + a.outY) * cellSize,
      originX + (b.x + b.inX) * cellSize,
      originY + (b.y + b.inY) * cellSize,
      originX + b.x * cellSize,
      originY + b.y * cellSize,
    );
  }
  if (path.closed) {
    ctx.closePath();
  }
}

function computeDraftSpan(pts: ContourPoint[]): number {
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
  return Math.hypot(maxX - minX, maxY - minY);
}

export const PatternEditorCanvas: React.FC<PatternEditorCanvasProps> = ({
  pattern,
  palette,
  selectedColorIndex,
  activeTool,
  onToolChange,
  onSelectColor,
  onPreviewPattern,
  onCommitPattern,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  lang,
  editMode,
  onEditModeChange,
  templateShape,
  silhouetteMarginCells,
  onResetSilhouette,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [showSymbols, setShowSymbols] = useState(true);
  const [showXStitch, setShowXStitch] = useState(true);
  const [showMajorGrid, setShowMajorGrid] = useState(true);

  const [cellSize, setCellSize] = useState(22);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [canvasSize, setCanvasSize] = useState({ width: 600, height: 500 });
  const [hoverCell, setHoverCell] = useState<{ col: number; row: number } | null>(
    null,
  );
  const [spacePressed, setSpacePressed] = useState(false);
  const [freehandDraft, setFreehandDraft] = useState<ContourPoint[]>([]);
  const [selectedPathIds, setSelectedPathIds] = useState<string[]>([]);
  const [selectedNode, setSelectedNode] = useState<{
    pathId: string;
    nodeIndex: number;
  } | null>(null);

  const hasAutoFittedRef = useRef(false);
  const isPanningRef = useRef(false);
  const panLastPosRef = useRef({ x: 0, y: 0 });
  const isDrawingRef = useRef(false);
  const silhouetteStrokeActionRef = useRef<'add' | 'cut'>('add');
  const strokeStartPatternRef = useRef<PatternGrid | null>(null);
  const workingPatternRef = useRef<PatternGrid | null>(null);
  const lastCellRef = useRef<{ col: number; row: number } | null>(null);
  const freehandDraftRef = useRef<ContourPoint[] | null>(null);
  const splineDragRef = useRef<
    | {
        kind: 'handle';
        startPattern: PatternGrid;
        basePaths: SplinePath[];
        pathId: string;
        nodeIndex: number;
        handle: 'in' | 'out';
      }
    | {
        kind: 'node';
        startPattern: PatternGrid;
        basePaths: SplinePath[];
        pathId: string;
        nodeIndex: number;
        startGridPt: ContourPoint;
        origNodeX: number;
        origNodeY: number;
        dirtyOnStart?: boolean;
      }
    | {
        kind: 'translate';
        startPattern: PatternGrid;
        basePaths: SplinePath[];
        targetPathIds: string[];
        startGridPt: ContourPoint;
      }
    | null
  >(null);
  const lastNodeClickRef = useRef<{
    pathId: string;
    nodeIndex: number;
    time: number;
  } | null>(null);

  const editablePaths = useMemo(() => getEditablePaths(pattern), [pattern]);
  const selectedPathSet = useMemo(() => new Set(selectedPathIds), [selectedPathIds]);

  const effectiveMargin = templateShape === 'contour' ? silhouetteMarginCells : 0;
  const effectiveSilhouette = useMemo(
    () => computeEffectiveSilhouetteCells(pattern, effectiveMargin),
    [pattern, effectiveMargin],
  );
  const manualEditsPresent = useMemo(
    () =>
      hasManualSilhouetteEdits(pattern) ||
      Boolean(pattern.customContour && pattern.customContour.length >= 3) ||
      Boolean(pattern.customPaths && pattern.customPaths.length > 0),
    [pattern],
  );

  // Prune stale spline/node selection on Undo/Redo/Reset
  useEffect(() => {
    const validIds = new Set(editablePaths.map((p) => p.id));
    setSelectedPathIds((prev) => {
      const next = prev.filter((id) => validIds.has(id));
      return next.length === prev.length ? prev : next;
    });
    setSelectedNode((prev) => {
      if (!prev) return null;
      const path = editablePaths.find((p) => p.id === prev.pathId);
      if (!path || prev.nodeIndex < 0 || prev.nodeIndex >= path.nodes.length) {
        return null;
      }
      return prev;
    });
  }, [editablePaths]);

  // Clear customPaths / customContour cleanly when switching to cell-based silhouette tools
  useEffect(() => {
    if (
      editMode === 'silhouette' &&
      (activeTool === 'pencil' || activeTool === 'eraser' || activeTool === 'fill') &&
      ((pattern.customPaths && pattern.customPaths.length > 0) ||
        (pattern.customContour && pattern.customContour.length >= 3))
    ) {
      onCommitPattern(
        {
          ...pattern,
          customPaths: undefined,
          customContour: undefined,
        },
        pattern,
      );
    }
  }, [editMode, activeTool, pattern, onCommitPattern]);

  const commitSplinePaths = useCallback(
    (nextPaths: SplinePath[], basePattern: PatternGrid = pattern) => {
      onCommitPattern(
        {
          ...basePattern,
          customPaths: nextPaths.length > 0 ? nextPaths : undefined,
          customContour: undefined,
          silhouetteMask: undefined,
        },
        basePattern,
      );
    },
    [pattern, onCommitPattern],
  );

  const handleDeleteSelected = useCallback(() => {
    if (editMode !== 'silhouette' || editablePaths.length === 0) return;

    if (selectedNode) {
      const targetPath = editablePaths.find((p) => p.id === selectedNode.pathId);
      if (!targetPath) return;
      const updated = deleteSplineNode(targetPath, selectedNode.nodeIndex);
      const nextPaths =
        updated.nodes.length < 2
          ? editablePaths.filter((p) => p.id !== targetPath.id)
          : editablePaths.map((p) => (p.id === targetPath.id ? updated : p));
      setSelectedNode(null);
      if (updated.nodes.length < 2) {
        setSelectedPathIds((prev) => prev.filter((id) => id !== targetPath.id));
      }
      commitSplinePaths(nextPaths);
      return;
    }

    if (selectedPathIds.length > 0) {
      const removeSet = new Set(selectedPathIds);
      const nextPaths = editablePaths.filter((p) => !removeSet.has(p.id));
      setSelectedPathIds([]);
      setSelectedNode(null);
      commitSplinePaths(nextPaths);
    }
  }, [editMode, editablePaths, selectedNode, selectedPathIds, commitSplinePaths]);

  const tr = (key: string, fallback: string): string => {
    const val = t(lang, key);
    return val === key ? fallback : val;
  };

  const fitView = useCallback(
    (w = canvasSize.width, h = canvasSize.height) => {
      const padding = 72;
      const availW = Math.max(120, w - padding);
      const availH = Math.max(120, h - padding);
      const fitCell = Math.floor(
        Math.min(availW / Math.max(1, pattern.width), availH / Math.max(1, pattern.height)),
      );
      setCellSize(Math.max(8, Math.min(44, fitCell)));
      setPan({ x: 0, y: 0 });
    },
    [canvasSize.width, canvasSize.height, pattern.width, pattern.height],
  );

  // Track container resize
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(1, Math.floor(entry.contentRect.width));
        const h = Math.max(1, Math.floor(entry.contentRect.height));
        setCanvasSize({ width: w, height: h });
        if (!hasAutoFittedRef.current) {
          hasAutoFittedRef.current = true;
          const padding = 72;
          const fitCell = Math.floor(
            Math.min(
              Math.max(120, w - padding) / Math.max(1, pattern.width),
              Math.max(120, h - padding) / Math.max(1, pattern.height),
            ),
          );
          setCellSize(Math.max(8, Math.min(44, fitCell)));
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [pattern.width, pattern.height]);

  // Spacebar pan & Delete/Backspace spline key listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.code === 'Space') {
        setSpacePressed(true);
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        editMode === 'silhouette' &&
        (selectedNode !== null || selectedPathIds.length > 0)
      ) {
        e.preventDefault();
        handleDeleteSelected();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [editMode, selectedNode, selectedPathIds, handleDeleteSelected]);

  const getGridOrigin = useCallback(() => {
    const gridW = pattern.width * cellSize;
    const gridH = pattern.height * cellSize;
    return {
      x: Math.round((canvasSize.width - gridW) / 2 + pan.x),
      y: Math.round((canvasSize.height - gridH) / 2 + pan.y) + 6,
    };
  }, [canvasSize.width, canvasSize.height, pattern.width, pattern.height, cellSize, pan]);

  const clientToCell = useCallback(
    (clientX: number, clientY: number): { col: number; row: number } | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const origin = getGridOrigin();
      const col = Math.floor((x - origin.x) / cellSize);
      const row = Math.floor((y - origin.y) / cellSize);
      if (col < 0 || col >= pattern.width || row < 0 || row >= pattern.height) {
        return null;
      }
      return { col, row };
    },
    [getGridOrigin, cellSize, pattern.width, pattern.height],
  );

  const clientToGridFloat = useCallback(
    (clientX: number, clientY: number): ContourPoint => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const origin = getGridOrigin();
      const gx = (x - origin.x) / cellSize;
      const gy = (y - origin.y) / cellSize;
      return {
        x: Math.max(-8, Math.min(pattern.width + 8, gx)),
        y: Math.max(-8, Math.min(pattern.height + 8, gy)),
      };
    },
    [getGridOrigin, cellSize, pattern.width, pattern.height],
  );

  // High-DPI Canvas Render
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { width: viewW, height: viewH } = canvasSize;

    canvas.width = Math.max(1, Math.floor(viewW * dpr));
    canvas.height = Math.max(1, Math.floor(viewH * dpr));

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Background
    ctx.fillStyle = '#090e1a';
    ctx.fillRect(0, 0, viewW, viewH);

    // Subtle background dot pattern
    ctx.fillStyle = 'rgba(148, 163, 184, 0.08)';
    const bgStep = 24;
    for (let gx = (pan.x % bgStep + bgStep) % bgStep; gx < viewW; gx += bgStep) {
      for (let gy = (pan.y % bgStep + bgStep) % bgStep; gy < viewH; gy += bgStep) {
        ctx.fillRect(gx, gy, 1, 1);
      }
    }

    const origin = getGridOrigin();
    const gridW = pattern.width * cellSize;
    const gridH = pattern.height * cellSize;
    const hasCustomPaths = templateShape === 'contour' && editablePaths.length > 0;

    // Plate backing rectangle
    ctx.fillStyle = '#111827';
    ctx.fillRect(origin.x, origin.y, gridW, gridH);

    // Cells
    for (let row = 0; row < pattern.height; row++) {
      const cy = origin.y + row * cellSize;
      for (let col = 0; col < pattern.width; col++) {
        const cx = origin.x + col * cellSize;
        const idx = pattern.cells[row * pattern.width + col];

        // Subtle checkerboard for empty canvas cells
        const isAlt = (row + col) % 2 === 0;
        ctx.fillStyle = isAlt ? '#131c2e' : '#0f172a';
        ctx.fillRect(cx, cy, cellSize, cellSize);

        if (idx >= 0 && palette[idx]) {
          const entry = palette[idx];
          const hex = entry.dmc.hex;

          if (showXStitch) {
            // Soft tinted cell backing
            ctx.fillStyle = hex;
            ctx.globalAlpha = 0.22;
            ctx.fillRect(cx + 0.5, cy + 0.5, cellSize - 1, cellSize - 1);
            ctx.globalAlpha = 1;

            // Crossed X-Stitch threads connecting the 4 corner holes
            const pad = cellSize * 0.08;
            const lw = Math.max(1.4, cellSize * 0.19);
            ctx.strokeStyle = hex;
            ctx.lineWidth = lw;
            ctx.lineCap = 'round';

            ctx.beginPath();
            ctx.moveTo(cx + pad, cy + pad);
            ctx.lineTo(cx + cellSize - pad, cy + cellSize - pad);
            ctx.moveTo(cx + cellSize - pad, cy + pad);
            ctx.lineTo(cx + pad, cy + cellSize - pad);
            ctx.stroke();

            // Subtle thread highlight for depth
            if (cellSize >= 14) {
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
              ctx.lineWidth = Math.max(0.75, lw * 0.26);
              ctx.beginPath();
              ctx.moveTo(cx + cellSize - pad, cy + pad);
              ctx.lineTo(cx + pad, cy + cellSize - pad);
              ctx.stroke();
            }
          } else {
            ctx.fillStyle = hex;
            ctx.fillRect(cx, cy, cellSize, cellSize);
          }

          // Contrast symbol overlay
          if (showSymbols && cellSize >= 12) {
            const sym = getSymbolForIndex(entry.symbolIndex);
            const fontSize = Math.max(8, Math.floor(cellSize * 0.46));
            ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';

            if (showXStitch) {
              // Crisp dark halo for readability over X-threads
              ctx.lineWidth = 2.5;
              ctx.strokeStyle = 'rgba(2, 6, 23, 0.85)';
              ctx.strokeText(sym, cx + cellSize / 2, cy + cellSize / 2 + 0.5);
              ctx.fillStyle = '#f8fafc';
              ctx.fillText(sym, cx + cellSize / 2, cy + cellSize / 2 + 0.5);
            } else {
              ctx.fillStyle = getContrastColor(hex);
              ctx.fillText(sym, cx + cellSize / 2, cy + cellSize / 2 + 0.5);
            }
          }
        }

        if (editMode === 'silhouette' && !hasCustomPaths) {
          const cellIndex = row * pattern.width + col;
          const inSil = effectiveSilhouette[cellIndex];
          const manualVal = pattern.silhouetteMask?.[cellIndex] ?? 0;

          if (!inSil) {
            ctx.fillStyle = 'rgba(2, 6, 23, 0.50)';
            ctx.fillRect(cx, cy, cellSize, cellSize);
          } else if (manualVal === 1) {
            ctx.fillStyle = 'rgba(16, 185, 129, 0.36)';
            ctx.fillRect(cx, cy, cellSize, cellSize);

            // Subtle diagonal hatch line for manually added cells
            ctx.strokeStyle = 'rgba(167, 243, 208, 0.45)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(cx + 2, cy + cellSize - 2);
            ctx.lineTo(cx + cellSize - 2, cy + 2);
            ctx.stroke();
          } else {
            ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
            ctx.fillRect(cx, cy, cellSize, cellSize);
          }
        }
      }
    }

    // Minor grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 0; c <= pattern.width; c++) {
      const x = origin.x + c * cellSize + 0.5;
      ctx.moveTo(x, origin.y);
      ctx.lineTo(x, origin.y + gridH);
    }
    for (let r = 0; r <= pattern.height; r++) {
      const y = origin.y + r * cellSize + 0.5;
      ctx.moveTo(origin.x, y);
      ctx.lineTo(origin.x + gridW, y);
    }
    ctx.stroke();

    // Bold 10x10 Major Grid lines
    if (showMajorGrid) {
      ctx.strokeStyle = 'rgba(99, 102, 241, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let c = 0; c <= pattern.width; c += 10) {
        const x = origin.x + c * cellSize + 0.5;
        ctx.moveTo(x, origin.y);
        ctx.lineTo(x, origin.y + gridH);
      }
      for (let r = 0; r <= pattern.height; r += 10) {
        const y = origin.y + r * cellSize + 0.5;
        ctx.moveTo(origin.x, y);
        ctx.lineTo(origin.x + gridW, y);
      }
      ctx.stroke();
    }

    // Outer frame border
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(origin.x, origin.y, gridW, gridH);

    // Silhouette perimeter outline or multi-path cubic Bezier splines
    if (hasCustomPaths) {
      ctx.save();
      if (editMode === 'silhouette') {
        // Dim veil covering the whole canvas EXCEPT the interior of closed custom loops
        const closedLoops = getEffectiveCustomLoops(pattern).filter(
          (loop) => loop.length >= 3,
        );
        if (closedLoops.length > 0) {
          ctx.beginPath();
          ctx.rect(0, 0, viewW, viewH);
          for (const loop of closedLoops) {
            ctx.moveTo(origin.x + loop[0].x * cellSize, origin.y + loop[0].y * cellSize);
            for (let i = 1; i < loop.length; i++) {
              ctx.lineTo(
                origin.x + loop[i].x * cellSize,
                origin.y + loop[i].y * cellSize,
              );
            }
            ctx.closePath();
          }
          ctx.fillStyle = 'rgba(2, 6, 23, 0.56)';
          ctx.fill('evenodd');
        }

        // Draw every SplinePath with native cubic Bezier curves
        for (const path of editablePaths) {
          if (path.nodes.length < 2) continue;
          const isSelected = selectedPathSet.has(path.id);

          traceSplinePath(ctx, path, origin.x, origin.y, cellSize);
          ctx.strokeStyle = isSelected ? '#10b981' : '#0d9488';
          ctx.lineWidth = isSelected ? 2.5 : 1.8;
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.setLineDash(!isSelected && !path.closed ? [5, 4] : []);
          ctx.stroke();

          // Distinct amber/cyan endpoint rings on open paths so seam welding is obvious
          if (!path.closed) {
            ctx.setLineDash([]);
            const firstNode = path.nodes[0];
            const lastNode = path.nodes[path.nodes.length - 1];
            const endpoints: Array<{ x: number; y: number; color: string }> = [
              {
                x: origin.x + firstNode.x * cellSize,
                y: origin.y + firstNode.y * cellSize,
                color: '#f59e0b',
              },
              {
                x: origin.x + lastNode.x * cellSize,
                y: origin.y + lastNode.y * cellSize,
                color: '#22d3ee',
              },
            ];
            for (const ep of endpoints) {
              ctx.beginPath();
              ctx.arc(ep.x, ep.y, 6, 0, Math.PI * 2);
              ctx.strokeStyle = ep.color;
              ctx.lineWidth = 2;
              ctx.stroke();
            }
          }
        }

        // Draw handles and anchor nodes on selected path(s)
        ctx.setLineDash([]);
        for (const path of editablePaths) {
          if (!selectedPathSet.has(path.id)) continue;
          const showAllHandles = path.nodes.length <= 20;

          // Cyan handle stems and knobs
          for (let i = 0; i < path.nodes.length; i++) {
            const isActiveNode =
              selectedNode?.pathId === path.id && selectedNode.nodeIndex === i;
            if (!showAllHandles && !isActiveNode) continue;

            const node = path.nodes[i];
            const nx = origin.x + node.x * cellSize;
            const ny = origin.y + node.y * cellSize;

            const handles: Array<{ rx: number; ry: number }> = [
              { rx: node.inX, ry: node.inY },
              { rx: node.outX, ry: node.outY },
            ];
            for (const h of handles) {
              if (Math.hypot(h.rx, h.ry) * cellSize < 2) continue;
              const hx = origin.x + (node.x + h.rx) * cellSize;
              const hy = origin.y + (node.y + h.ry) * cellSize;

              ctx.beginPath();
              ctx.moveTo(nx, ny);
              ctx.lineTo(hx, hy);
              ctx.strokeStyle = '#38bdf8';
              ctx.lineWidth = 1.25;
              ctx.stroke();

              ctx.beginPath();
              ctx.arc(hx, hy, 4, 0, Math.PI * 2);
              ctx.fillStyle = '#0f172a';
              ctx.fill();
              ctx.strokeStyle = '#38bdf8';
              ctx.lineWidth = 1.5;
              ctx.stroke();
            }
          }

          // White anchor circles (smooth) or rotated diamond squares (corner)
          for (let i = 0; i < path.nodes.length; i++) {
            const node = path.nodes[i];
            const nx = origin.x + node.x * cellSize;
            const ny = origin.y + node.y * cellSize;
            const isActiveNode =
              selectedNode?.pathId === path.id && selectedNode.nodeIndex === i;

            if (isActiveNode) {
              ctx.beginPath();
              ctx.arc(nx, ny, 7.5, 0, Math.PI * 2);
              ctx.strokeStyle = node.smooth ? '#818cf8' : '#f59e0b';
              ctx.lineWidth = 1.8;
              ctx.stroke();
            }

            if (node.smooth) {
              ctx.beginPath();
              ctx.arc(nx, ny, isActiveNode ? 4.5 : 3.5, 0, Math.PI * 2);
              ctx.fillStyle = '#ffffff';
              ctx.fill();
              ctx.strokeStyle = isActiveNode ? '#6366f1' : '#0f172a';
              ctx.lineWidth = isActiveNode ? 2 : 1.5;
              ctx.stroke();
            } else {
              const s = isActiveNode ? 5 : 4;
              ctx.beginPath();
              ctx.moveTo(nx, ny - s);
              ctx.lineTo(nx + s, ny);
              ctx.lineTo(nx, ny + s);
              ctx.lineTo(nx - s, ny);
              ctx.closePath();
              ctx.fillStyle = '#ffffff';
              ctx.fill();
              ctx.strokeStyle = isActiveNode ? '#f59e0b' : '#0f172a';
              ctx.lineWidth = isActiveNode ? 2 : 1.5;
              ctx.stroke();
            }
          }
        }
      } else if (editMode === 'stitches') {
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.65)';
        ctx.lineWidth = 1.6;
        ctx.lineJoin = 'round';
        ctx.setLineDash([5, 4]);
        for (const path of editablePaths) {
          if (path.nodes.length < 2) continue;
          traceSplinePath(ctx, path, origin.x, origin.y, cellSize);
          ctx.stroke();
        }
      }
      ctx.restore();
    } else if (
      editMode === 'silhouette' ||
      (editMode === 'stitches' && templateShape === 'contour')
    ) {
      ctx.save();
      ctx.beginPath();
      const w = pattern.width;
      const h = pattern.height;
      for (let row = 0; row < h; row++) {
        const cy = origin.y + row * cellSize;
        for (let col = 0; col < w; col++) {
          if (!effectiveSilhouette[row * w + col]) continue;
          const cx = origin.x + col * cellSize;
          if (row === 0 || !effectiveSilhouette[(row - 1) * w + col]) {
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx + cellSize, cy);
          }
          if (row === h - 1 || !effectiveSilhouette[(row + 1) * w + col]) {
            ctx.moveTo(cx, cy + cellSize);
            ctx.lineTo(cx + cellSize, cy + cellSize);
          }
          if (col === 0 || !effectiveSilhouette[row * w + (col - 1)]) {
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx, cy + cellSize);
          }
          if (col === w - 1 || !effectiveSilhouette[row * w + (col + 1)]) {
            ctx.moveTo(cx + cellSize, cy);
            ctx.lineTo(cx + cellSize, cy + cellSize);
          }
        }
      }
      if (editMode === 'silhouette') {
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2;
        ctx.setLineDash([]);
      } else {
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Corner needle-holes at every grid intersection (4-corner cross-stitch topology)
    if (cellSize >= 12) {
      const holeR = Math.max(1.1, Math.min(3.2, cellSize * 0.085));
      ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let hr = 0; hr <= pattern.height; hr++) {
        const hy = origin.y + hr * cellSize;
        for (let hc = 0; hc <= pattern.width; hc++) {
          const hx = origin.x + hc * cellSize;
          ctx.moveTo(hx + holeR, hy);
          ctx.arc(hx, hy, holeR, 0, Math.PI * 2);
        }
      }
      ctx.fill();
      ctx.stroke();
    }

    // Center-axis ticks (top, bottom, left, right)
    const midX = origin.x + gridW / 2;
    const midY = origin.y + gridH / 2;
    ctx.fillStyle = '#10b981';
    // Top center triangle
    ctx.beginPath();
    ctx.moveTo(midX, origin.y - 1);
    ctx.lineTo(midX - 4, origin.y - 7);
    ctx.lineTo(midX + 4, origin.y - 7);
    ctx.closePath();
    ctx.fill();
    // Left center triangle
    ctx.beginPath();
    ctx.moveTo(origin.x - 1, midY);
    ctx.lineTo(origin.x - 7, midY - 4);
    ctx.lineTo(origin.x - 7, midY + 4);
    ctx.closePath();
    ctx.fill();

    // Coordinate rulers (numbers every 1st on high zoom, else every 5th)
    const step = cellSize >= 28 ? 1 : cellSize >= 12 ? 5 : 10;
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';

    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    for (let c = 0; c < pattern.width; c++) {
      const colNum = c + 1;
      if (colNum === 1 || colNum % step === 0) {
        ctx.fillText(
          String(colNum),
          origin.x + (c + 0.5) * cellSize,
          origin.y - 8,
        );
      }
    }

    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let r = 0; r < pattern.height; r++) {
      const rowNum = r + 1;
      if (rowNum === 1 || rowNum % step === 0) {
        ctx.fillText(
          String(rowNum),
          origin.x - 9,
          origin.y + (r + 0.5) * cellSize,
        );
      }
    }

    // Hover highlight (only for cell-based tools)
    if (
      hoverCell &&
      freehandDraft.length === 0 &&
      !(editMode === 'silhouette' && activeTool === 'spline-edit')
    ) {
      const hx = origin.x + hoverCell.col * cellSize;
      const hy = origin.y + hoverCell.row * cellSize;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.strokeRect(hx + 1, hy + 1, Math.max(2, cellSize - 2), Math.max(2, cellSize - 2));
    }

    // Live freehand silhouette drawing overlay
    if (freehandDraft.length >= 1) {
      ctx.save();
      const first = freehandDraft[0];
      const fx = origin.x + first.x * cellSize;
      const fy = origin.y + first.y * cellSize;
      const last = freehandDraft[freehandDraft.length - 1];
      const isNearStart =
        freehandDraft.length >= 3 &&
        Math.hypot(last.x - first.x, last.y - first.y) <= 2.5;

      if (freehandDraft.length >= 2) {
        if (isNearStart) {
          ctx.beginPath();
          ctx.moveTo(fx, fy);
          for (let i = 1; i < freehandDraft.length; i++) {
            ctx.lineTo(
              origin.x + freehandDraft[i].x * cellSize,
              origin.y + freehandDraft[i].y * cellSize,
            );
          }
          ctx.closePath();
          ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
          ctx.fill();
        }

        ctx.beginPath();
        ctx.moveTo(fx, fy);
        for (let i = 1; i < freehandDraft.length; i++) {
          ctx.lineTo(
            origin.x + freehandDraft[i].x * cellSize,
            origin.y + freehandDraft[i].y * cellSize,
          );
        }
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowColor = 'rgba(52, 211, 153, 0.55)';
        ctx.shadowBlur = 8;
        ctx.stroke();

        if (isNearStart) {
          ctx.save();
          ctx.shadowBlur = 0;
          ctx.beginPath();
          ctx.moveTo(origin.x + last.x * cellSize, origin.y + last.y * cellSize);
          ctx.lineTo(fx, fy);
          ctx.strokeStyle = 'rgba(52, 211, 153, 0.75)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([5, 4]);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Start-point ring
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(fx, fy, isNearStart ? 6.5 : 5, 0, Math.PI * 2);
      ctx.fillStyle = isNearStart ? '#10b981' : '#0f172a';
      ctx.fill();
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.restore();
    }

    ctx.restore();
  }, [
    canvasSize,
    pattern,
    palette,
    cellSize,
    pan,
    getGridOrigin,
    showSymbols,
    showXStitch,
    showMajorGrid,
    hoverCell,
    editMode,
    templateShape,
    effectiveSilhouette,
    freehandDraft,
    editablePaths,
    selectedPathSet,
    selectedNode,
    activeTool,
  ]);

  const paintLineOnWorking = (
    from: { col: number; row: number },
    to: { col: number; row: number },
    paintValue: number,
  ) => {
    const working = workingPatternRef.current;
    if (!working) return;
    let x0 = from.col;
    let y0 = from.row;
    const x1 = to.col;
    const y1 = to.row;
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;

    let changed = false;
    while (true) {
      const idx = y0 * working.width + x0;
      if (working.cells[idx] !== paintValue) {
        working.cells[idx] = paintValue;
        changed = true;
      }
      if (paintValue >= 0 && working.silhouetteMask?.[idx] === -1) {
        working.silhouetteMask[idx] = 0;
        changed = true;
      }
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        x0 += sx;
      }
      if (e2 < dx) {
        err += dx;
        y0 += sy;
      }
    }

    if (changed) {
      onPreviewPattern({
        ...working,
        cells: working.cells.slice(),
        silhouetteMask: working.silhouetteMask?.slice(),
      });
    }
  };

  const paintSilhouetteLineOnWorking = (
    from: { col: number; row: number },
    to: { col: number; row: number },
    action: 'add' | 'cut',
  ) => {
    const working = workingPatternRef.current;
    if (!working || !working.silhouetteMask) return;
    let x0 = from.col;
    let y0 = from.row;
    const x1 = to.col;
    const y1 = to.row;
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;

    let changed = false;
    while (true) {
      const idx = y0 * working.width + x0;
      if (action === 'add') {
        if (working.silhouetteMask[idx] !== 1) {
          working.silhouetteMask[idx] = 1;
          changed = true;
        }
      } else {
        if (working.silhouetteMask[idx] !== -1 || working.cells[idx] !== -1) {
          working.silhouetteMask[idx] = -1;
          working.cells[idx] = -1;
          changed = true;
        }
      }
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        x0 += sx;
      }
      if (e2 < dx) {
        err += dx;
        y0 += sy;
      }
    }

    if (changed) {
      onPreviewPattern({
        ...working,
        cells: working.cells.slice(),
        silhouetteMask: working.silhouetteMask.slice(),
        customContour: undefined,
        customPaths: undefined,
      });
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);

    // Middle-click or Space + drag -> Pan
    if (e.button === 1 || (e.button === 0 && spacePressed)) {
      isPanningRef.current = true;
      panLastPosRef.current = { x: e.clientX, y: e.clientY };
      return;
    }

    if (
      editMode === 'silhouette' &&
      (activeTool === 'freehand' || activeTool === 'spline-edit')
    ) {
      const canvas = canvasRef.current;
      const rect = canvas?.getBoundingClientRect();
      if (!rect) return;
      const screenX = e.clientX - rect.left;
      const screenY = e.clientY - rect.top;
      const origin = getGridOrigin();
      const gridPt = clientToGridFloat(e.clientX, e.clientY);

      // Prioritize selected paths first, then reverse draw order
      const orderedPaths = [
        ...editablePaths.filter((p) => selectedPathSet.has(p.id)).reverse(),
        ...editablePaths.filter((p) => !selectedPathSet.has(p.id)).reverse(),
      ];

      // 1. Hit-test handle knobs (left-click only)
      if (e.button === 0) {
        for (const path of orderedPaths) {
          if (!selectedPathSet.has(path.id)) continue;
          const showAllHandles = path.nodes.length <= 20;
          for (let i = 0; i < path.nodes.length; i++) {
            const isActiveNode =
              selectedNode?.pathId === path.id && selectedNode.nodeIndex === i;
            if (!showAllHandles && !isActiveNode) continue;
            const node = path.nodes[i];
            const handles: Array<{ which: 'in' | 'out'; rx: number; ry: number }> = [
              { which: 'in', rx: node.inX, ry: node.inY },
              { which: 'out', rx: node.outX, ry: node.outY },
            ];
            for (const h of handles) {
              if (Math.hypot(h.rx, h.ry) * cellSize < 2) continue;
              const hx = origin.x + (node.x + h.rx) * cellSize;
              const hy = origin.y + (node.y + h.ry) * cellSize;
              if (Math.hypot(screenX - hx, screenY - hy) <= 9) {
                setSelectedPathIds((prev) =>
                  prev.includes(path.id) ? prev : [path.id],
                );
                setSelectedNode({ pathId: path.id, nodeIndex: i });
                strokeStartPatternRef.current = pattern;
                workingPatternRef.current = null;
                splineDragRef.current = {
                  kind: 'handle',
                  startPattern: pattern,
                  basePaths: cloneSplinePaths(editablePaths),
                  pathId: path.id,
                  nodeIndex: i,
                  handle: h.which,
                };
                return;
              }
            }
          }
        }
      }

      // 2. Hit-test anchor nodes
      if (e.button === 0 || e.button === 2) {
        for (const path of orderedPaths) {
          for (let i = 0; i < path.nodes.length; i++) {
            const node = path.nodes[i];
            const nx = origin.x + node.x * cellSize;
            const ny = origin.y + node.y * cellSize;
            if (Math.hypot(screenX - nx, screenY - ny) <= 9) {
              if (e.button === 2) {
                const updated = deleteSplineNode(path, i);
                const nextPaths =
                  updated.nodes.length < 2
                    ? editablePaths.filter((p) => p.id !== path.id)
                    : editablePaths.map((p) => (p.id === path.id ? updated : p));
                setSelectedNode(null);
                if (updated.nodes.length < 2) {
                  setSelectedPathIds((prev) => prev.filter((id) => id !== path.id));
                }
                commitSplinePaths(nextPaths);
                return;
              }

              // Double-click anchor node -> toggle smooth/corner
              const now = Date.now();
              const prevClick = lastNodeClickRef.current;
              if (
                prevClick &&
                now - prevClick.time < 320 &&
                prevClick.pathId === path.id &&
                prevClick.nodeIndex === i
              ) {
                lastNodeClickRef.current = null;
                const toggled = toggleSplineNodeSmooth(path, i);
                const nextPaths = editablePaths.map((p) =>
                  p.id === path.id ? toggled : p,
                );
                setSelectedPathIds((prev) =>
                  prev.includes(path.id) ? prev : [path.id],
                );
                setSelectedNode({ pathId: path.id, nodeIndex: i });
                commitSplinePaths(nextPaths);
                return;
              }
              lastNodeClickRef.current = { pathId: path.id, nodeIndex: i, time: now };

              setSelectedPathIds((prev) =>
                prev.includes(path.id) ? prev : [path.id],
              );
              setSelectedNode({ pathId: path.id, nodeIndex: i });
              strokeStartPatternRef.current = pattern;
              workingPatternRef.current = null;
              splineDragRef.current = {
                kind: 'node',
                startPattern: pattern,
                basePaths: cloneSplinePaths(editablePaths),
                pathId: path.id,
                nodeIndex: i,
                startGridPt: gridPt,
                origNodeX: node.x,
                origNodeY: node.y,
              };
              return;
            }
          }
        }
      }

      if (e.button !== 0) return;

      // 3. In spline-edit mode: insert on curve, select/translate closed path, or clear selection
      if (activeTool === 'spline-edit') {
        for (const path of orderedPaths) {
          const hit = findClosestPointOnSpline(path, gridPt.x, gridPt.y);
          if (hit && hit.dist * cellSize <= 8) {
            if (e.shiftKey) {
              setSelectedPathIds((prev) =>
                prev.includes(path.id)
                  ? prev.filter((id) => id !== path.id)
                  : [...prev, path.id],
              );
              setSelectedNode(null);
              return;
            }
            const { path: insertedPath, insertedIndex } = insertSplineNode(
              path,
              hit.segIndex,
              hit.t,
            );
            const nextPaths = editablePaths.map((p) =>
              p.id === path.id ? insertedPath : p,
            );
            const insertedNode = insertedPath.nodes[insertedIndex];
            const nextPattern: PatternGrid = {
              ...pattern,
              customPaths: nextPaths,
              customContour: undefined,
              silhouetteMask: undefined,
            };
            setSelectedPathIds([path.id]);
            setSelectedNode({ pathId: path.id, nodeIndex: insertedIndex });
            strokeStartPatternRef.current = pattern;
            workingPatternRef.current = nextPattern;
            onPreviewPattern(nextPattern);
            splineDragRef.current = {
              kind: 'node',
              startPattern: pattern,
              basePaths: nextPaths,
              pathId: path.id,
              nodeIndex: insertedIndex,
              startGridPt: gridPt,
              origNodeX: insertedNode.x,
              origNodeY: insertedNode.y,
              dirtyOnStart: true,
            };
            return;
          }
        }

        // Click inside a closed path -> select & translate
        for (const path of orderedPaths) {
          if (!path.closed || path.nodes.length < 3) continue;
          const poly = sampleSplinePath(path, 12);
          if (isPointInsidePolygon(gridPt.x, gridPt.y, poly)) {
            if (e.shiftKey) {
              setSelectedPathIds((prev) =>
                prev.includes(path.id)
                  ? prev.filter((id) => id !== path.id)
                  : [...prev, path.id],
              );
              setSelectedNode(null);
              return;
            }
            const targetIds = selectedPathSet.has(path.id)
              ? selectedPathIds
              : [path.id];
            setSelectedPathIds(targetIds);
            setSelectedNode(null);
            strokeStartPatternRef.current = pattern;
            workingPatternRef.current = null;
            splineDragRef.current = {
              kind: 'translate',
              startPattern: pattern,
              basePaths: cloneSplinePaths(editablePaths),
              targetPathIds: targetIds,
              startGridPt: gridPt,
            };
            return;
          }
        }

        setSelectedPathIds([]);
        setSelectedNode(null);
        return;
      }

      // 4. In freehand mode: draw a new stroke that appends to customPaths on release
      freehandDraftRef.current = [gridPt];
      setFreehandDraft([gridPt]);
      return;
    }

    const cell = clientToCell(e.clientX, e.clientY);
    if (!cell) return;

    if (editMode === 'silhouette') {
      if (e.button !== 0 && e.button !== 2) return;

      if (e.button === 0 && activeTool === 'fill') {
        const idx = cell.row * pattern.width + cell.col;
        const targetVal = effectiveSilhouette[idx] ? -1 : 1;
        const filled = floodFillSilhouette(
          pattern,
          cell.col,
          cell.row,
          effectiveMargin,
          targetVal,
        );
        const nextPattern: PatternGrid = {
          ...filled,
          customContour: undefined,
          customPaths: undefined,
        };
        if (!patternsEqual(nextPattern, pattern)) {
          onCommitPattern(nextPattern, pattern);
        }
        return;
      }

      const action: 'add' | 'cut' =
        e.button === 2 || activeTool === 'eraser' ? 'cut' : 'add';
      silhouetteStrokeActionRef.current = action;
      isDrawingRef.current = true;
      strokeStartPatternRef.current = pattern;
      workingPatternRef.current = {
        ...pattern,
        cells: pattern.cells.slice(),
        silhouetteMask: pattern.silhouetteMask
          ? pattern.silhouetteMask.slice()
          : new Array<number>(pattern.width * pattern.height).fill(0),
        customContour: undefined,
        customPaths: undefined,
      };
      lastCellRef.current = cell;
      paintSilhouetteLineOnWorking(cell, cell, action);
      return;
    }

    if (e.button !== 0) return;

    if (activeTool === 'eyedropper') {
      const picked = pattern.cells[cell.row * pattern.width + cell.col];
      if (picked >= 0 && palette[picked]) {
        onSelectColor(picked);
      }
      return;
    }

    if (activeTool === 'fill') {
      if (selectedColorIndex < 0 || !palette[selectedColorIndex]) return;
      const filled = floodFill(pattern, cell.col, cell.row, selectedColorIndex);
      if (!patternsEqual(filled, pattern)) {
        onCommitPattern(filled, pattern);
      }
      return;
    }

    const paintValue = activeTool === 'eraser' ? -1 : selectedColorIndex;
    if (activeTool === 'pencil' && (paintValue < 0 || !palette[paintValue])) {
      return;
    }

    isDrawingRef.current = true;
    strokeStartPatternRef.current = pattern;
    workingPatternRef.current = {
      ...pattern,
      cells: pattern.cells.slice(),
      silhouetteMask: pattern.silhouetteMask ? pattern.silhouetteMask.slice() : undefined,
    };
    lastCellRef.current = cell;
    paintLineOnWorking(cell, cell, paintValue);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isPanningRef.current) {
      const dx = e.clientX - panLastPosRef.current.x;
      const dy = e.clientY - panLastPosRef.current.y;
      panLastPosRef.current = { x: e.clientX, y: e.clientY };
      setPan((prev) => ({ x: prev.x + dx, y: prev.y + dy }));
      return;
    }

    const cell = clientToCell(e.clientX, e.clientY);
    setHoverCell(cell);

    if (splineDragRef.current) {
      const drag = splineDragRef.current;
      const pt = clientToGridFloat(e.clientX, e.clientY);
      let nextPaths: SplinePath[] | null = null;

      if (drag.kind === 'handle') {
        nextPaths = drag.basePaths.map((p) => {
          if (p.id !== drag.pathId) return p;
          const node = p.nodes[drag.nodeIndex];
          if (!node) return p;
          return moveSplineHandle(
            p,
            drag.nodeIndex,
            drag.handle,
            pt.x - node.x,
            pt.y - node.y,
            e.altKey,
          );
        });
      } else if (drag.kind === 'node') {
        const dx = pt.x - drag.startGridPt.x;
        const dy = pt.y - drag.startGridPt.y;
        if (drag.dirtyOnStart || Math.hypot(dx, dy) > 1e-6) {
          nextPaths = drag.basePaths.map((p) => {
            if (p.id !== drag.pathId) return p;
            return {
              ...p,
              nodes: p.nodes.map((n, idx) =>
                idx === drag.nodeIndex
                  ? { ...n, x: drag.origNodeX + dx, y: drag.origNodeY + dy }
                  : n,
              ),
            };
          });
        }
      } else if (drag.kind === 'translate') {
        const dx = pt.x - drag.startGridPt.x;
        const dy = pt.y - drag.startGridPt.y;
        if (Math.hypot(dx, dy) > 1e-6) {
          const targetSet = new Set(drag.targetPathIds);
          nextPaths = drag.basePaths.map((p) =>
            targetSet.has(p.id) ? translateSplinePath(p, dx, dy) : p,
          );
        }
      }

      if (nextPaths) {
        const nextPattern: PatternGrid = {
          ...drag.startPattern,
          customPaths: nextPaths,
          customContour: undefined,
          silhouetteMask: undefined,
        };
        workingPatternRef.current = nextPattern;
        onPreviewPattern(nextPattern);
      }
      return;
    }

    if (freehandDraftRef.current) {
      const pt = clientToGridFloat(e.clientX, e.clientY);
      const prev = freehandDraftRef.current[freehandDraftRef.current.length - 1];
      if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 0.12) {
        const next = [...freehandDraftRef.current, pt];
        freehandDraftRef.current = next;
        setFreehandDraft(next);
      }
      return;
    }

    if (isDrawingRef.current && cell) {
      const from = lastCellRef.current ?? cell;
      if (editMode === 'silhouette') {
        paintSilhouetteLineOnWorking(from, cell, silhouetteStrokeActionRef.current);
      } else {
        const paintValue = activeTool === 'eraser' ? -1 : selectedColorIndex;
        paintLineOnWorking(from, cell, paintValue);
      }
      lastCellRef.current = cell;
    }
  };

  const finishStroke = () => {
    if (isPanningRef.current) {
      isPanningRef.current = false;
    }
    if (splineDragRef.current) {
      const drag = splineDragRef.current;
      splineDragRef.current = null;
      const start = drag.startPattern;
      const end = workingPatternRef.current;
      strokeStartPatternRef.current = null;
      workingPatternRef.current = null;
      if (end && !patternsEqual(start, end)) {
        onCommitPattern(end, start);
      }
    }
    if (freehandDraftRef.current) {
      const draft = freehandDraftRef.current;
      freehandDraftRef.current = null;
      setFreehandDraft([]);
      if (draft.length >= 3 && computeDraftSpan(draft) >= 0.8) {
        const newPath = fitFreehandToSplinePath(draft);
        const nextPaths = [...editablePaths, newPath];
        setSelectedPathIds([newPath.id]);
        setSelectedNode(null);
        commitSplinePaths(nextPaths);
      }
    }
    if (isDrawingRef.current) {
      isDrawingRef.current = false;
      const start = strokeStartPatternRef.current;
      const end = workingPatternRef.current;
      strokeStartPatternRef.current = null;
      workingPatternRef.current = null;
      lastCellRef.current = null;
      if (start && end && !patternsEqual(start, end)) {
        onCommitPattern(end, start);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const nextCell = Math.max(6, Math.min(64, Math.round(cellSize * factor * 10) / 10));
    if (nextCell === cellSize) return;

    const origin = getGridOrigin();
    const gridRelX = (mouseX - origin.x) / cellSize;
    const gridRelY = (mouseY - origin.y) / cellSize;

    const newGridW = pattern.width * nextCell;
    const newGridH = pattern.height * nextCell;
    const baseOriginX = Math.round((canvasSize.width - newGridW) / 2);
    const baseOriginY = Math.round((canvasSize.height - newGridH) / 2) + 6;

    const targetOriginX = mouseX - gridRelX * nextCell;
    const targetOriginY = mouseY - gridRelY * nextCell;

    setCellSize(nextCell);
    setPan({
      x: targetOriginX - baseOriginX,
      y: targetOriginY - baseOriginY,
    });
  };

  const hoverEntry = useMemo(() => {
    if (!hoverCell) return null;
    const idx = pattern.cells[hoverCell.row * pattern.width + hoverCell.col];
    return idx >= 0 ? palette[idx] ?? null : null;
  }, [hoverCell, pattern, palette]);

  const handleClear = () => {
    const blank = createBlankPattern(pattern.width, pattern.height);
    if (!patternsEqual(blank, pattern)) {
      onCommitPattern(blank, pattern);
    }
  };

  return (
    <div className="flex flex-col w-full h-full bg-slate-950 select-none overflow-hidden">
      {/* Compact Top Toolbar */}
      <div className="h-10 shrink-0 border-b border-slate-800 bg-slate-900/90 px-2.5 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-1">
          {/* Edit Mode Segmented Switch */}
          <div className="flex items-center rounded-md border border-slate-800 bg-slate-950/70 p-0.5 gap-0.5">
            <button
              type="button"
              onClick={() => onEditModeChange('stitches')}
              className={`px-2 py-0.5 rounded text-[11px] font-semibold border transition-colors cursor-pointer ${
                editMode === 'stitches'
                  ? 'bg-indigo-500/20 border-indigo-500 text-indigo-200'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {tr('editor.mode.stitches', 'Stitches')}
            </button>
            <button
              type="button"
              onClick={() => onEditModeChange('silhouette')}
              className={`px-2 py-0.5 rounded text-[11px] font-semibold border transition-colors cursor-pointer ${
                editMode === 'silhouette'
                  ? 'bg-emerald-500/20 border-emerald-500 text-emerald-200'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {tr('editor.mode.silhouette', 'Silhouette')}
            </button>
          </div>

          {manualEditsPresent && (
            <button
              type="button"
              onClick={onResetSilhouette}
              title={tr('editor.resetSilhouette', 'Reset Auto')}
              className="flex items-center gap-1 px-2 py-1 rounded-md border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 text-[11px] font-medium transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{tr('editor.resetSilhouette', 'Reset Auto')}</span>
            </button>
          )}

          <div className="h-4 w-px bg-slate-800 mx-1" />

          {(
            (editMode === 'silhouette'
              ? [
                  { id: 'freehand', label: tr('editor.freehand', 'Freehand (F)'), Icon: PenTool },
                  { id: 'spline-edit', label: tr('editor.splineEdit', 'Adjust (V)'), Icon: MousePointer2 },
                  { id: 'pencil', label: tr('editor.addPlate', 'Add Plate (B)'), Icon: Pencil },
                  { id: 'eraser', label: tr('editor.cutPlate', 'Cut Plate (E)'), Icon: Eraser },
                  { id: 'fill', label: tr('editor.fillArea', 'Fill Area (G)'), Icon: PaintBucket },
                ]
              : [
                  { id: 'pencil', label: `${tr('tools.pencil', 'Pencil')} (B)`, Icon: Pencil },
                  { id: 'eraser', label: `${tr('tools.eraser', 'Eraser')} (E)`, Icon: Eraser },
                  { id: 'fill', label: `${tr('tools.fill', 'Fill')} (G)`, Icon: PaintBucket },
                  { id: 'eyedropper', label: `${tr('tools.eyedropper', 'Eyedropper')} (I)`, Icon: Pipette },
                ]) as Array<{ id: ToolType; label: string; Icon: React.FC<{ className?: string }> }>
          ).map(({ id, label, Icon }) => {
            const active = activeTool === id;
            const shortLabel =
              editMode === 'silhouette'
                ? label.replace(/\s*\([^)]*\)\s*$/, '')
                : label.split(' ')[0];
            return (
              <button
                key={id}
                type="button"
                title={label}
                onClick={() => onToolChange(id)}
                className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? editMode === 'silhouette'
                      ? 'bg-emerald-500 text-slate-950 font-semibold shadow-sm'
                      : 'bg-indigo-500 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden 2xl:inline">{shortLabel}</span>
              </button>
            );
          })}

          <div className="h-4 w-px bg-slate-800 mx-1" />

          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            title={`${tr('header.undo', 'Undo')} (Ctrl+Z)`}
            className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            title={`${tr('header.redo', 'Redo')} (Ctrl+Y)`}
            className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleClear}
            title={tr('tools.clearPattern', 'Clear Pattern')}
            className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <div className="h-4 w-px bg-slate-800 mx-1" />

          <button
            type="button"
            onClick={() => setCellSize((s) => Math.max(6, Math.round(s * 0.85)))}
            title="Zoom Out"
            className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-[11px] text-slate-400 w-10 text-center tabular-nums">
            {Math.round((cellSize / 22) * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setCellSize((s) => Math.min(64, Math.round(s * 1.18)))}
            title="Zoom In"
            className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => fitView()}
            title="Fit View"
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Maximize2 className="w-3 h-3" />
            <span>Fit</span>
          </button>
        </div>

        {/* View Toggles */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowSymbols((v) => !v)}
            className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
              showSymbols
                ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-200'
                : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Hash className="w-3 h-3" />
            <span>{tr('tools.showSymbols', 'Symbols')}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowXStitch((v) => !v)}
            className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
              showXStitch
                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <X className="w-3 h-3" />
            <span>X-Stitch</span>
          </button>

          <button
            type="button"
            onClick={() => setShowMajorGrid((v) => !v)}
            className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
              showMajorGrid
                ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-200'
                : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Grid3X3 className="w-3 h-3" />
            <span>10×10</span>
          </button>
        </div>
      </div>

      {/* Dedicated Slim Spline Actions Bar */}
      {editMode === 'silhouette' && (
        <div className="h-8 shrink-0 border-b border-slate-800 bg-slate-900/70 px-2.5 flex items-center justify-between gap-2 overflow-x-auto">
          <div className="flex items-center gap-1">
            {(() => {
              const singleSelectedPath =
                selectedPathIds.length === 1
                  ? editablePaths.find((p) => p.id === selectedPathIds[0]) ?? null
                  : selectedNode
                    ? editablePaths.find((p) => p.id === selectedNode.pathId) ?? null
                    : null;

              const handleMirror = (axis: 'horizontal' | 'vertical') => {
                if (editablePaths.length === 0) return;
                const targets =
                  selectedPathIds.length > 0
                    ? editablePaths.filter((p) => selectedPathSet.has(p.id))
                    : [editablePaths[editablePaths.length - 1]];
                if (targets.length === 0) return;
                const cx = pattern.width / 2;
                const cy = pattern.height / 2;
                const mirrored = targets.map((p) => mirrorSplinePath(p, axis, cx, cy));
                const nextPaths = [...editablePaths, ...mirrored];
                setSelectedPathIds([
                  ...targets.map((p) => p.id),
                  ...mirrored.map((p) => p.id),
                ]);
                setSelectedNode(null);
                commitSplinePaths(nextPaths);
              };

              const handleCopy = () => {
                if (selectedPathIds.length === 0) return;
                const targets = editablePaths.filter((p) => selectedPathSet.has(p.id));
                if (targets.length === 0) return;
                const copies = targets.map((p) => duplicateSplinePath(p, 1.5, 1.5));
                const nextPaths = [...editablePaths, ...copies];
                setSelectedPathIds(copies.map((p) => p.id));
                setSelectedNode(null);
                commitSplinePaths(nextPaths);
              };

              const handleJoin = () => {
                if (editablePaths.length < 2) return;
                const useSelected = selectedPathIds.length >= 2;
                const targets = useSelected
                  ? editablePaths.filter((p) => selectedPathSet.has(p.id))
                  : editablePaths;
                if (targets.length < 2) return;
                const joined = joinSplinePaths(targets);
                const nextPaths = useSelected
                  ? [...editablePaths.filter((p) => !selectedPathSet.has(p.id)), joined]
                  : [joined];
                setSelectedPathIds([joined.id]);
                setSelectedNode(null);
                commitSplinePaths(nextPaths);
              };

              const handleToggleClosed = () => {
                if (!singleSelectedPath) return;
                const nextPaths = editablePaths.map((p) =>
                  p.id === singleSelectedPath.id ? { ...p, closed: !p.closed } : p,
                );
                commitSplinePaths(nextPaths);
              };

              const handleToggleSmooth = () => {
                if (!selectedNode) return;
                const target = editablePaths.find((p) => p.id === selectedNode.pathId);
                if (!target) return;
                const updated = toggleSplineNodeSmooth(target, selectedNode.nodeIndex);
                const nextPaths = editablePaths.map((p) =>
                  p.id === target.id ? updated : p,
                );
                commitSplinePaths(nextPaths);
              };

              return (
                <>
                  <button
                    type="button"
                    disabled={editablePaths.length === 0}
                    onClick={() => handleMirror('horizontal')}
                    title={tr('editor.mirrorH', 'Mirror H')}
                    className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
                  >
                    <FlipHorizontal2 className="w-3 h-3" />
                    <span>{tr('editor.mirrorH', 'Mirror H')}</span>
                  </button>

                  <button
                    type="button"
                    disabled={editablePaths.length === 0}
                    onClick={() => handleMirror('vertical')}
                    title={tr('editor.mirrorV', 'Mirror V')}
                    className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
                  >
                    <FlipVertical2 className="w-3 h-3" />
                    <span>{tr('editor.mirrorV', 'Mirror V')}</span>
                  </button>

                  <button
                    type="button"
                    disabled={selectedPathIds.length === 0}
                    onClick={handleCopy}
                    title={tr('editor.copyPath', 'Copy')}
                    className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{tr('editor.copyPath', 'Copy')}</span>
                  </button>

                  <button
                    type="button"
                    disabled={editablePaths.length < 2}
                    onClick={handleJoin}
                    title={tr('editor.joinPaths', 'Join')}
                    className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-emerald-300 hover:text-emerald-200 hover:bg-emerald-500/15 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
                  >
                    <GitMerge className="w-3 h-3" />
                    <span>{tr('editor.joinPaths', 'Join')}</span>
                  </button>

                  {singleSelectedPath && (
                    <>
                      <div className="h-3.5 w-px bg-slate-800 mx-0.5" />
                      <button
                        type="button"
                        onClick={handleToggleClosed}
                        title={
                          singleSelectedPath.closed
                            ? tr('editor.openPath', 'Open')
                            : tr('editor.closePath', 'Close')
                        }
                        className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        {singleSelectedPath.closed ? (
                          <>
                            <Unlink2 className="w-3 h-3" />
                            <span>{tr('editor.openPath', 'Open')}</span>
                          </>
                        ) : (
                          <>
                            <Link2 className="w-3 h-3" />
                            <span>{tr('editor.closePath', 'Close')}</span>
                          </>
                        )}
                      </button>
                    </>
                  )}

                  {selectedNode && (
                    <>
                      <div className="h-3.5 w-px bg-slate-800 mx-0.5" />
                      <button
                        type="button"
                        onClick={handleToggleSmooth}
                        title={tr('editor.smoothCorner', 'Smooth/Corner')}
                        className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-sky-300 hover:text-sky-200 hover:bg-sky-500/15 transition-colors cursor-pointer"
                      >
                        <CornerDownRight className="w-3 h-3" />
                        <span>{tr('editor.smoothCorner', 'Smooth/Corner')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleDeleteSelected}
                        title={tr('editor.deleteNode', 'Del Node')}
                        className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-rose-300 hover:text-rose-200 hover:bg-rose-500/15 transition-colors cursor-pointer"
                      >
                        <Trash className="w-3 h-3" />
                        <span>{tr('editor.deleteNode', 'Del Node')}</span>
                      </button>
                    </>
                  )}

                  {selectedPathIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const removeSet = new Set(selectedPathIds);
                        const nextPaths = editablePaths.filter(
                          (p) => !removeSet.has(p.id),
                        );
                        setSelectedPathIds([]);
                        setSelectedNode(null);
                        commitSplinePaths(nextPaths);
                      }}
                      title={tr('editor.deletePath', 'Del Path')}
                      className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-rose-300 hover:text-rose-200 hover:bg-rose-500/15 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{tr('editor.deletePath', 'Del Path')}</span>
                    </button>
                  )}
                </>
              );
            })()}
          </div>

          <div
            title={tr(
              'editor.splineHint',
              'Drag nodes/handles • Click curve to add point • Dbl-click node for corner',
            )}
            className="flex items-center gap-2 shrink-0 text-[10px] text-slate-400"
          >
            <span className="hidden xl:inline text-slate-500">
              {tr(
                'editor.splineHint',
                'Drag nodes/handles • Click curve to add point • Dbl-click node for corner',
              )}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-slate-800/90 border border-slate-700/80 font-mono text-slate-200 tabular-nums">
              {editablePaths.length} {editablePaths.length === 1 ? 'path' : 'paths'}
            </span>
          </div>
        </div>
      )}

      {/* Canvas Container */}
      <div ref={containerRef} className="relative flex-1 min-h-0 overflow-hidden">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          onPointerLeave={() => {
            setHoverCell(null);
            finishStroke();
          }}
          onWheel={handleWheel}
          onContextMenu={(e) => e.preventDefault()}
          className={`w-full h-full block touch-none ${
            spacePressed
              ? 'cursor-grab active:cursor-grabbing'
              : editMode === 'silhouette' && activeTool === 'spline-edit'
                ? 'cursor-default'
                : 'cursor-crosshair'
          }`}
        />

        {/* Subtle Hover Tooltip Bar */}
        <div className="absolute bottom-3 left-3 flex items-center gap-2 bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-300 backdrop-blur pointer-events-none shadow-md">
          {editMode === 'silhouette' && activeTool === 'freehand' && (
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-medium">
              {tr('editor.freehandHint', 'Click & drag to draw closed silhouette')}
            </span>
          )}
          {editMode === 'silhouette' && activeTool === 'spline-edit' && (
            <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-sky-300 font-medium">
              {tr(
                'editor.splineHint',
                'Drag nodes/handles • Click curve to add point • Dbl-click node for corner',
              )}
            </span>
          )}
          {hoverCell ? (
            <>
              <span className="font-mono text-slate-400 tabular-nums">
                Col {hoverCell.col + 1}, Row {hoverCell.row + 1}
              </span>
              <span className="text-slate-600">•</span>
              {editMode === 'silhouette' ? (
                editablePaths.length > 0 ? (
                  <span className="text-emerald-300 font-medium">
                    {editablePaths.length} Spline {editablePaths.length === 1 ? 'Path' : 'Paths'}
                  </span>
                ) : effectiveSilhouette[hoverCell.row * pattern.width + hoverCell.col] ? (
                  <span className="text-emerald-300 font-medium">
                    In Silhouette (
                    {(pattern.silhouetteMask?.[hoverCell.row * pattern.width + hoverCell.col] ?? 0) === 1
                      ? 'Manual'
                      : 'Auto'}
                    )
                  </span>
                ) : (
                  <span className="text-slate-400">Outside Plate</span>
                )
              ) : hoverEntry ? (
                <span className="flex items-center gap-1.5">
                  <span
                    className="w-3 h-3 rounded-sm border border-white/20 inline-block"
                    style={{ backgroundColor: hoverEntry.dmc.hex }}
                  />
                  <span className="font-mono font-semibold text-slate-100">
                    DMC {hoverEntry.dmc.code}
                  </span>
                  <span className="text-slate-400">{hoverEntry.dmc.name}</span>
                </span>
              ) : (
                <span className="text-slate-500">Empty</span>
              )}
            </>
          ) : (
            <span className="text-slate-500">
              {editMode === 'silhouette'
                ? activeTool === 'freehand' || activeTool === 'spline-edit'
                  ? `${pattern.width} × ${pattern.height} grid · Space+Drag or Middle-Drag to pan · Wheel to zoom`
                  : `${pattern.width} × ${pattern.height} grid · Left-drag: Add Plate · Right-drag: Cut Plate`
                : `${pattern.width} × ${pattern.height} grid · Space+Drag or Middle-Drag to pan · Wheel to zoom`}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
