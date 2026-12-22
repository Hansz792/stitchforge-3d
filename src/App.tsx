import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Box,
  CheckCircle2,
  Palette,
  Sliders,
} from 'lucide-react';
import type {
  DmcColor,
  EditMode,
  GeometrySettings,
  Language,
  MeshGenerationResult,
  PageFormat,
  PaletteEntry,
  PatternGrid,
  ProjectSnapshot,
  SampleTemplate,
  ToolType,
  ViewLayout,
} from './types/project';
import { SAMPLE_TEMPLATES } from './data/sampleTemplates';
import {
  loadImageSource,
  quantizeImageToPattern,
  sampleImageToImageData,
} from './lib/imageImporter';
import {
  createBlankPattern,
  hasManualSilhouetteEdits,
  mergePaletteColor,
  parseProject,
  removePaletteColor,
  resizePattern,
  serializeProject,
} from './lib/patternUtils';
import { generateTemplateMesh } from './lib/meshGenerator';
import { cloneSplinePaths } from './lib/splineUtils';
import { downloadBlob, exportMeshAsStl } from './lib/stlExporter';
import { generateStitchingPdf } from './lib/pdfGenerator';
import { t } from './lib/i18n';
import { HeaderBar } from './components/HeaderBar';
import {
  ImportPalettePanel,
  type ImportOptions,
} from './components/ImportPalettePanel';
import { GeometryPanel } from './components/GeometryPanel';
import { PatternEditorCanvas } from './components/PatternEditorCanvas';
import { Viewport3D } from './components/Viewport3D';

interface HistoryEntry {
  pattern: PatternGrid;
  palette: PaletteEntry[];
}

interface ToastState {
  id: number;
  type: 'success' | 'error' | 'info';
  message: string;
}

const MAX_HISTORY = 40;

function clonePattern(p: PatternGrid): PatternGrid {
  return {
    width: p.width,
    height: p.height,
    cells: p.cells.slice(),
    silhouetteMask: p.silhouetteMask ? p.silhouetteMask.slice() : undefined,
    customContour: p.customContour
      ? p.customContour.map((pt) => ({ x: pt.x, y: pt.y }))
      : undefined,
    customPaths: p.customPaths ? cloneSplinePaths(p.customPaths) : undefined,
  };
}

function clonePalette(pal: PaletteEntry[]): PaletteEntry[] {
  return pal.map((entry) => ({ ...entry }));
}

function slugifyFilename(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'stitchforge-pattern';
}

export function App(): React.ReactElement {
  const initialTemplate = SAMPLE_TEMPLATES[0];

  const [title, setTitle] = useState<string>(initialTemplate.name);
  const [activeTemplateId, setActiveTemplateId] = useState<string>(initialTemplate.id);
  const [pattern, setPattern] = useState<PatternGrid>(() =>
    clonePattern(initialTemplate.pattern),
  );
  const [palette, setPalette] = useState<PaletteEntry[]>(() =>
    clonePalette(initialTemplate.palette),
  );
  const [geometry, setGeometry] = useState<GeometrySettings>(() => ({
    ...initialTemplate.geometry,
  }));

  const [selectedColorIndex, setSelectedColorIndex] = useState<number>(0);
  const [activeTool, setActiveTool] = useState<ToolType>('pencil');
  const [editMode, setEditMode] = useState<EditMode>('stitches');
  const [lang, setLang] = useState<Language>('en');
  const [pageFormat, setPageFormat] = useState<PageFormat>('a4');
  const [layout, setLayout] = useState<ViewLayout>('split');
  const [leftTab, setLeftTab] = useState<'pattern' | 'geometry'>('pattern');

  const [sourceImage, setSourceImage] = useState<HTMLImageElement | null>(null);
  const [sourceImageName, setSourceImageName] = useState<string | null>(null);
  const [importOptions, setImportOptions] = useState<ImportOptions>({
    maxColors: 10,
    brightness: 0,
    contrast: 0,
    dithering: false,
    removeConfetti: true,
    removeBackground: true,
    alphaThreshold: 128,
  });

  const [past, setPast] = useState<HistoryEntry[]>([]);
  const [future, setFuture] = useState<HistoryEntry[]>([]);

  const [mesh, setMesh] = useState<MeshGenerationResult | null>(() => {
    try {
      return generateTemplateMesh(
        initialTemplate.pattern,
        initialTemplate.geometry,
      );
    } catch {
      return null;
    }
  });
  const [isGeneratingMesh, setIsGeneratingMesh] = useState(false);
  const isFirstMeshEffectRef = useRef(true);

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const tr = useCallback(
    (key: string, fallback: string): string => {
      const val = t(lang, key);
      return val === key ? fallback : val;
    },
    [lang],
  );

  const showToast = useCallback(
    (type: ToastState['type'], message: string) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ id: Date.now(), type, message });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 3200);
    },
    [],
  );

  // Debounced 3D mesh generation (~50ms)
  useEffect(() => {
    if (isFirstMeshEffectRef.current) {
      isFirstMeshEffectRef.current = false;
      return;
    }

    setIsGeneratingMesh(true);
    const timer = window.setTimeout(() => {
      try {
        const nextMesh = generateTemplateMesh(pattern, geometry);
        setMesh(nextMesh);
      } catch (err) {
        showToast(
          'error',
          err instanceof Error ? err.message : 'Failed to generate 3D mesh.',
        );
      } finally {
        setIsGeneratingMesh(false);
      }
    }, 50);

    return () => window.clearTimeout(timer);
  }, [pattern, geometry, showToast]);

  const pushHistory = useCallback(
    (prevPattern: PatternGrid, prevPalette: PaletteEntry[]) => {
      setPast((prev) => [
        ...prev.slice(-(MAX_HISTORY - 1)),
        {
          pattern: clonePattern(prevPattern),
          palette: clonePalette(prevPalette),
        },
      ]);
      setFuture([]);
    },
    [],
  );

  const handleCommitPattern = useCallback(
    (nextPattern: PatternGrid, previousPattern?: PatternGrid) => {
      pushHistory(previousPattern ?? pattern, palette);
      setPattern(clonePattern(nextPattern));
    },
    [pattern, palette, pushHistory],
  );

  const handleUndo = useCallback(() => {
    if (past.length === 0) return;
    const prev = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [
      { pattern: clonePattern(pattern), palette: clonePalette(palette) },
      ...f.slice(0, MAX_HISTORY - 1),
    ]);
    setPattern(clonePattern(prev.pattern));
    setPalette(clonePalette(prev.palette));
    setSelectedColorIndex((idx) =>
      prev.palette.length === 0 ? -1 : Math.min(Math.max(0, idx), prev.palette.length - 1),
    );
  }, [past, pattern, palette]);

  const handleRedo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [
      ...p.slice(-(MAX_HISTORY - 1)),
      { pattern: clonePattern(pattern), palette: clonePalette(palette) },
    ]);
    setPattern(clonePattern(next.pattern));
    setPalette(clonePalette(next.palette));
    setSelectedColorIndex((idx) =>
      next.palette.length === 0 ? -1 : Math.min(Math.max(0, idx), next.palette.length - 1),
    );
  }, [future, pattern, palette]);

  // Global keyboard shortcuts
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

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((mod && key === 'y') || (mod && key === 'z' && e.shiftKey)) {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (!mod && !e.altKey) {
        if (key === 'f' && editMode === 'silhouette') {
          setActiveTool('freehand');
        } else if (key === 'v' && editMode === 'silhouette') {
          setActiveTool('spline-edit');
        } else if (key === 'b') {
          setActiveTool('pencil');
        } else if (key === 'e') {
          setActiveTool('eraser');
        } else if (key === 'g') {
          setActiveTool('fill');
        } else if (key === 'i' && editMode !== 'silhouette') {
          setActiveTool('eyedropper');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, editMode]);

  const handleEnterSilhouetteEdit = useCallback(() => {
    setEditMode('silhouette');
    setActiveTool('freehand');
    setGeometry((prev) =>
      prev.shape === 'contour' ? prev : { ...prev, shape: 'contour' },
    );
    setLayout((prev) => (prev === '3d' ? 'split' : prev));
  }, []);

  const handleEditModeChange = useCallback(
    (mode: EditMode) => {
      if (mode === 'silhouette') {
        handleEnterSilhouetteEdit();
      } else {
        setEditMode('stitches');
        setActiveTool((tool) =>
          tool === 'freehand' || tool === 'spline-edit' ? 'pencil' : tool,
        );
      }
    },
    [handleEnterSilhouetteEdit],
  );

  const handleToggleSilhouetteEdit = useCallback(() => {
    if (editMode === 'silhouette') {
      setEditMode('stitches');
      setActiveTool((tool) =>
        tool === 'freehand' || tool === 'spline-edit' ? 'pencil' : tool,
      );
    } else {
      handleEnterSilhouetteEdit();
    }
  }, [editMode, handleEnterSilhouetteEdit]);

  const handleResetSilhouette = useCallback(() => {
    const hasCustom = Boolean(pattern.customContour && pattern.customContour.length > 0);
    const hasPaths = Boolean(pattern.customPaths && pattern.customPaths.length > 0);
    if (!hasManualSilhouetteEdits(pattern) && !hasCustom && !hasPaths) return;
    handleCommitPattern(
      {
        ...pattern,
        silhouetteMask: undefined,
        customContour: undefined,
        customPaths: undefined,
      },
      pattern,
    );
    showToast('info', 'Manual silhouette edits reset to auto.');
  }, [pattern, handleCommitPattern, showToast]);

  // Starter Template Selection
  const handleSelectTemplate = (tpl: SampleTemplate) => {
    pushHistory(pattern, palette);
    setTitle(tpl.name);
    setActiveTemplateId(tpl.id);
    setPattern(clonePattern(tpl.pattern));
    setPalette(clonePalette(tpl.palette));
    setGeometry({ ...tpl.geometry });
    setSelectedColorIndex(tpl.palette.length > 0 ? 0 : -1);
    setEditMode('stitches');
    setActiveTool((tool) =>
      tool === 'freehand' || tool === 'spline-edit' ? 'pencil' : tool,
    );
    setSourceImage(null);
    setSourceImageName(null);
    showToast('success', `${tr('toast.templateLoaded', 'Template loaded')}: ${tpl.name}`);
  };

  // Grid Resize / Blank
  const handleResizeGrid = (width: number, height: number) => {
    if (width === pattern.width && height === pattern.height) return;
    pushHistory(pattern, palette);
    setPattern(resizePattern(pattern, width, height));
    showToast('info', `Grid resized to ${width} × ${height}`);
  };

  const handleNewBlankGrid = (width: number, height: number) => {
    pushHistory(pattern, palette);
    setPattern(createBlankPattern(width, height));
    setActiveTemplateId('');
    showToast('info', `Created blank ${width} × ${height} grid`);
  };

  // Image / SVG Import & Re-quantize
  const runQuantize = useCallback(
    (img: HTMLImageElement, opts: ImportOptions, width: number, height: number) => {
      const imgData = sampleImageToImageData(img, width, height);
      const result = quantizeImageToPattern(imgData, opts);
      pushHistory(pattern, palette);
      setPattern(result.pattern);
      setPalette(result.palette);
      setSelectedColorIndex(result.palette.length > 0 ? 0 : -1);
      setActiveTemplateId('');
      return result;
    },
    [pattern, palette, pushHistory],
  );

  const handleImportImageFile = async (
    file: File,
    width: number,
    height: number,
  ) => {
    try {
      const img = await loadImageSource(file);
      setSourceImage(img);
      setSourceImageName(file.name);

      // Compute aspect-matched grid dimensions on first import
      const ratio =
        img.naturalWidth > 0 && img.naturalHeight > 0
          ? img.naturalWidth / img.naturalHeight
          : width / Math.max(1, height);
      const targetW = Math.max(10, Math.min(80, width));
      const targetH = Math.max(10, Math.min(80, Math.round(targetW / ratio)));

      const result = runQuantize(img, importOptions, targetW, targetH);
      const hasEmpty = result.pattern.cells.some((c) => c < 0);
      const hasStitched = result.pattern.cells.some((c) => c >= 0);
      if (hasEmpty && hasStitched) {
        setGeometry((prev) => ({
          ...prev,
          shape: 'contour',
          holeMaskMode: 'pattern-only',
          patternMaskMarginCells: 0,
        }));
      }
      const baseName = file.name.replace(/\.[^.]+$/, '');
      if (baseName) setTitle(baseName);
      showToast('success', `Imported ${file.name} (${targetW}×${targetH})`);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Failed to import image.',
      );
    }
  };

  const handleRequantize = (
    opts: ImportOptions,
    width: number,
    height: number,
  ) => {
    if (!sourceImage) return;
    try {
      runQuantize(sourceImage, opts, width, height);
      showToast('success', 'Pattern re-quantized.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Failed to re-quantize image.',
      );
    }
  };

  // Palette Management
  const handleMergePaletteColor = (fromIndex: number, toIndex: number) => {
    pushHistory(pattern, palette);
    const merged = mergePaletteColor(pattern, palette, fromIndex, toIndex);
    setPattern(merged.pattern);
    setPalette(merged.palette);
    const adjustedTarget = toIndex > fromIndex ? toIndex - 1 : toIndex;
    setSelectedColorIndex(
      Math.max(0, Math.min(adjustedTarget, merged.palette.length - 1)),
    );
    showToast('info', 'Merged palette color.');
  };

  const handleRemovePaletteColor = (removeIndex: number) => {
    pushHistory(pattern, palette);
    const updated = removePaletteColor(pattern, palette, removeIndex);
    setPattern(updated.pattern);
    setPalette(updated.palette);
    if (updated.palette.length === 0) {
      setSelectedColorIndex(-1);
    } else if (selectedColorIndex >= updated.palette.length) {
      setSelectedColorIndex(updated.palette.length - 1);
    } else if (selectedColorIndex === removeIndex) {
      setSelectedColorIndex(Math.max(0, removeIndex - 1));
    }
  };

  const handleAddDmcColor = (color: DmcColor) => {
    const existingIdx = palette.findIndex(
      (entry) => entry.dmc.code.toLowerCase() === color.code.toLowerCase(),
    );
    if (existingIdx >= 0) {
      setSelectedColorIndex(existingIdx);
      setActiveTool('pencil');
      return;
    }

    pushHistory(pattern, palette);
    const nextIdx = palette.length;
    const nextEntry: PaletteEntry = {
      id: `pal-${Date.now()}-${color.code}`,
      dmc: color,
      symbolIndex: nextIdx,
    };
    const nextPalette = [...palette, nextEntry];
    setPalette(nextPalette);
    setSelectedColorIndex(nextIdx);
    setActiveTool('pencil');
  };

  // Project Save / Load JSON
  const handleSaveJson = () => {
    const snapshot: ProjectSnapshot = {
      version: 1,
      title,
      pattern,
      palette,
      geometry,
    };
    const json = serializeProject(snapshot);
    const blob = new Blob([json], { type: 'application/json' });
    downloadBlob(blob, `${slugifyFilename(title)}.stitchforge.json`);
    showToast('success', tr('toast.jsonDownloaded', 'Project JSON saved.'));
  };

  const handleLoadJson = async (file: File) => {
    try {
      const text = await file.text();
      const loaded = parseProject(text);
      pushHistory(pattern, palette);
      setTitle(loaded.title);
      setPattern(loaded.pattern);
      setPalette(loaded.palette);
      setGeometry(loaded.geometry);
      setSelectedColorIndex(loaded.palette.length > 0 ? 0 : -1);
      setActiveTemplateId('');
      setSourceImage(null);
      setSourceImageName(null);
      showToast('success', tr('toast.jsonLoaded', 'Project JSON loaded.'));
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : tr('toast.invalidJson', 'Invalid project JSON file.'),
      );
    }
  };

  // Export Binary STL & Step-by-step PDF
  const handleExportStl = () => {
    try {
      const activeMesh = mesh ?? generateTemplateMesh(pattern, geometry);
      exportMeshAsStl(
        activeMesh,
        `${slugifyFilename(title)}.stl`,
        `StitchForge 3D - ${title}`,
      );
      showToast('success', tr('toast.stlDownloaded', 'STL mesh exported successfully.'));
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Failed to export STL.',
      );
    }
  };

  const handleExportPdf = () => {
    try {
      const activeMesh = mesh ?? generateTemplateMesh(pattern, geometry);
      generateStitchingPdf({
        title: title || 'StitchForge Pattern',
        pattern,
        palette,
        geometry,
        meshStats: {
          boundsMm: activeMesh.boundsMm,
          holeCount: activeMesh.holeCount,
          minWallMm: activeMesh.minWallMm,
        },
        pageFormat,
        lang,
      });
      showToast('success', tr('toast.pdfDownloaded', 'PDF pattern chart exported successfully.'));
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Failed to export PDF.',
      );
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-950 text-slate-100">
      <HeaderBar
        title={title}
        onTitleChange={setTitle}
        activeTemplateId={activeTemplateId}
        onSelectTemplate={handleSelectTemplate}
        layout={layout}
        onLayoutChange={setLayout}
        lang={lang}
        onLangChange={setLang}
        pageFormat={pageFormat}
        onPageFormatChange={setPageFormat}
        onSaveJson={handleSaveJson}
        onLoadJson={handleLoadJson}
        onExportStl={handleExportStl}
        onExportPdf={handleExportPdf}
        canExportStl={!isGeneratingMesh && (mesh?.triangleCount ?? 0) > 0}
      />

      <main className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Studio Sidebar */}
        <aside className="w-80 xl:w-[336px] shrink-0 border-r border-slate-800 bg-slate-900/90 flex flex-col min-h-0">
          {/* Sidebar Tabs */}
          <div className="grid grid-cols-2 border-b border-slate-800 bg-slate-950/60 p-1 gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setLeftTab('pattern')}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                leftTab === 'pattern'
                  ? 'bg-indigo-500 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
              <span>Pattern & DMC</span>
            </button>

            <button
              type="button"
              onClick={() => setLeftTab('geometry')}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                leftTab === 'geometry'
                  ? 'bg-indigo-500 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>3D & Print</span>
            </button>
          </div>

          {/* Scrollable Sidebar Body */}
          <div className="flex-1 overflow-y-auto">
            {leftTab === 'pattern' ? (
              <ImportPalettePanel
                pattern={pattern}
                palette={palette}
                selectedColorIndex={selectedColorIndex}
                onSelectColor={setSelectedColorIndex}
                onResizeGrid={handleResizeGrid}
                onNewBlankGrid={handleNewBlankGrid}
                onImportImageFile={handleImportImageFile}
                onRequantize={handleRequantize}
                sourceImage={sourceImage}
                sourceImageName={sourceImageName}
                importOptions={importOptions}
                onImportOptionsChange={setImportOptions}
                onMergePaletteColor={handleMergePaletteColor}
                onRemovePaletteColor={handleRemovePaletteColor}
                onAddDmcColor={handleAddDmcColor}
                onEditSilhouette={handleEnterSilhouetteEdit}
                lang={lang}
              />
            ) : (
              <GeometryPanel
                geometry={geometry}
                onChange={setGeometry}
                boundsMm={mesh?.boundsMm}
                lang={lang}
                editMode={editMode}
                onToggleSilhouetteEdit={handleToggleSilhouetteEdit}
              />
            )}
          </div>
        </aside>

        {/* Main Studio Canvas + 3D Viewport */}
        <section className="flex-1 min-w-0 min-h-0 flex overflow-hidden">
          {(layout === 'split' || layout === '2d') && (
            <div
              className={`min-w-0 min-h-0 flex-1 ${
                layout === 'split' ? 'border-r border-slate-800' : ''
              }`}
            >
              <PatternEditorCanvas
                pattern={pattern}
                palette={palette}
                selectedColorIndex={selectedColorIndex}
                activeTool={activeTool}
                onToolChange={setActiveTool}
                onSelectColor={setSelectedColorIndex}
                onPreviewPattern={setPattern}
                onCommitPattern={handleCommitPattern}
                onUndo={handleUndo}
                onRedo={handleRedo}
                canUndo={past.length > 0}
                canRedo={future.length > 0}
                lang={lang}
                editMode={editMode}
                onEditModeChange={handleEditModeChange}
                templateShape={geometry.shape}
                silhouetteMarginCells={geometry.patternMaskMarginCells}
                onResetSilhouette={handleResetSilhouette}
              />
            </div>
          )}

          {(layout === 'split' || layout === '3d') && (
            <div className="min-w-0 min-h-0 flex-1">
              <Viewport3D
                mesh={mesh}
                pattern={pattern}
                palette={palette}
                geometry={geometry}
                lang={lang}
                isGenerating={isGeneratingMesh}
              />
            </div>
          )}
        </section>
      </main>

      {/* Toast Notification */}
      {toast && (
        <div
          key={toast.id}
          className={`fixed bottom-4 right-4 z-50 flex items-center gap-2 px-3.5 py-2.5 rounded-lg border shadow-xl text-xs font-medium backdrop-blur transition-all ${
            toast.type === 'error'
              ? 'bg-rose-950/90 border-rose-500/50 text-rose-200'
              : toast.type === 'success'
                ? 'bg-emerald-950/90 border-emerald-500/50 text-emerald-200'
                : 'bg-slate-900/95 border-indigo-500/40 text-slate-200'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <Box className="w-4 h-4 text-indigo-400 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default App;
