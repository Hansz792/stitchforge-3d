import React, { useRef } from 'react';
import {
  Box,
  Columns2,
  Download,
  FileJson,
  FileText,
  FolderOpen,
  Grid3X3,
  Languages,
  Sparkles,
} from 'lucide-react';
import type {
  Language,
  PageFormat,
  SampleTemplate,
  ViewLayout,
} from '../types/project';
import { SAMPLE_TEMPLATES } from '../data/sampleTemplates';
import { t } from '../lib/i18n';

export interface HeaderBarProps {
  title: string;
  onTitleChange: (title: string) => void;
  activeTemplateId: string;
  onSelectTemplate: (template: SampleTemplate) => void;
  layout: ViewLayout;
  onLayoutChange: (layout: ViewLayout) => void;
  lang: Language;
  onLangChange: (lang: Language) => void;
  pageFormat: PageFormat;
  onPageFormatChange: (format: PageFormat) => void;
  onSaveJson: () => void;
  onLoadJson: (file: File) => void;
  onExportStl: () => void;
  onExportPdf: () => void;
  canExportStl: boolean;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  title,
  onTitleChange,
  activeTemplateId,
  onSelectTemplate,
  layout,
  onLayoutChange,
  lang,
  onLangChange,
  pageFormat,
  onPageFormatChange,
  onSaveJson,
  onLoadJson,
  onExportStl,
  onExportPdf,
  canExportStl,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const tr = (key: string, fallback: string): string => {
    const val = t(lang, key);
    return val === key ? fallback : val;
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onLoadJson(file);
    }
    e.target.value = '';
  };

  return (
    <header className="h-13 shrink-0 border-b border-slate-800 bg-slate-900/95 px-3 flex items-center justify-between gap-2 select-none backdrop-blur">
      {/* Left: Brand + Title + Template Selector */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 via-indigo-600 to-violet-600 flex items-center justify-center shadow-md shadow-indigo-500/25 ring-1 ring-white/15">
            <Grid3X3 className="w-4 h-4 text-white" />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-sm tracking-tight text-slate-100 whitespace-nowrap">
              {tr('app.title', 'StitchForge 3D')}
            </span>
            <span className="px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
              MVP
            </span>
          </div>
        </div>

        <div className="h-5 w-px bg-slate-800 hidden sm:block" />

        {/* Project Title */}
        <input
          type="text"
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          placeholder={tr('grid.projectTitle', 'Project Title')}
          title={tr('grid.projectTitle', 'Project Title')}
          className="bg-slate-950/80 border border-slate-800 hover:border-slate-700 focus:border-indigo-500 focus:outline-none rounded-md px-2.5 py-1 text-xs font-medium text-slate-100 w-32 sm:w-44 transition-colors"
        />

        {/* Starter Template Picker */}
        <div className="hidden md:flex items-center gap-1.5 bg-slate-950/70 border border-slate-800 rounded-md px-2 py-1">
          <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <select
            aria-label={tr('header.templates', 'Starter Templates')}
            title={tr('header.templates', 'Starter Templates')}
            value={activeTemplateId}
            onChange={(e) => {
              const found = SAMPLE_TEMPLATES.find((tpl) => tpl.id === e.target.value);
              if (found) onSelectTemplate(found);
            }}
            className="bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer pr-1"
          >
            <option value="" disabled className="bg-slate-900 text-slate-400">
              {tr('header.templates', 'Templates')}
            </option>
            {SAMPLE_TEMPLATES.map((tpl) => (
              <option key={tpl.id} value={tpl.id} className="bg-slate-900 text-slate-100">
                {tpl.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Center: View Layout Switcher */}
      <div className="flex items-center bg-slate-950/90 border border-slate-800 rounded-lg p-0.5 shrink-0">
        {(
          [
            { id: 'split', label: tr('layout.split', 'Split'), Icon: Columns2 },
            { id: '2d', label: tr('layout.2d', '2D'), Icon: Grid3X3 },
            { id: '3d', label: tr('layout.3d', '3D'), Icon: Box },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = layout === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onLayoutChange(id)}
              title={label}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                active
                  ? 'bg-indigo-500 text-white shadow-sm shadow-indigo-500/30'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">{label}</span>
            </button>
          );
        })}
      </div>

      {/* Right: Project IO, Lang, Page Format & Primary Exports */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onSaveJson}
          title={tr('header.exportJson', 'Save JSON')}
          className="flex items-center gap-1 px-2 py-1.5 rounded-md border border-slate-800 bg-slate-950/70 hover:bg-slate-800 text-slate-300 hover:text-white text-xs font-medium transition-colors cursor-pointer"
        >
          <FileJson className="w-3.5 h-3.5 text-slate-400" />
          <span className="hidden xl:inline">.json</span>
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title={tr('header.importJson', 'Load JSON')}
          className="flex items-center gap-1 px-2 py-1.5 rounded-md border border-slate-800 bg-slate-950/70 hover:bg-slate-800 text-slate-300 hover:text-white text-xs font-medium transition-colors cursor-pointer"
        >
          <FolderOpen className="w-3.5 h-3.5 text-slate-400" />
          <span className="hidden xl:inline">{tr('header.importJson', 'Load')}</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleFileChange}
          className="hidden"
        />

        {/* Language Toggle */}
        <button
          type="button"
          onClick={() => onLangChange(lang === 'en' ? 'hu' : 'en')}
          title={tr('header.language', 'Language')}
          className="flex items-center gap-1 px-2 py-1.5 rounded-md border border-slate-800 bg-slate-950/70 hover:bg-slate-800 text-slate-200 text-xs font-semibold uppercase tracking-wide transition-colors cursor-pointer"
        >
          <Languages className="w-3.5 h-3.5 text-indigo-400" />
          <span>{lang.toUpperCase()}</span>
        </button>

        {/* Page Format */}
        <select
          aria-label={tr('pdf.pageFormat', 'Page Format')}
          title={tr('pdf.pageFormat', 'Page Format')}
          value={pageFormat}
          onChange={(e) => onPageFormatChange(e.target.value as PageFormat)}
          className="bg-slate-950/80 border border-slate-800 hover:border-slate-700 rounded-md px-2 py-1.5 text-xs font-medium text-slate-200 focus:outline-none cursor-pointer"
        >
          <option value="a4" className="bg-slate-900">
            A4
          </option>
          <option value="letter" className="bg-slate-900">
            Letter
          </option>
        </select>

        <div className="h-5 w-px bg-slate-800 mx-0.5" />

        {/* Export STL */}
        <button
          type="button"
          onClick={onExportStl}
          disabled={!canExportStl}
          title={tr('header.exportStl', 'Export STL')}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-indigo-500 hover:bg-indigo-400 disabled:opacity-45 disabled:pointer-events-none text-white text-xs font-semibold shadow-sm shadow-indigo-500/25 transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{tr('header.exportStl', 'Export STL')}</span>
        </button>

        {/* Export PDF */}
        <button
          type="button"
          onClick={onExportPdf}
          title={tr('header.exportPdf', 'Export PDF')}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold shadow-sm shadow-emerald-500/20 transition-colors cursor-pointer"
        >
          <FileText className="w-3.5 h-3.5" />
          <span>{tr('header.exportPdf', 'Export PDF')}</span>
        </button>
      </div>
    </header>
  );
};
