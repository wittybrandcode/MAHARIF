import { useMemo, useRef, useState } from 'react';
import {
  Check,
  Code,
  Copy,
  FileCode,
  Play,
  Plus,
  Trash,
  Warning,
  XCircle,
} from '@phosphor-icons/react';
import {
  parseCustomFea,
  type CustomFeaDiagnostic,
} from '../../domain/shaping/customFeaParser';
import {
  CUSTOM_FEA_TEMPLATES,
  buildFeaTemplateForProject,
  generateCompiledFeaSource,
  type CustomFeaTemplateId,
} from '../../domain/shaping/customFeaTemplates';
import type { FontProject, OpenTypeFeatureTag, ShapingConfig } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { StudioCheckbox } from '../ui/StudioCheckbox';
import { StudioSearchInput } from '../ui/StudioSearchInput';

interface CustomFeaEditorPanelProps {
  project: FontProject;
  onUpdateShaping: (config: ShapingConfig) => void;
  onEnablePreviewFeature?: (tag: OpenTypeFeatureTag) => void;
  onBuildLocalFontProof?: () => Promise<void>;
  buildingLocalFont?: boolean;
}

export function CustomFeaEditorPanel({
  project,
  onUpdateShaping,
  onEnablePreviewFeature,
  onBuildLocalFontProof,
  buildingLocalFont = false,
}: CustomFeaEditorPanelProps) {
  const { locale, tr } = useUiLocale();
  const sc = project.shapingConfig;
  const feaCode = sc.customFeaCode ?? '';
  const feaEnabled = sc.enableCustomFea ?? true;

  const [viewMode, setViewMode] = useState<'editor' | 'compiled'>('editor');
  const [glyphFilter, setGlyphFilter] = useState('');
  const [copiedCompiled, setCopiedCompiled] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  const availableGlyphNames = useMemo(
    () => new Set(project.glyphs.map((g) => g.productionName)),
    [project.glyphs],
  );

  const parsed = useMemo(
    () => parseCustomFea(feaCode, availableGlyphNames),
    [availableGlyphNames, feaCode],
  );

  const lineSeverityMap = useMemo(() => {
    const map = new Map<number, 'error' | 'warning'>();
    for (const d of parsed.diagnostics) {
      const existing = map.get(d.line);
      if (d.severity === 'error' || !existing) {
        map.set(d.line, d.severity);
      }
    }
    return map;
  }, [parsed.diagnostics]);

  const compiledFeaSource = useMemo(
    () => (viewMode === 'compiled' ? generateCompiledFeaSource(project) : ''),
    [project, viewMode],
  );

  const quickGlyphs = useMemo(() => {
    const q = glyphFilter.trim().toLowerCase();
    const list = q
      ? project.glyphs.filter(
          (g) =>
            g.productionName.toLowerCase().includes(q) ||
            g.baseChar.includes(q) ||
            g.arabicName.includes(q),
        )
      : project.glyphs.filter(
          (g) =>
            g.category === 'alternates' ||
            g.category === 'ligatures' ||
            g.form === 'initial' ||
            g.form === 'final',
        );
    return list.slice(0, 10);
  }, [glyphFilter, project.glyphs]);

  const lineCount = Math.max(8, feaCode.split('\n').length);

  const updateFeaCode = (nextCode: string, enable?: boolean) => {
    onUpdateShaping({
      ...sc,
      customFeaCode: nextCode,
      enableCustomFea: enable ?? sc.enableCustomFea ?? true,
    });
  };

  const handleInsertTemplate = (templateId: CustomFeaTemplateId, featureTag: string) => {
    const snippet = buildFeaTemplateForProject(templateId, project);
    const nextCode = feaCode.trim() ? `${feaCode.trimEnd()}\n\n${snippet}\n` : `${snippet}\n`;
    updateFeaCode(nextCode, true);
    setViewMode('editor');
    onEnablePreviewFeature?.(featureTag as OpenTypeFeatureTag);
  };

  const handleInsertGlyphAtCursor = (glyphName: string) => {
    const el = textareaRef.current;
    if (!el) {
      updateFeaCode(feaCode ? `${feaCode} ${glyphName}` : glyphName);
      return;
    }
    const start = el.selectionStart ?? feaCode.length;
    const end = el.selectionEnd ?? feaCode.length;
    const before = feaCode.slice(0, start);
    const after = feaCode.slice(end);
    const needsLeadingSpace = before.length > 0 && !/[\s\[{]$/.test(before);
    const inserted = `${needsLeadingSpace ? ' ' : ''}${glyphName}`;
    const nextCode = `${before}${inserted}${after}`;
    updateFeaCode(nextCode);

    const nextCaret = start + inserted.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextCaret, nextCaret);
    });
  };

  const handleJumpToDiagnostic = (diag: CustomFeaDiagnostic) => {
    setViewMode('editor');
    const el = textareaRef.current;
    if (!el) return;
    const lines = feaCode.split('\n');
    let offset = 0;
    for (let i = 0; i < Math.min(diag.line - 1, lines.length); i += 1) {
      offset += lines[i].length + 1;
    }
    const colOffset = Math.max(0, diag.column - 1);
    const lineEnd = offset + (lines[diag.line - 1]?.length ?? 0);
    const caret = Math.min(offset + colOffset, lineEnd);
    el.focus();
    el.setSelectionRange(caret, lineEnd);
  };

  const handleCompileAndTest = async () => {
    for (const feat of parsed.stats.featuresUsed) {
      onEnablePreviewFeature?.(feat as OpenTypeFeatureTag);
    }
    if (onBuildLocalFontProof) {
      await onBuildLocalFontProof();
    }
  };

  const handleCopyCompiled = async () => {
    if (!compiledFeaSource) return;
    try {
      await navigator.clipboard.writeText(compiledFeaSource);
      setCopiedCompiled(true);
      setTimeout(() => setCopiedCompiled(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted iframe
    }
  };

  return (
    <div
      data-testid="custom-fea-editor-panel"
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className="space-y-3"
    >
      {/* Top Bar: Enable toggle, status summary, HarfBuzz test & Compiled FEA toggle */}
      <div className="bg-surface-panel border border-line-default rounded-none px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex items-center gap-2 text-xs text-ink-primary cursor-pointer">
          <StudioCheckbox
            data-testid="fea-enable-toggle"
            checked={feaEnabled}
            onChange={(e) =>
              onUpdateShaping({
                ...sc,
                enableCustomFea: e.target.checked,
              })
            }
          />
          <span className="font-semibold">
            {tr('Compile Custom FEA into GSUB', 'تضمين كود FEA المخصص في جدول GSUB')}
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-1.5">
          {onBuildLocalFontProof && (
            <button
              type="button"
              data-testid="fea-test-harfbuzz-btn"
              disabled={buildingLocalFont || parsed.errorCount > 0}
              onClick={() => void handleCompileAndTest()}
              className="studio-btn-primary h-7 px-2.5 text-[11px] font-semibold rounded-none inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Play weight="fill" className="w-3 h-3" />
              <span>
                {buildingLocalFont
                  ? tr('Compiling…', 'جارٍ التجميع…')
                  : tr('Test in HarfBuzz', 'اختبار في HarfBuzz')}
              </span>
            </button>
          )}
          <button
            type="button"
            data-testid="fea-toggle-compiled-btn"
            onClick={() => setViewMode((m) => (m === 'editor' ? 'compiled' : 'editor'))}
            className={`h-7 px-2.5 text-[11px] font-medium rounded-none border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              viewMode === 'compiled'
                ? 'bg-accent-surface border-accent-border text-accent-primary'
                : 'studio-btn text-ink-secondary'
            }`}
          >
            <FileCode className="w-3.5 h-3.5" />
            <span>
              {viewMode === 'compiled'
                ? tr('Back to Editor', 'العودة للمحرر')
                : tr('View Compiled FEA', 'معاينة الكود المولَّد')}
            </span>
          </button>
        </div>
      </div>

      {viewMode === 'compiled' ? (
        <section
          data-testid="fea-compiled-viewer"
          className="bg-surface-panel border border-line-default rounded-none overflow-hidden"
        >
          <div className="px-3 py-2 bg-surface-hover border-b border-line-default flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink-primary">
              <Code className="w-3.5 h-3.5 text-accent-primary" />
              <span>{tr('Full Compiled OpenType FEA', 'كود OpenType FEA المولَّد بالكامل')}</span>
              <span dir="ltr" className="text-[10.5px] font-mono text-ink-muted tabular-nums">
                ({compiledFeaSource.split('\n').length} {tr('lines', 'سطر')})
              </span>
            </div>
            <button
              type="button"
              data-testid="fea-copy-compiled-btn"
              onClick={() => void handleCopyCompiled()}
              className="studio-btn h-6 px-2 text-[11px] rounded-none inline-flex items-center gap-1 cursor-pointer"
            >
              {copiedCompiled ? (
                <Check className="w-3 h-3 text-accent-primary" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              <span>
                {copiedCompiled ? tr('Copied', 'تم النسخ') : tr('Copy FEA', 'نسخ الكود')}
              </span>
            </button>
          </div>
          <pre
            dir="ltr"
            className="p-3 max-h-[340px] overflow-auto bg-surface-canvas text-[11.5px] leading-[1.55] font-mono text-ink-secondary select-text text-left whitespace-pre"
          >
            {compiledFeaSource}
          </pre>
        </section>
      ) : (
        <>
          {/* Monospace Line-Numbered FEA Code Editor (always LTR) */}
          <section className="border border-line-default bg-surface-canvas rounded-none overflow-hidden">
            <div className="px-2.5 py-1.5 bg-surface-hover border-b border-line-default flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono">
              <div className="flex items-center gap-2">
                <span dir="ltr" className="text-ink-secondary">
                  custom_rules.fea
                </span>
                {feaCode.trim().length > 0 && (
                  <button
                    type="button"
                    data-testid="fea-clear-btn"
                    onClick={() => updateFeaCode('')}
                    className="text-[10px] text-ink-muted hover:text-status-danger-soft inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash className="w-3 h-3" />
                    <span>{tr('Clear', 'مسح')}</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-3 tabular-nums">
                <span className="text-ink-muted">
                  {parsed.stats.classesDefined} {tr('classes', 'فئات')}
                </span>
                <span className="text-ink-muted">
                  {parsed.stats.totalRules} {tr('rules', 'قواعد')}
                </span>
                {parsed.errorCount > 0 ? (
                  <span className="text-status-danger-soft font-semibold">
                    {parsed.errorCount} {tr('errors', 'أخطاء')}
                  </span>
                ) : parsed.stats.totalRules > 0 ? (
                  <span className="text-accent-primary font-semibold">
                    {tr('Valid', 'صالح')}
                  </span>
                ) : null}
              </div>
            </div>

            <div dir="ltr" className="relative flex h-[210px] bg-surface-canvas">
              {/* Synchronized Line-Number Gutter */}
              <div
                ref={gutterRef}
                aria-hidden="true"
                className="w-10 shrink-0 overflow-hidden bg-surface-well border-r border-line-default py-2.5 text-right select-none font-mono text-[11px] leading-[1.6] tabular-nums"
              >
                {Array.from({ length: lineCount }, (_, idx) => {
                  const lineNo = idx + 1;
                  const sev = lineSeverityMap.get(lineNo);
                  return (
                    <div
                      key={lineNo}
                      className={`px-2 ${
                        sev === 'error'
                          ? 'bg-status-danger/25 text-status-danger-soft font-bold'
                          : sev === 'warning'
                            ? 'bg-status-warn/25 text-status-warn-soft font-semibold'
                            : 'text-ink-dim'
                      }`}
                    >
                      {lineNo}
                    </div>
                  );
                })}
              </div>

              {/* Code Textarea */}
              <textarea
                ref={textareaRef}
                dir="ltr"
                data-testid="fea-code-textarea"
                aria-label={tr('Custom OpenType FEA code editor', 'محرر كود OpenType FEA المخصص')}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                value={feaCode}
                onScroll={(e) => {
                  if (gutterRef.current) {
                    gutterRef.current.scrollTop = e.currentTarget.scrollTop;
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Tab') {
                    e.preventDefault();
                    const el = e.currentTarget;
                    const start = el.selectionStart;
                    const end = el.selectionEnd;
                    const nextCode = `${feaCode.slice(0, start)}  ${feaCode.slice(end)}`;
                    updateFeaCode(nextCode);
                    requestAnimationFrame(() => {
                      el.setSelectionRange(start + 2, start + 2);
                    });
                  }
                }}
                onChange={(e) => updateFeaCode(e.target.value)}
                placeholder={[
                  '# Example: Adobe OpenType FEA rules',
                  '@breakers = [reh dal];',
                  'feature calt {',
                  "  sub @breakers beh.init' by beh.init.alt;",
                  '} calt;',
                ].join('\n')}
                className="flex-1 min-w-0 h-full resize-none bg-transparent py-2.5 px-3 font-mono text-[12px] leading-[1.6] text-ink-primary placeholder:text-ink-dim focus:outline-none whitespace-pre overflow-auto text-left"
              />
            </div>
          </section>

          {/* Diagnostics & Verification Readout */}
          {parsed.diagnostics.length > 0 ? (
            <section
              data-testid="fea-diagnostics-list"
              className="bg-surface-panel border border-line-default rounded-none divide-y divide-line-default"
            >
              <div className="px-3 py-1.5 bg-surface-hover flex items-center justify-between text-[11px]">
                <span className="font-semibold text-ink-primary">
                  {tr('FEA Syntax & Glyph Diagnostics', 'تشخيص الأخطاء وأسماء الحروف')}
                </span>
                <span className="font-mono text-[10.5px] tabular-nums text-ink-muted">
                  {parsed.errorCount} {tr('err', 'خطأ')} · {parsed.warningCount} {tr('warn', 'تحذير')}
                </span>
              </div>
              <div className="max-h-32 overflow-y-auto divide-y divide-line-default">
                {parsed.diagnostics.map((diag, i) => (
                  <button
                    key={`${diag.line}:${diag.column}:${diag.code}:${i}`}
                    type="button"
                    onClick={() => handleJumpToDiagnostic(diag)}
                    className="w-full px-3 py-2 text-start hover:bg-surface-raised flex items-start gap-2 cursor-pointer transition-colors"
                  >
                    {diag.severity === 'error' ? (
                      <XCircle weight="fill" className="w-3.5 h-3.5 text-status-danger-soft shrink-0 mt-0.5" />
                    ) : (
                      <Warning weight="fill" className="w-3.5 h-3.5 text-status-warn-soft shrink-0 mt-0.5" />
                    )}
                    <span
                      dir="ltr"
                      className="font-mono text-[10.5px] tabular-nums text-ink-muted shrink-0 mt-0.5"
                    >
                      L{diag.line}:{diag.column}
                    </span>
                    <span className="text-[11px] text-ink-primary leading-snug">
                      {locale === 'ar' ? diag.messageAr : diag.messageEn}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ) : feaCode.trim().length > 0 ? (
            <div
              data-testid="fea-valid-banner"
              className="px-3 py-2 bg-accent-surface border border-accent-border rounded-none flex items-center justify-between gap-2 text-[11px]"
            >
              <div className="flex items-center gap-2 text-accent-primary font-medium">
                <Check weight="bold" className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {tr(
                    `Valid FEA · ${parsed.stats.totalRules} rule(s) across ${parsed.stats.featuresUsed.join(', ') || 'GSUB'} ready for compilation.`,
                    `كود FEA صالح · ${parsed.stats.totalRules} قاعدة ضمن ${parsed.stats.featuresUsed.join(', ') || 'GSUB'} جاهزة للتجميع.`,
                  )}
                </span>
              </div>
            </div>
          ) : null}

          {/* One-click Arabic FEA Templates (Compact 2x2 grid) */}
          <section className="space-y-1.5">
            <span className="block text-[11px] font-semibold text-ink-secondary">
              {tr('Arabic FEA Templates (1-Click Insert)', 'قوالب عربية جاهزة (إدراج بنقرة واحدة)')}
            </span>
            <div className="grid grid-cols-1 @[320px]:grid-cols-2 gap-1.5">
              {CUSTOM_FEA_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  data-testid={`fea-template-${tpl.id}`}
                  onClick={() => handleInsertTemplate(tpl.id, tpl.featureTag)}
                  className="studio-btn rounded-none px-2.5 py-1.5 text-start cursor-pointer flex items-center justify-between gap-1.5"
                >
                  <span className="text-[11px] font-medium text-ink-primary truncate">
                    {locale === 'ar' ? tpl.titleAr : tpl.titleEn}
                  </span>
                  <span
                    dir="ltr"
                    className="shrink-0 font-mono text-[10px] text-accent-primary border border-accent-border bg-accent-surface px-1 py-0.5"
                  >
                    +{tpl.featureTag}
                  </span>
                </button>
              ))}
            </div>
          </section>

          {/* Quick Glyph Name Autocomplete / Insert Strip */}
          <section className="bg-surface-panel border border-line-default rounded-none p-2 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10.5px] font-medium text-ink-secondary">
                {tr('Insert Project Glyph Name', 'إدراج اسم حرف من المشروع')}
              </span>
              <StudioSearchInput
                size="xs"
                wrapperClassName="w-40"
                data-testid="fea-glyph-insert-search"
                value={glyphFilter}
                onChange={(e) => setGlyphFilter(e.target.value)}
                placeholder={tr('Filter glyph…', 'ابحث عن حرف…')}
                aria-label={tr('Filter project glyph names to insert', 'تصفية أسماء حروف المشروع للإدراج')}
              />
            </div>
            <div className="flex flex-wrap gap-1" dir="ltr">
              {quickGlyphs.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  data-testid={`fea-insert-glyph-${g.productionName}`}
                  onClick={() => handleInsertGlyphAtCursor(g.productionName)}
                  className="h-6 px-1.5 text-[10.5px] font-mono bg-surface-input border border-line-default hover:border-accent-border hover:text-accent-primary text-ink-secondary rounded-none inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Plus className="w-2.5 h-2.5 text-ink-muted" />
                  <span>{g.productionName}</span>
                </button>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
