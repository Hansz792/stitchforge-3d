import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  KeyRound,
  Layers,
  Printer,
  Scissors,
  ShieldAlert,
  Square,
} from 'lucide-react';
import type {
  AttachmentType,
  EditMode,
  GeometrySettings,
  HoleMaskMode,
  HoleShape,
  Language,
  PrinterPresetId,
  TemplateShape,
} from '../types/project';
import { COUNT_PRESETS, PRINTER_PRESETS } from '../data/sampleTemplates';
import { computeMinWallMm } from '../lib/patternUtils';
import { t } from '../lib/i18n';

export interface GeometryPanelProps {
  geometry: GeometrySettings;
  onChange: (next: GeometrySettings) => void;
  boundsMm?: { width: number; height: number; depth: number };
  lang: Language;
  editMode?: EditMode;
  onToggleSilhouetteEdit?: () => void;
}

const FILAMENT_SWATCHES = [
  { hex: '#f1efe9', name: 'Matte Ivory' },
  { hex: '#ffffff', name: 'Snow White' },
  { hex: '#1e293b', name: 'Charcoal' },
  { hex: '#0f766e', name: 'Pine Teal' },
  { hex: '#c2410c', name: 'Terracotta' },
  { hex: '#4338ca', name: 'Indigo' },
  { hex: '#d4a373', name: 'Natural Kraft' },
];

export const GeometryPanel: React.FC<GeometryPanelProps> = ({
  geometry,
  onChange,
  boundsMm,
  lang,
  editMode,
  onToggleSilhouetteEdit,
}) => {
  const tr = (key: string, fallback: string): string => {
    const val = t(lang, key);
    return val === key ? fallback : val;
  };

  const update = <K extends keyof GeometrySettings>(
    key: K,
    value: GeometrySettings[K],
  ) => {
    onChange({ ...geometry, [key]: value });
  };

  const minWallMm = computeMinWallMm(geometry);
  const wallStatus =
    minWallMm >= 1.0
      ? 'optimal'
      : minWallMm >= 0.8
        ? 'tight'
        : 'thin';

  const activePreset = COUNT_PRESETS.find(
    (p) =>
      Math.abs(p.pitchMm - geometry.pitchMm) < 0.02 &&
      Math.abs(p.holeDiameterMm - geometry.holeDiameterMm) < 0.02,
  );

  const bedInfo = PRINTER_PRESETS[geometry.printerPreset];
  const bedWidth =
    geometry.printerPreset === 'custom' ? geometry.customBedMm : bedInfo.bedWidthMm;
  const bedDepth =
    geometry.printerPreset === 'custom' ? geometry.customBedMm : bedInfo.bedDepthMm;

  const fitsBed =
    !boundsMm || (boundsMm.width <= bedWidth && boundsMm.height <= bedDepth);

  return (
    <div className="flex flex-col gap-3.5 p-3 text-xs">
      {/* Count / Pitch Presets */}
      <section className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {tr('geometry.countPreset', 'Count / Pitch Preset')}
          </span>
          <span className="text-[11px] text-slate-500 tabular-nums">
            {(25.4 / geometry.pitchMm).toFixed(1)} ct
          </span>
        </div>
        <div className="grid grid-cols-5 gap-1">
          {COUNT_PRESETS.map((preset) => {
            const isSelected = activePreset?.id === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  onChange({
                    ...geometry,
                    pitchMm: preset.pitchMm,
                    holeDiameterMm: preset.holeDiameterMm,
                  })
                }
                className={`py-1.5 px-1 rounded-md text-[11px] font-semibold border transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-indigo-500/20 border-indigo-500 text-indigo-300 shadow-sm'
                    : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
          <div
            className={`py-1.5 px-1 rounded-md text-[11px] font-semibold border text-center ${
              !activePreset
                ? 'bg-indigo-500/20 border-indigo-500 text-indigo-300'
                : 'bg-slate-950/40 border-slate-800/70 text-slate-500'
            }`}
          >
            Custom
          </div>
        </div>
      </section>

      {/* Pitch & Hole Geometry */}
      <section className="space-y-2.5 rounded-lg border border-slate-800/90 bg-slate-950/50 p-2.5">
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label className="text-slate-300 font-medium">
              {tr('geometry.pitch', 'Pitch (mm)')}
            </label>
            <span className="font-mono text-emerald-400 tabular-nums font-semibold">
              {geometry.pitchMm.toFixed(2)} mm
            </span>
          </div>
          <input
            type="range"
            min={1.8}
            max={5.0}
            step={0.05}
            value={geometry.pitchMm}
            onChange={(e) => update('pitchMm', parseFloat(e.target.value))}
            className="w-full"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label className="text-slate-300 font-medium">
              {tr('geometry.holeDiameter', 'Hole Diameter (mm)')}
            </label>
            <span className="font-mono text-emerald-400 tabular-nums font-semibold">
              {geometry.holeDiameterMm.toFixed(2)} mm
            </span>
          </div>
          <input
            type="range"
            min={0.8}
            max={2.4}
            step={0.05}
            value={geometry.holeDiameterMm}
            onChange={(e) => update('holeDiameterMm', parseFloat(e.target.value))}
            className="w-full"
          />
        </div>

        {/* Hole Shape */}
        <div className="space-y-1 pt-0.5">
          <span className="text-slate-400 text-[11px] font-medium block">
            {tr('geometry.holeShape', 'Hole Shape')}
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: 'circle', label: tr('geometry.holeShape.circle', 'Circle'), Icon: Circle },
                {
                  id: 'rounded-square',
                  label: tr('geometry.holeShape.roundedSquare', 'Rounded Sq.'),
                  Icon: Square,
                },
              ] as { id: HoleShape; label: string; Icon: React.FC<{ className?: string }> }[]
            ).map(({ id, label, Icon }) => {
              const active = geometry.holeShape === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => update('holeShape', id)}
                  className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-indigo-500/20 border-indigo-500 text-indigo-200'
                      : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* FDM 0.4mm Wall Thickness Status Card */}
      <section
        className={`rounded-lg border p-2.5 space-y-1 transition-colors ${
          wallStatus === 'optimal'
            ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
            : wallStatus === 'tight'
              ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
              : 'bg-rose-500/12 border-rose-500/45 text-rose-200'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold">
            {wallStatus === 'optimal' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : wallStatus === 'tight' ? (
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span className="text-[11px]">FDM 0.4 mm Wall Check</span>
          </div>
          <span className="font-mono font-bold tabular-nums text-xs">
            {minWallMm.toFixed(2)} mm
          </span>
        </div>

        <div className="flex items-center justify-between text-[11px]">
          <span
            className={`inline-flex items-center px-1.5 py-0.5 rounded font-semibold ${
              wallStatus === 'optimal'
                ? 'bg-emerald-500/20 text-emerald-300'
                : wallStatus === 'tight'
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-rose-500/25 text-rose-300'
            }`}
          >
            {wallStatus === 'optimal'
              ? 'Optimal (>= 2 walls)'
              : wallStatus === 'tight'
                ? 'Tight (2 walls min)'
                : 'Too Thin (< 0.8 mm)'}
          </span>
          <span className="text-[10px] opacity-80">
            Pitch − Hole
          </span>
        </div>

        {wallStatus === 'thin' && (
          <p className="text-[11px] leading-snug text-rose-300/95 pt-0.5">
            {tr(
              'status.wallWarning',
              'Walls may fail to slice with a 0.4 mm nozzle. Increase Pitch or reduce Hole Diameter.',
            )}
          </p>
        )}
      </section>

      {/* Plate & Rim Dimensions */}
      <section className="space-y-2.5 rounded-lg border border-slate-800/90 bg-slate-950/50 p-2.5">
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label className="text-slate-300 font-medium">
              {tr('geometry.plateThickness', 'Plate Thickness (mm)')}
            </label>
            <span className="font-mono text-slate-200 tabular-nums">
              {geometry.plateThicknessMm.toFixed(1)} mm
            </span>
          </div>
          <input
            type="range"
            min={1.0}
            max={3.0}
            step={0.1}
            value={geometry.plateThicknessMm}
            onChange={(e) => update('plateThicknessMm', parseFloat(e.target.value))}
            className="w-full"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label className="text-slate-300 font-medium">
              {tr('geometry.borderWidth', 'Border Width (mm)')}
            </label>
            <span className="font-mono text-slate-200 tabular-nums">
              {geometry.borderWidthMm.toFixed(1)} mm
            </span>
          </div>
          <input
            type="range"
            min={0.6}
            max={12.0}
            step={0.2}
            value={geometry.borderWidthMm}
            onChange={(e) => update('borderWidthMm', parseFloat(e.target.value))}
            className="w-full"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label className="text-slate-300 font-medium">
              {tr('geometry.frameHeight', 'Raised Rim Height (mm)')}
            </label>
            <span className="font-mono text-slate-200 tabular-nums">
              {geometry.frameHeightMm.toFixed(1)} mm
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={3.0}
            step={0.1}
            value={geometry.frameHeightMm}
            onChange={(e) => update('frameHeightMm', parseFloat(e.target.value))}
            className="w-full"
          />
        </div>
      </section>

      {/* Outer Shape & Attachment */}
      <section className="space-y-2.5 rounded-lg border border-slate-800/90 bg-slate-950/50 p-2.5">
        <div className="space-y-1">
          <span className="text-slate-400 text-[11px] font-medium block">
            {tr('geometry.shape', 'Outer Shape')}
          </span>
          <div className="grid grid-cols-2 gap-1">
            {(
              [
                { id: 'contour', label: tr('geometry.shape.contour', 'Silhouette') },
                { id: 'rounded', label: tr('geometry.shape.rounded', 'Rounded') },
                { id: 'rectangle', label: tr('geometry.shape.rectangle', 'Rectangle') },
                { id: 'circle', label: tr('geometry.shape.circle', 'Circle') },
              ] as { id: TemplateShape; label: string }[]
            ).map(({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => update('shape', id)}
                className={`py-1.5 px-1.5 rounded-md border text-[11px] font-medium transition-colors cursor-pointer truncate ${
                  geometry.shape === id
                    ? 'bg-indigo-500/20 border-indigo-500 text-indigo-200'
                    : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {geometry.shape === 'contour' && (
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-slate-300 font-medium">
                {tr('geometry.extraHoleRows', 'Extra Hole Rows')}
              </label>
              <span className="font-mono text-emerald-400 tabular-nums">
                +{geometry.patternMaskMarginCells}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={4}
              step={1}
              value={geometry.patternMaskMarginCells}
              onChange={(e) =>
                update('patternMaskMarginCells', parseInt(e.target.value, 10))
              }
              className="w-full"
            />
            {onToggleSilhouetteEdit && (
              <button
                type="button"
                onClick={onToggleSilhouetteEdit}
                className={`w-full mt-1.5 flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md border text-[11px] font-semibold transition-colors cursor-pointer ${
                  editMode === 'silhouette'
                    ? 'bg-emerald-500/20 border-emerald-500 text-emerald-200 shadow-sm'
                    : 'bg-slate-900/80 border-slate-700 text-slate-200 hover:border-emerald-500/60 hover:text-emerald-200'
                }`}
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>{tr('editor.editSilhouetteByHand', 'Edit Silhouette by Hand')}</span>
              </button>
            )}
          </div>
        )}

        {geometry.shape === 'rounded' && (
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-slate-300 font-medium">
                {tr('geometry.cornerRadius', 'Corner Radius (mm)')}
              </label>
              <span className="font-mono text-slate-200 tabular-nums">
                {geometry.cornerRadiusMm.toFixed(1)} mm
              </span>
            </div>
            <input
              type="range"
              min={1.0}
              max={16.0}
              step={0.5}
              value={geometry.cornerRadiusMm}
              onChange={(e) => update('cornerRadiusMm', parseFloat(e.target.value))}
              className="w-full"
            />
          </div>
        )}

        <div className="space-y-1">
          <span className="text-slate-400 text-[11px] font-medium flex items-center gap-1">
            <KeyRound className="w-3 h-3 text-slate-500" />
            {tr('geometry.attachment', 'Attachment')}
          </span>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { id: 'none', label: tr('geometry.attachment.none', 'None') },
                { id: 'keychain', label: tr('geometry.attachment.keychain', 'Keychain') },
                { id: 'hanger', label: tr('geometry.attachment.hanger', 'Wall Hanger') },
              ] as { id: AttachmentType; label: string }[]
            ).map(({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => update('attachment', id)}
                className={`py-1.5 px-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer truncate ${
                  geometry.attachment === id
                    ? 'bg-indigo-500/20 border-indigo-500 text-indigo-200'
                    : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {geometry.attachment !== 'none' && (() => {
          const currentAngle = geometry.attachmentAngleDeg ?? 90;
          const roundedAngle = Math.round(currentAngle);
          const compassCells: Array<{ angle: number; arrow: string } | null> = [
            { angle: 135, arrow: '↖' },
            { angle: 90, arrow: '↑' },
            { angle: 45, arrow: '↗' },
            { angle: 180, arrow: '←' },
            null,
            { angle: 0, arrow: '→' },
            { angle: 225, arrow: '↙' },
            { angle: 270, arrow: '↓' },
            { angle: 315, arrow: '↘' },
          ];

          return (
            <div className="space-y-2 pt-1.5 border-t border-slate-800/70">
              <div className="flex items-center justify-between">
                <span className="text-slate-400 text-[11px] font-medium">
                  {tr('geometry.attachmentPosition', 'Hole Position')}
                </span>
                <span className="font-mono text-emerald-400 tabular-nums font-semibold">
                  {roundedAngle}°
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1 max-w-[128px] mx-auto">
                {compassCells.map((cell, idx) => {
                  if (!cell) {
                    return (
                      <div
                        key={`center-${idx}`}
                        className="flex items-center justify-center rounded-md border border-slate-800/60 bg-slate-900/40 text-[10px] font-mono text-slate-400 tabular-nums h-7"
                      >
                        {roundedAngle}°
                      </div>
                    );
                  }
                  const active = roundedAngle === cell.angle;
                  return (
                    <button
                      key={cell.angle}
                      type="button"
                      title={`${cell.angle}°`}
                      onClick={() => update('attachmentAngleDeg', cell.angle)}
                      className={`h-7 rounded-md border text-xs font-medium flex items-center justify-center transition-colors cursor-pointer ${
                        active
                          ? 'bg-indigo-500/25 border-indigo-500 text-indigo-200'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                      }`}
                    >
                      {cell.arrow}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-slate-300 font-medium">
                    {tr('geometry.angle', 'Angle')}
                  </label>
                  <span className="font-mono text-slate-200 tabular-nums">
                    {roundedAngle}°
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={355}
                  step={5}
                  value={currentAngle}
                  onChange={(e) => update('attachmentAngleDeg', parseFloat(e.target.value))}
                  className="w-full"
                />
              </div>
            </div>
          );
        })()}

        {/* Hole Mask */}
        <div className="space-y-1.5 pt-0.5">
          <span className="text-slate-400 text-[11px] font-medium flex items-center gap-1">
            <Layers className="w-3 h-3 text-slate-500" />
            {tr('geometry.holeMask', 'Hole Mask')}
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: 'full', label: tr('geometry.holeMask.full', 'Full Grid') },
                {
                  id: 'pattern-only',
                  label: tr('geometry.holeMask.patternOnly', 'Pattern Only'),
                },
              ] as { id: HoleMaskMode; label: string }[]
            ).map(({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => update('holeMaskMode', id)}
                className={`py-1.5 px-2 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                  geometry.holeMaskMode === id
                    ? 'bg-indigo-500/20 border-indigo-500 text-indigo-200'
                    : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {geometry.shape === 'contour' ? (
            <p className="text-[11px] text-slate-400 pt-0.5">
              {tr('geometry.silhouetteNote', 'Silhouette follows stitched pattern')}
            </p>
          ) : (
            geometry.holeMaskMode === 'pattern-only' && (
              <div className="space-y-1 pt-1">
                <div className="flex items-center justify-between">
                  <label className="text-slate-300 font-medium">
                    {tr('geometry.maskMargin', 'Mask Margin (cells)')}
                  </label>
                  <span className="font-mono text-emerald-400 tabular-nums">
                    +{geometry.patternMaskMarginCells}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={4}
                  step={1}
                  value={geometry.patternMaskMarginCells}
                  onChange={(e) =>
                    update('patternMaskMarginCells', parseInt(e.target.value, 10))
                  }
                  className="w-full"
                />
              </div>
            )
          )}
        </div>
      </section>

      {/* Filament Color */}
      <section className="space-y-2 rounded-lg border border-slate-800/90 bg-slate-950/50 p-2.5">
        <div className="flex items-center justify-between">
          <span className="text-slate-300 font-medium">
            {tr('geometry.filamentColor', 'Filament Color')}
          </span>
          <span className="font-mono text-[11px] text-slate-400 uppercase">
            {geometry.filamentColor}
          </span>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {FILAMENT_SWATCHES.map((swatch) => {
            const active =
              geometry.filamentColor.toLowerCase() === swatch.hex.toLowerCase();
            return (
              <button
                key={swatch.hex}
                type="button"
                title={swatch.name}
                onClick={() => update('filamentColor', swatch.hex)}
                className={`w-6 h-6 rounded-full border transition-transform cursor-pointer ${
                  active
                    ? 'ring-2 ring-indigo-400 ring-offset-2 ring-offset-slate-950 scale-110 border-white/60'
                    : 'border-slate-700 hover:scale-105'
                }`}
                style={{ backgroundColor: swatch.hex }}
              />
            );
          })}
          <label
            title="Custom filament color"
            className="w-6 h-6 rounded-full border border-dashed border-slate-600 hover:border-slate-400 flex items-center justify-center overflow-hidden cursor-pointer relative ml-auto"
          >
            <input
              type="color"
              value={geometry.filamentColor}
              onChange={(e) => update('filamentColor', e.target.value)}
              className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
            />
            <span
              className="w-3.5 h-3.5 rounded-full border border-white/20"
              style={{ backgroundColor: geometry.filamentColor }}
            />
          </label>
        </div>
      </section>

      {/* Printer Build Plate Check */}
      <section className="space-y-2 rounded-lg border border-slate-800/90 bg-slate-950/50 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-slate-300 font-medium flex items-center gap-1.5">
            <Printer className="w-3.5 h-3.5 text-indigo-400" />
            {tr('geometry.printerPreset', 'Build Plate Check')}
          </span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
              fitsBed
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
            }`}
          >
            {fitsBed ? 'PASS' : 'OVERFLOW'}
          </span>
        </div>

        <select
          value={geometry.printerPreset}
          onChange={(e) => update('printerPreset', e.target.value as PrinterPresetId)}
          className="w-full bg-slate-900 border border-slate-800 rounded-md px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
        >
          <option value="a1-mini">Bambu A1 mini (180×180 mm)</option>
          <option value="a1-p1-x1">Bambu A1 / P1S / X1C (256×256 mm)</option>
          <option value="custom">Custom Bed</option>
        </select>

        {geometry.printerPreset === 'custom' && (
          <div className="flex items-center justify-between gap-2">
            <label className="text-slate-400 text-[11px]">
              {tr('geometry.customBed', 'Bed Size (mm)')}
            </label>
            <input
              type="number"
              min={80}
              max={600}
              step={5}
              value={geometry.customBedMm}
              onChange={(e) =>
                update(
                  'customBedMm',
                  Math.max(80, Math.min(600, parseInt(e.target.value, 10) || 256)),
                )
              }
              className="w-24 bg-slate-900 border border-slate-800 rounded px-2 py-1 text-xs font-mono text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>
        )}

        {boundsMm && (
          <div className="flex items-center justify-between text-[11px] text-slate-400 pt-0.5 tabular-nums">
            <span>
              Plate: <strong className="text-slate-200">{boundsMm.width.toFixed(1)} × {boundsMm.height.toFixed(1)} mm</strong>
            </span>
            <span>
              Bed: {bedWidth} × {bedDepth} mm
            </span>
          </div>
        )}
      </section>
    </div>
  );
};
