import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  GitMerge,
  Grid,
  ImagePlus,
  Link2,
  Link2Off,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DmcColor,
  Language,
  PaletteEntry,
  PatternGrid,
} from '../types/project';
import { DMC_COLORS, getSymbolForIndex } from '../data/dmcColors';
import { countStitchesByPalette } from '../lib/patternUtils';
import { t } from '../lib/i18n';

export interface ImportOptions {
  maxColors: number;
  brightness: number;
  contrast: number;
  dithering: boolean;
  removeConfetti: boolean;
  removeBackground: boolean;
  alphaThreshold: number;
}

export interface ImportPalettePanelProps {
  pattern: PatternGrid;
  palette: PaletteEntry[];
  selectedColorIndex: number;
  onSelectColor: (index: number) => void;
  onResizeGrid: (width: number, height: number) => void;
  onNewBlankGrid: (width: number, height: number) => void;
  onImportImageFile: (file: File, width: number, height: number) => void;
  onRequantize: (options: ImportOptions, width: number, height: number) => void;
  sourceImage: HTMLImageElement | null;
  sourceImageName: string | null;
  importOptions: ImportOptions;
  onImportOptionsChange: (options: ImportOptions) => void;
  onMergePaletteColor: (fromIndex: number, toIndex: number) => void;
  onRemovePaletteColor: (index: number) => void;
  onAddDmcColor: (color: DmcColor) => void;
  onEditSilhouette?: () => void;
  lang: Language;
}

function clampGridDim(val: number): number {
  if (!Number.isFinite(val)) return 24;
  return Math.max(10, Math.min(80, Math.round(val)));
}

function getContrastText(hex: string): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.6 ? '#0f172a' : '#f8fafc';
}

export const ImportPalettePanel: React.FC<ImportPalettePanelProps> = ({
  pattern,
  palette,
  selectedColorIndex,
  onSelectColor,
  onResizeGrid,
  onNewBlankGrid,
  onImportImageFile,
  onRequantize,
  sourceImage,
  sourceImageName,
  importOptions,
  onImportOptionsChange,
  onMergePaletteColor,
  onRemovePaletteColor,
  onAddDmcColor,
  onEditSilhouette,
  lang,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [gridW, setGridW] = useState(pattern.width);
  const [gridH, setGridH] = useState(pattern.height);
  const [aspectLock, setAspectLock] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [showImportControls, setShowImportControls] = useState(false);
  const [mergeSourceIdx, setMergeSourceIdx] = useState<number | null>(null);
  const [showDmcPicker, setShowDmcPicker] = useState(false);
  const [dmcSearch, setDmcSearch] = useState('');

  const tr = (key: string, fallback: string): string => {
    const val = t(lang, key);
    return val === key ? fallback : val;
  };

  useEffect(() => {
    setGridW(pattern.width);
    setGridH(pattern.height);
  }, [pattern.width, pattern.height]);

  useEffect(() => {
    if (sourceImage) {
      setShowImportControls(true);
    }
  }, [sourceImage]);

  const stitchCounts = useMemo(
    () => countStitchesByPalette(pattern, palette.length),
    [pattern, palette.length],
  );

  const aspectRatio = useMemo(() => {
    if (sourceImage && sourceImage.naturalWidth > 0 && sourceImage.naturalHeight > 0) {
      return sourceImage.naturalWidth / sourceImage.naturalHeight;
    }
    return pattern.width / Math.max(1, pattern.height);
  }, [sourceImage, pattern.width, pattern.height]);

  const handleWidthChange = (raw: string) => {
    const w = clampGridDim(parseInt(raw, 10) || 10);
    setGridW(w);
    if (aspectLock) {
      setGridH(clampGridDim(w / aspectRatio));
    }
  };

  const handleHeightChange = (raw: string) => {
    const h = clampGridDim(parseInt(raw, 10) || 10);
    setGridH(h);
    if (aspectLock) {
      setGridW(clampGridDim(h * aspectRatio));
    }
  };

  const handleFileSelected = (file: File | undefined) => {
    if (!file) return;
    let targetW = gridW;
    let targetH = gridH;
    // Gently keep within 10..80
    targetW = clampGridDim(targetW);
    targetH = clampGridDim(targetH);
    onImportImageFile(file, targetW, targetH);
  };

  const filteredDmc = useMemo(() => {
    const q = dmcSearch.trim().toLowerCase();
    if (!q) return DMC_COLORS;
    return DMC_COLORS.filter(
      (c) =>
        c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q),
    );
  }, [dmcSearch]);

  const usedCodes = useMemo(
    () => new Set(palette.map((p) => p.dmc.code.toLowerCase())),
    [palette],
  );

  return (
    <div className="flex flex-col gap-3.5 p-3 text-xs">
      {/* Image / SVG Import Dropzone */}
      <section className="space-y-2">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleFileSelected(e.dataTransfer.files?.[0]);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`rounded-lg border border-dashed p-3 text-center transition-all cursor-pointer ${
            isDragging
              ? 'border-indigo-400 bg-indigo-500/15'
              : 'border-slate-700 hover:border-indigo-500/70 bg-slate-950/60 hover:bg-slate-950'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            onChange={(e) => {
              handleFileSelected(e.target.files?.[0]);
              e.target.value = '';
            }}
            className="hidden"
          />

          {sourceImage ? (
            <div className="flex items-center gap-2.5 text-left">
              <img
                src={sourceImage.src}
                alt={sourceImageName ?? 'Imported source'}
                className="w-10 h-10 rounded object-contain bg-slate-900 border border-slate-800 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-200 truncate">
                  {sourceImageName ?? 'Imported image'}
                </p>
                <p className="text-[11px] text-slate-400">
                  {sourceImage.naturalWidth}×{sourceImage.naturalHeight} px · Click or drop to replace
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1 py-1">
              <ImagePlus className="w-5 h-5 text-indigo-400" />
              <p className="font-medium text-slate-200">
                {tr('header.importImage', 'Import Image / SVG')}
              </p>
              <p className="text-[11px] text-slate-500">
                PNG, JPG, WebP, SVG · Drop or click
              </p>
            </div>
          )}
        </div>

        {onEditSilhouette && (
          <button
            type="button"
            onClick={onEditSilhouette}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md border border-slate-700/90 bg-slate-900/80 hover:bg-emerald-500/15 hover:border-emerald-500/50 text-slate-200 hover:text-emerald-200 font-medium text-[11px] transition-colors cursor-pointer"
          >
            <Scissors className="w-3.5 h-3.5 text-emerald-400" />
            <span>{tr('editor.editSilhouetteByHand', 'Edit Silhouette by Hand')}</span>
          </button>
        )}
      </section>

      {/* Grid Size Controls */}
      <section className="rounded-lg border border-slate-800/90 bg-slate-950/50 p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Grid className="w-3.5 h-3.5 text-indigo-400" />
            {tr('grid.title', 'Grid Size')} (10–80)
          </span>
          <button
            type="button"
            onClick={() => setAspectLock((v) => !v)}
            title={aspectLock ? 'Unlock aspect ratio' : 'Lock aspect ratio'}
            className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border transition-colors cursor-pointer ${
              aspectLock
                ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-300'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            {aspectLock ? (
              <Link2 className="w-3 h-3" />
            ) : (
              <Link2Off className="w-3 h-3" />
            )}
            <span>Aspect</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-[11px] text-slate-400 block">
              {tr('grid.width', 'Width')}
            </span>
            <input
              type="number"
              min={10}
              max={80}
              value={gridW}
              onChange={(e) => handleWidthChange(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 focus:border-indigo-500 focus:outline-none rounded-md px-2 py-1 text-xs font-mono text-slate-100"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-slate-400 block">
              {tr('grid.height', 'Height')}
            </span>
            <input
              type="number"
              min={10}
              max={80}
              value={gridH}
              onChange={(e) => handleHeightChange(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 focus:border-indigo-500 focus:outline-none rounded-md px-2 py-1 text-xs font-mono text-slate-100"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => onResizeGrid(gridW, gridH)}
            className="py-1.5 px-2 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium text-[11px] transition-colors cursor-pointer"
          >
            {tr('grid.resize', 'Apply Size')}
          </button>
          <button
            type="button"
            onClick={() => onNewBlankGrid(gridW, gridH)}
            className="py-1.5 px-2 rounded-md border border-slate-700 hover:border-slate-600 bg-slate-900 hover:bg-slate-800 text-slate-300 font-medium text-[11px] transition-colors cursor-pointer"
          >
            New Blank
          </button>
        </div>
      </section>

      {/* Collapsible Image Quantization Controls */}
      <section className="rounded-lg border border-slate-800/90 bg-slate-950/50 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowImportControls((v) => !v)}
          className="w-full px-2.5 py-2 flex items-center justify-between text-left hover:bg-slate-900/60 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400" />
            Import & Quantize
          </span>
          {showImportControls ? (
            <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
          )}
        </button>

        {showImportControls && (
          <div className="px-2.5 pb-2.5 pt-1 space-y-2.5 border-t border-slate-800/70">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-slate-300">
                  {tr('import.maxColors', 'Max Colors')}
                </label>
                <span className="font-mono text-emerald-400 tabular-nums font-semibold">
                  {importOptions.maxColors}
                </span>
              </div>
              <input
                type="range"
                min={2}
                max={24}
                step={1}
                value={importOptions.maxColors}
                onChange={(e) =>
                  onImportOptionsChange({
                    ...importOptions,
                    maxColors: parseInt(e.target.value, 10),
                  })
                }
                className="w-full"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-slate-300">Brightness</label>
                <span className="font-mono text-slate-300 tabular-nums">
                  {importOptions.brightness > 0
                    ? `+${importOptions.brightness}`
                    : importOptions.brightness}
                </span>
              </div>
              <input
                type="range"
                min={-100}
                max={100}
                step={5}
                value={importOptions.brightness}
                onChange={(e) =>
                  onImportOptionsChange({
                    ...importOptions,
                    brightness: parseInt(e.target.value, 10),
                  })
                }
                className="w-full"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-slate-300">Contrast</label>
                <span className="font-mono text-slate-300 tabular-nums">
                  {importOptions.contrast > 0
                    ? `+${importOptions.contrast}`
                    : importOptions.contrast}
                </span>
              </div>
              <input
                type="range"
                min={-100}
                max={100}
                step={5}
                value={importOptions.contrast}
                onChange={(e) =>
                  onImportOptionsChange({
                    ...importOptions,
                    contrast: parseInt(e.target.value, 10),
                  })
                }
                className="w-full"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <label className="flex items-center gap-1.5 cursor-pointer text-slate-300">
                <input
                  type="checkbox"
                  checked={importOptions.dithering}
                  onChange={(e) =>
                    onImportOptionsChange({
                      ...importOptions,
                      dithering: e.target.checked,
                    })
                  }
                  className="accent-indigo-500 rounded"
                />
                <span>Dithering</span>
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer text-slate-300">
                <input
                  type="checkbox"
                  checked={importOptions.removeConfetti}
                  onChange={(e) =>
                    onImportOptionsChange({
                      ...importOptions,
                      removeConfetti: e.target.checked,
                    })
                  }
                  className="accent-indigo-500 rounded"
                />
                <span>Confetti Filter</span>
              </label>

              <label className="col-span-2 flex items-center gap-1.5 cursor-pointer text-slate-300">
                <input
                  type="checkbox"
                  checked={importOptions.removeBackground}
                  onChange={(e) =>
                    onImportOptionsChange({
                      ...importOptions,
                      removeBackground: e.target.checked,
                    })
                  }
                  className="accent-indigo-500 rounded"
                />
                <span>{tr('import.removeBackground', 'Remove Background')}</span>
              </label>
            </div>

            <button
              type="button"
              disabled={!sourceImage}
              onClick={() => onRequantize(importOptions, gridW, gridH)}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-indigo-500 hover:bg-indigo-400 disabled:opacity-40 disabled:pointer-events-none text-white font-semibold text-[11px] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Re-quantize</span>
            </button>
          </div>
        )}
      </section>

      {/* DMC Palette List */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {tr('palette.title', 'DMC Palette')} ({palette.length})
          </span>
          <button
            type="button"
            onClick={() => setShowDmcPicker((v) => !v)}
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/35 text-indigo-300 font-medium text-[11px] transition-colors cursor-pointer"
          >
            {showDmcPicker ? <X className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
            <span>{tr('palette.addColor', '+ Add DMC Color')}</span>
          </button>
        </div>

        {/* Searchable DMC Color Picker */}
        {showDmcPicker && (
          <div className="rounded-lg border border-indigo-500/40 bg-slate-950 p-2 space-y-2 shadow-lg">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={dmcSearch}
                onChange={(e) => setDmcSearch(e.target.value)}
                placeholder={tr('palette.searchPlaceholder', 'Search DMC code or name...')}
                className="w-full bg-slate-900 border border-slate-800 focus:border-indigo-500 focus:outline-none rounded-md pl-7 pr-2 py-1 text-xs text-slate-100"
                autoFocus
              />
            </div>

            <div className="max-h-44 overflow-y-auto space-y-0.5 pr-1">
              {filteredDmc.map((color) => {
                const alreadyAdded = usedCodes.has(color.code.toLowerCase());
                return (
                  <button
                    key={color.code}
                    type="button"
                    onClick={() => {
                      onAddDmcColor(color);
                      setShowDmcPicker(false);
                      setDmcSearch('');
                    }}
                    className="w-full flex items-center gap-2 px-2 py-1 rounded hover:bg-slate-800/80 text-left transition-colors cursor-pointer"
                  >
                    <span
                      className="w-4 h-4 rounded border border-white/15 shrink-0"
                      style={{ backgroundColor: color.hex }}
                    />
                    <span className="font-mono font-semibold text-slate-200 w-11 shrink-0">
                      {color.code}
                    </span>
                    <span className="text-slate-300 truncate flex-1">
                      {color.name}
                    </span>
                    {alreadyAdded && (
                      <span className="text-[10px] text-emerald-400 font-medium">
                        In palette
                      </span>
                    )}
                  </button>
                );
              })}
              {filteredDmc.length === 0 && (
                <p className="text-center py-3 text-slate-500 text-[11px]">
                  No matching DMC color
                </p>
              )}
            </div>
          </div>
        )}

        {/* Palette Rows */}
        {palette.length === 0 ? (
          <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-3 text-center text-slate-500 text-[11px]">
            {tr('palette.empty', 'No colors in palette yet. Add a DMC color to start.')}
          </div>
        ) : (
          <div className="space-y-1">
            {palette.map((entry, idx) => {
              const active = idx === selectedColorIndex;
              const symbol = getSymbolForIndex(entry.symbolIndex);
              const count = stitchCounts[idx] ?? 0;
              const isMerging = mergeSourceIdx === idx;

              return (
                <div
                  key={entry.id}
                  className={`rounded-lg border transition-all ${
                    active
                      ? 'bg-indigo-500/15 border-indigo-500 shadow-sm'
                      : 'bg-slate-950/60 border-slate-800/80 hover:border-slate-700'
                  }`}
                >
                  <div
                    onClick={() => onSelectColor(idx)}
                    className="flex items-center gap-2 px-2 py-1.5 cursor-pointer"
                  >
                    {/* Symbol Badge */}
                    <span
                      className="w-5 h-5 rounded flex items-center justify-center font-mono text-[11px] font-bold shrink-0 border border-black/20"
                      style={{
                        backgroundColor: entry.dmc.hex,
                        color: getContrastText(entry.dmc.hex),
                      }}
                      title={`Symbol ${symbol}`}
                    >
                      {symbol}
                    </span>

                    {/* Color Info */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-semibold text-slate-100">
                          {entry.dmc.code}
                        </span>
                        <span className="text-slate-400 truncate text-[11px]">
                          {entry.dmc.name}
                        </span>
                      </div>
                    </div>

                    {/* Stitch Count */}
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                      {count}
                    </span>

                    {/* Merge Button */}
                    {palette.length >= 2 && (
                      <button
                        type="button"
                        title="Merge into another color"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMergeSourceIdx(isMerging ? null : idx);
                        }}
                        className={`p-1 rounded transition-colors cursor-pointer ${
                          isMerging
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'text-slate-500 hover:text-amber-300 hover:bg-slate-800'
                        }`}
                      >
                        <GitMerge className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {/* Remove Button */}
                    <button
                      type="button"
                      title={tr('palette.removeColor', 'Remove color')}
                      onClick={(e) => {
                        e.stopPropagation();
                        setMergeSourceIdx(null);
                        onRemovePaletteColor(idx);
                      }}
                      className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Merge Target Picker */}
                  {isMerging && palette.length >= 2 && (
                    <div className="px-2 pb-2 pt-1 border-t border-slate-800/80 flex items-center gap-1.5">
                      <span className="text-[10px] text-amber-300 shrink-0">
                        Merge into:
                      </span>
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          const target = parseInt(e.target.value, 10);
                          if (!Number.isNaN(target)) {
                            onMergePaletteColor(idx, target);
                            setMergeSourceIdx(null);
                          }
                        }}
                        className="flex-1 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] text-slate-200 focus:outline-none cursor-pointer"
                      >
                        <option value="" disabled>
                          Select target color...
                        </option>
                        {palette.map((targetEntry, targetIdx) =>
                          targetIdx === idx ? null : (
                            <option key={targetEntry.id} value={targetIdx}>
                              {getSymbolForIndex(targetEntry.symbolIndex)} —{' '}
                              {targetEntry.dmc.code} {targetEntry.dmc.name}
                            </option>
                          ),
                        )}
                      </select>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
