import { Suspense, useEffect, useMemo, useState } from 'react';
import { Article, CheckSquareOffset, GridFour, TextAa } from '@phosphor-icons/react';
import {
  KASHIDA_CHAR,
  insertKashidaIntoArabicText,
  shapeArabicTextForPreview,
  stripKashidaFromText,
} from '../domain/arabicShapingEngine';
import { fontYToSvgY } from '../domain/fontUnits';
import type { LocalFontCompileOptions } from '../domain/localFontCompiler';
import type { FontProject, OpenTypeFeatureTag, ShapingConfig } from '../domain/types';
import type { VariableFontCompileOptions } from '../domain/variable/variableFontCompiler';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useUiLocale } from '../i18n/uiLocale';
import { StudioViewSkeleton } from './ui/StudioSkeleton';
import type {
  LocalFontProofState,
  VariableFontProofState,
} from '../services/localFontProof';
import {
  shapeTextWithLocalHarfBuzz,
  type LocalHarfBuzzShapeResult,
} from '../services/localHarfBuzzShaper';
import { ArabicShapingPanel } from './ArabicShapingView';
import type { AddCustomGlyphSlotFn } from './preview/PreviewAdvancedOpenTypePanel';
import {
  isVariableProofFormat,
  PreviewFontProofSection,
  PreviewRtlSequenceStrip,
  type PreviewProofFormat,
} from './preview/PreviewFontProofSection';
import { lazyWithRetry } from '../services/lazyWithRetry';
import { PreviewSpecimenPanel } from './preview/PreviewSpecimenPanel';
import { PreviewToolbar, type PreviewTestSuite } from './preview/PreviewToolbar';
import { PreviewVectorCanvas } from './preview/PreviewVectorCanvas';

const SmallSizeProofPanel = lazyWithRetry(() =>
  import('./preview/SmallSizeProofPanel').then((m) => ({ default: m.SmallSizeProofPanel })),
);
const ArabicShapingQaTab = lazyWithRetry(() =>
  import('./preview/ArabicShapingQaTab').then((m) => ({ default: m.ArabicShapingQaTab })),
);
import { SplitPaneContainer } from './ui/SplitPaneContainer';
import { STUDIO_TEXT_INPUT_BASE } from './ui/studioFieldClasses';

interface TextPreviewViewProps {
  project: FontProject;
  localFontProof: LocalFontProofState | null;
  variableFontProof?: VariableFontProofState | null;
  buildingLocalFont: boolean;
  buildingVariableFont?: boolean;
  initialShapingOpen?: boolean;
  onUpdateShaping: (config: ShapingConfig) => void;
  onBuildLocalFontProof: (options?: LocalFontCompileOptions) => Promise<void>;
  onDownloadLocalOtf: (options?: LocalFontCompileOptions) => Promise<void>;
  onBuildVariableFontProof?: (options?: VariableFontCompileOptions) => Promise<void>;
  onDownloadVariableFont?: (options?: VariableFontCompileOptions) => Promise<void>;
  onSyncVariableMasters?: () => void;
  onSetVariablePreviewCoords?: (coords: Record<string, number>) => void;
  onOpenGlyph: (glyphId: string) => void;
  onAddCustomGlyphSlot?: AddCustomGlyphSlotFn;
  onOpenKerning?: () => void;
}

const TEST_SUITES: PreviewTestSuite[] = [
  { id: 'joining', label: 'Joining', labelAr: 'الربط', text: 'بسم الله الرحمن الرحيم' },
  {
    id: 'joining_matrix',
    label: 'Joining Matrix',
    labelAr: 'مصفوفة الوصلات',
    text: 'ببب ححح سسس صصص ععع ففف ككك للمم ههه داد رار واو',
  },
  { id: 'lam_alef', label: 'Lam-Alef', labelAr: 'لام ألف', text: 'لا إله إلا الله ، سلام كلام' },
  { id: 'diacritics', label: 'Diacritics', labelAr: 'التشكيل', text: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ' },
  { id: 'numerals', label: 'Numerals', labelAr: 'الأرقام', text: '١٢٣٤٥ ، ؛ ؟ «نور»' },
  { id: 'mixed_bidi', label: 'Mixed BiDi', labelAr: 'عربي ولاتيني', text: 'خط MAHARIF 2026 — عام ٢٠٢٦م · 14px' },
];

type InteractiveFeatureTag =
  | 'calt'
  | 'liga'
  | 'dlig'
  | 'ss01'
  | 'ss02'
  | 'ss03'
  | 'ss04'
  | 'ss05'
  | 'salt';

const INTERACTIVE_FEATURES: readonly InteractiveFeatureTag[] = [
  'calt',
  'liga',
  'dlig',
  'ss01',
  'ss02',
  'ss03',
  'ss04',
  'ss05',
  'salt',
];

export function TextPreviewView({
  project,
  localFontProof,
  variableFontProof = null,
  buildingLocalFont,
  buildingVariableFont = false,
  initialShapingOpen = false,
  onUpdateShaping,
  onBuildLocalFontProof,
  onDownloadLocalOtf,
  onBuildVariableFontProof,
  onDownloadVariableFont,
  onSyncVariableMasters,
  onSetVariablePreviewCoords: _onSetVariablePreviewCoords,
  onOpenGlyph,
  onAddCustomGlyphSlot,
  onOpenKerning,
}: TextPreviewViewProps) {
  const { locale, tr } = useUiLocale();
  const isDesktopXl = useMediaQuery('(min-width: 1280px)');
  const [previewMode, setPreviewMode] = useState<'proof' | 'specimen' | 'micro' | 'qa'>('proof');
  const [sampleText, setSampleText] = useState(TEST_SUITES[0].text);
  const [zoomHeightPx, setZoomHeightPx] = useState(220);
  const [showMetricGuides, setShowMetricGuides] = useState(true);
  const [showAdvanceBoxes, setShowAdvanceBoxes] = useState(true);
  const [showSystemReference, setShowSystemReference] = useState(false);
  const [showShapingPanel, setShowShapingPanel] = useState(initialShapingOpen);

  const defaultAxisCoords = useMemo<Record<string, number>>(() => {
    const out: Record<string, number> = {};
    const axes = project.variableFont?.axes ?? [];
    for (const axis of axes) {
      out[axis.tag] = Math.round(
        project.variableFont?.previewCoordinates?.[axis.tag] ?? axis.defaultValue,
      );
    }
    if (Object.keys(out).length === 0) {
      out.wght = 400;
    }
    return out;
  }, [project.variableFont?.axes, project.variableFont?.previewCoordinates]);

  const axisSignature = useMemo(
    () =>
      (project.variableFont?.axes ?? [])
        .map((a) => `${a.tag}:${a.minValue}:${a.defaultValue}:${a.maxValue}`)
        .join('|'),
    [project.variableFont?.axes],
  );

  const activeProof =
    localFontProof && localFontProof.projectId === project.id ? localFontProof : null;
  const activeVariableProof =
    variableFontProof && variableFontProof.projectId === project.id ? variableFontProof : null;

  const [proofFormat, setProofFormat] = useState<PreviewProofFormat>(() => {
    if (
      activeVariableProof?.loaded &&
      (!activeProof?.loaded || activeVariableProof.builtAt >= activeProof.builtAt)
    ) {
      return activeVariableProof.result.format;
    }
    return activeProof?.result.format ?? (project.variableFont?.enabled ? 'vf-ttf' : 'otf');
  });
  const [liveCoords, setLiveCoords] = useState<Record<string, number>>(defaultAxisCoords);
  const [showVariableWaterfall, setShowVariableWaterfall] = useState(false);
  const [isTransitionPlaying, setIsTransitionPlaying] = useState(false);
  const [harfBuzzResult, setHarfBuzzResult] = useState<LocalHarfBuzzShapeResult | null>(null);
  const [harfBuzzLoading, setHarfBuzzLoading] = useState(false);
  const [kashidaCount, setKashidaCount] = useState<1 | 2 | 3>(1);

  const [featureToggles, setFeatureToggles] = useState<Record<InteractiveFeatureTag, boolean>>({
    calt: project.shapingConfig.enableContextualAlternates ?? true,
    liga: true,
    dlig: false,
    ss01: false,
    ss02: false,
    ss03: false,
    ss04: false,
    ss05: false,
    salt: false,
  });

  const activeFeatureTags = useMemo(
    () => INTERACTIVE_FEATURES.filter((tag) => featureToggles[tag]),
    [featureToggles],
  );

  const disabledFeatureTags = useMemo(
    () =>
      (['calt', 'liga'] as const).filter((tag) => !featureToggles[tag]),
    [featureToggles],
  );

  const cssFontFeatureSettings = useMemo(() => {
    const base = ['"rlig" 1', '"kern" 1', '"mark" 1', '"mkmk" 1'];
    const dynamic = INTERACTIVE_FEATURES.map(
      (tag) => `"${tag}" ${featureToggles[tag] ? 1 : 0}`,
    );
    return [...base, ...dynamic].join(', ');
  }, [featureToggles]);

  const toggleFeatureTag = (tag: InteractiveFeatureTag) => {
    setFeatureToggles((prev) => ({ ...prev, [tag]: !prev[tag] }));
  };

  const enablePreviewFeature = (tag: OpenTypeFeatureTag) => {
    if ((INTERACTIVE_FEATURES as readonly string[]).includes(tag)) {
      setFeatureToggles((prev) => ({
        ...prev,
        [tag as InteractiveFeatureTag]: true,
      }));
    }
  };

  const isProofStale =
    activeProof !== null && activeProof.builtForUpdatedAt !== project.updatedAt;
  const isVariableProofStale =
    activeVariableProof !== null && activeVariableProof.builtForUpdatedAt !== project.updatedAt;

  useEffect(() => {
    setLiveCoords((prev) => {
      const next: Record<string, number> = {};
      for (const [tag, defVal] of Object.entries(defaultAxisCoords)) {
        next[tag] = prev[tag] ?? defVal;
      }
      return next;
    });
  }, [axisSignature, defaultAxisCoords]);

  useEffect(() => {
    if (
      activeVariableProof?.loaded &&
      (!activeProof?.loaded || activeVariableProof.builtAt >= activeProof.builtAt)
    ) {
      setProofFormat(activeVariableProof.result.format);
    } else if (activeProof?.result.format) {
      setProofFormat(activeProof.result.format);
    }
  }, [
    activeProof?.builtAt,
    activeProof?.loaded,
    activeProof?.result.format,
    activeVariableProof?.builtAt,
    activeVariableProof?.loaded,
    activeVariableProof?.result.format,
  ]);

  const isVfMode = isVariableProofFormat(proofFormat);

  useEffect(() => {
    const activeBytes = isVfMode
      ? activeVariableProof?.loaded
        ? activeVariableProof.result.bytes
        : null
      : activeProof?.loaded
        ? activeProof.result.bytes
        : null;

    if (!activeBytes || !sampleText) {
      setHarfBuzzResult(null);
      setHarfBuzzLoading(false);
      return;
    }

    // Defer HarfBuzz WASM shaping during live axis auto-play so animation stays smooth at 30fps
    if (isVfMode && isTransitionPlaying) {
      return;
    }

    let cancelled = false;
    setHarfBuzzLoading(true);
    const delayMs = isVfMode ? 40 : 0;
    const timer = window.setTimeout(() => {
      shapeTextWithLocalHarfBuzz(activeBytes, sampleText, {
        features: activeFeatureTags,
        disabledFeatures: disabledFeatureTags,
        preferAlternates: featureToggles.salt,
        variations: isVfMode ? liveCoords : undefined,
      })
        .then((res) => {
          if (!cancelled) {
            setHarfBuzzResult(res);
            setHarfBuzzLoading(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setHarfBuzzResult(null);
            setHarfBuzzLoading(false);
          }
        });
    }, delayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    activeFeatureTags,
    activeProof,
    activeVariableProof,
    disabledFeatureTags,
    featureToggles.salt,
    isTransitionPlaying,
    isVfMode,
    liveCoords,
    sampleText,
  ]);

  const shaped = useMemo(
    () =>
      shapeArabicTextForPreview(sampleText, project, {
        preferAlternates: featureToggles.salt,
        activeFeatures: activeFeatureTags,
      }),
    [activeFeatureTags, featureToggles.salt, project, sampleText],
  );

  const m = project.metrics;

  const svgGeometry = useMemo(() => {
    const padX = Math.max(140, Math.round(m.unitsPerEm * 0.14));
    const topFontY = Math.max(m.ascender, m.topMarkZoneTop) + m.unitsPerEm * 0.1;
    const bottomFontY = Math.min(m.descender, m.bottomMarkZoneBottom) - m.unitsPerEm * 0.08;
    const viewHeight = Math.max(360, topFontY - bottomFontY);
    const contentW = Math.max(m.unitsPerEm * 1.4, shaped.totalAdvanceWidth);
    const minX = -padX;
    const viewWidth = contentW + padX * 2;
    const lineStartX = Math.max(0, (contentW - shaped.totalAdvanceWidth) / 2);

    return {
      minX,
      viewWidth,
      viewHeight,
      topFontY,
      bottomFontY,
      lineStartX,
      baselineSvgY: fontYToSvgY(m.baseline, topFontY),
      ascenderSvgY: fontYToSvgY(m.ascender, topFontY),
      bodySvgY: fontYToSvgY(m.arabicBodyHeight, topFontY),
      descenderSvgY: fontYToSvgY(m.descender, topFontY),
      topMarkTopSvgY: fontYToSvgY(m.topMarkZoneTop, topFontY),
      topMarkBottomSvgY: fontYToSvgY(m.topMarkZoneBottom, topFontY),
      bottomMarkTopSvgY: fontYToSvgY(m.bottomMarkZoneTop, topFontY),
      bottomMarkBottomSvgY: fontYToSvgY(m.bottomMarkZoneBottom, topFontY),
    };
  }, [m, shaped.totalAdvanceWidth]);

  const stylisticSetLabels = project.shapingConfig.stylisticSetLabels ?? {};

  const shapingPanelSection = showShapingPanel ? (
    <section
      data-testid="preview-shaping-panel"
      className={
        isDesktopXl
          ? 'h-full bg-surface-panel p-4 overflow-y-auto'
          : 'bg-surface-panel border border-white/[0.08] rounded-none p-4'
      }
    >
      <ArabicShapingPanel
        project={project}
        sampleText={sampleText}
        onUpdateShaping={onUpdateShaping}
        onOpenGlyph={onOpenGlyph}
        onAddCustomGlyphSlot={onAddCustomGlyphSlot}
        onApplySampleText={setSampleText}
        onEnablePreviewFeature={enablePreviewFeature}
        buildingLocalFont={buildingLocalFont}
        onBuildLocalFontProof={() =>
          onBuildLocalFontProof({
            removeOverlapsOnExport:
              project.exportConfig?.removeOverlapsOnExport ?? true,
          })
        }
      />
    </section>
  ) : null;

  const mainPreviewScrollBody = (
    <div className="flex-1 w-full min-w-0 min-h-0 overflow-y-auto overflow-x-hidden px-5 py-4 bg-surface-base">
      <div className="w-full min-w-0 space-y-3.5">
        <PreviewToolbar
          testSuites={TEST_SUITES}
          sampleText={sampleText}
          zoomHeightPx={zoomHeightPx}
          showMetricGuides={showMetricGuides}
          showAdvanceBoxes={showAdvanceBoxes}
          preferAlternates={featureToggles.salt}
          enableStylisticAlternates={project.shapingConfig.enableStylisticAlternates}
          showSystemReference={showSystemReference}
          showShapingPanel={showShapingPanel}
          hasKerningAction={Boolean(onOpenKerning)}
          onSelectSuiteText={setSampleText}
          onToggleMetricGuides={() => setShowMetricGuides((v) => !v)}
          onToggleAdvanceBoxes={() => setShowAdvanceBoxes((v) => !v)}
          onTogglePreferAlternates={() => toggleFeatureTag('salt')}
          onToggleSystemReference={() => setShowSystemReference((v) => !v)}
          onSetZoomHeightPx={setZoomHeightPx}
          onOpenKerning={onOpenKerning}
          onToggleShapingPanel={() => setShowShapingPanel((v) => !v)}
        />

        {!isDesktopXl && shapingPanelSection}

        <input
          type="text"
          dir="rtl"
          value={sampleText}
          onChange={(e) => setSampleText(e.target.value)}
          aria-label={tr('Arabic test string input', 'إدخال نص الاختبار العربي')}
          className={`w-full px-4 py-2.5 text-right text-xl font-arabic-specimen rounded-none ${STUDIO_TEXT_INPUT_BASE}`}
        />

        {/* OpenType Interactive Feature Toggles + Kashida Elongation Bar */}
        <div
          data-testid="preview-opentype-feature-bar"
          className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2 bg-surface-panel border border-white/[0.07] rounded-none"
        >
          <div className="flex flex-wrap items-center gap-1" dir="ltr">
            <span className="text-[11px] font-medium text-ink-subtle me-1.5">
              {tr('OpenType', 'ميزات OpenType')}
            </span>
            {INTERACTIVE_FEATURES.map((tag) => {
              const active = featureToggles[tag];
              const ssLabel =
                tag.startsWith('ss') ? stylisticSetLabels[tag as keyof typeof stylisticSetLabels] : undefined;
              return (
                <button
                  key={tag}
                  type="button"
                  data-testid={`preview-feature-toggle-${tag}`}
                  aria-pressed={active}
                  title={ssLabel || tag}
                  onClick={() => toggleFeatureTag(tag)}
                  className={`px-2 py-0.5 text-[11px] font-mono rounded-none border cursor-pointer transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white/[0.11] border-white/[0.16] text-ink-bright font-medium'
                      : 'bg-transparent border-white/[0.06] text-ink-muted hover:bg-white/[0.05] hover:text-ink-primary'
                  }`}
                >
                  {tag}
                  {ssLabel ? ` · ${ssLabel}` : ''}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-ink-subtle">
              {tr('Kashida', 'كشيدة')}
            </span>
            <div
              dir="ltr"
              className="inline-flex p-0.5 bg-surface-input border border-white/[0.08] rounded-none text-[10px] font-mono gap-0.5"
            >
              {([1, 2, 3] as const).map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setKashidaCount(cnt)}
                  className={`px-1.5 py-0.5 rounded-none cursor-pointer tabular-nums transition-colors ${
                    kashidaCount === cnt
                      ? 'bg-surface-elevated text-ink-bright font-medium'
                      : 'text-ink-muted hover:text-ink-primary'
                  }`}
                >
                  {cnt}×
                </button>
              ))}
            </div>
            <button
              type="button"
              data-testid="preview-insert-kashida-btn"
              onClick={() =>
                setSampleText(insertKashidaIntoArabicText(sampleText, kashidaCount, project))
              }
              className="studio-btn px-2.5 py-1 text-[11px] rounded-none cursor-pointer whitespace-nowrap"
            >
              {tr('Insert ـ', 'إدراج ـ')}
            </button>
            <button
              type="button"
              data-testid="preview-strip-kashida-btn"
              disabled={!sampleText.includes(KASHIDA_CHAR)}
              onClick={() => setSampleText(stripKashidaFromText(sampleText))}
              className="studio-btn px-2 py-1 text-[11px] rounded-none disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            >
              {tr('Clear', 'مسح')}
            </button>
          </div>
        </div>

        <PreviewVectorCanvas
          project={project}
          shaped={shaped}
          svgGeometry={svgGeometry}
          zoomHeightPx={zoomHeightPx}
          showMetricGuides={showMetricGuides}
          showAdvanceBoxes={showAdvanceBoxes}
          onOpenGlyph={onOpenGlyph}
        />

        <PreviewFontProofSection
          project={project}
          sampleText={sampleText}
          zoomHeightPx={zoomHeightPx}
          proofFormat={proofFormat}
          buildingLocalFont={buildingLocalFont}
          buildingVariableFont={buildingVariableFont}
          activeProof={activeProof}
          activeVariableProof={activeVariableProof}
          isProofStale={isProofStale}
          isVariableProofStale={isVariableProofStale}
          showSystemReference={showSystemReference}
          fontFeatureSettings={cssFontFeatureSettings}
          liveCoords={liveCoords}
          showVariableWaterfall={showVariableWaterfall}
          shaped={shaped}
          harfBuzzResult={harfBuzzResult}
          harfBuzzLoading={harfBuzzLoading}
          omitTokenStrip={isDesktopXl}
          onSetProofFormat={setProofFormat}
          onBuildLocalFontProof={(opts) =>
            onBuildLocalFontProof({
              ...opts,
              removeOverlapsOnExport:
                opts?.removeOverlapsOnExport ??
                project.exportConfig?.removeOverlapsOnExport ??
                true,
            })
          }
          onDownloadLocalOtf={(opts) =>
            onDownloadLocalOtf({
              ...opts,
              removeOverlapsOnExport:
                opts?.removeOverlapsOnExport ??
                project.exportConfig?.removeOverlapsOnExport ??
                true,
            })
          }
          onBuildVariableFontProof={onBuildVariableFontProof}
          onDownloadVariableFont={onDownloadVariableFont}
          onSyncVariableMasters={onSyncVariableMasters}
          onChangeLiveCoords={(patch) => {
            setLiveCoords((prev) => ({ ...prev, ...patch }));
          }}
          onToggleVariableWaterfall={() => setShowVariableWaterfall((v) => !v)}
          isTransitionPlaying={isTransitionPlaying}
          onSetTransitionPlaying={setIsTransitionPlaying}
          onOpenGlyph={onOpenGlyph}
        />
      </div>
    </div>
  );

  const previewWithSequenceSplit = isDesktopXl ? (
    <SplitPaneContainer
      key="split-preview-sequence"
      storageKey="maharif-split-preview-sequence"
      testId="split-preview-sequence"
      direction="vertical"
      primarySide="end"
      defaultPrimarySize={164}
      minPrimarySize={90}
      maxPrimarySize={280}
      collapsible
      secondary={mainPreviewScrollBody}
      primary={
        <PreviewRtlSequenceStrip
          shaped={shaped}
          onOpenGlyph={onOpenGlyph}
          dockedInSplitPane
        />
      }
    />
  ) : (
    mainPreviewScrollBody
  );

  return (
    <div
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className="flex-1 min-h-0 flex flex-col overflow-hidden bg-surface-base"
    >
      {/* Slim Mode Switcher: Shaping Proof vs Waterfall & Specimen */}
      <div className="h-[38px] shrink-0 px-5 bg-surface-well border-b border-white/[0.07] flex items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label={tr('Preview workspace mode', 'وضع معاينة الخط')}
          className="inline-flex p-0.5 bg-surface-input border border-white/[0.08] rounded-none gap-0.5"
        >
          <button
            type="button"
            role="tab"
            data-testid="preview-mode-proof"
            aria-selected={previewMode === 'proof'}
            onClick={() => setPreviewMode('proof')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 text-[11.5px] font-medium rounded-none cursor-pointer transition-colors whitespace-nowrap ${
              previewMode === 'proof'
                ? 'bg-surface-elevated text-ink-bright shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                : 'text-ink-muted hover:text-ink-primary'
            }`}
          >
            <TextAa weight={previewMode === 'proof' ? 'fill' : 'regular'} className="w-3.5 h-3.5" />
            <span>{tr('Shaping & Proof', 'معاينة التشكيل والربط')}</span>
          </button>
          <button
            type="button"
            role="tab"
            data-testid="preview-mode-specimen"
            aria-selected={previewMode === 'specimen'}
            onClick={() => setPreviewMode('specimen')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 text-[11.5px] font-medium rounded-none cursor-pointer transition-colors whitespace-nowrap ${
              previewMode === 'specimen'
                ? 'bg-surface-elevated text-ink-bright shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                : 'text-ink-muted hover:text-ink-primary'
            }`}
          >
            <Article weight={previewMode === 'specimen' ? 'fill' : 'regular'} className="w-3.5 h-3.5" />
            <span>{tr('Waterfall & Specimen', 'عينة الخط والتدرّج')}</span>
          </button>
          <button
            type="button"
            role="tab"
            data-testid="preview-mode-micro"
            aria-selected={previewMode === 'micro'}
            onClick={() => setPreviewMode('micro')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 text-[11.5px] font-medium rounded-none cursor-pointer transition-colors whitespace-nowrap ${
              previewMode === 'micro'
                ? 'bg-surface-elevated text-ink-bright shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                : 'text-ink-muted hover:text-ink-primary'
            }`}
          >
            <GridFour weight={previewMode === 'micro' ? 'fill' : 'regular'} className="w-3.5 h-3.5" />
            <span>{tr('Micro-Size Lab', 'مختبر الأحجام الصغيرة')}</span>
          </button>
          <button
            type="button"
            role="tab"
            data-testid="preview-mode-qa"
            aria-selected={previewMode === 'qa'}
            onClick={() => setPreviewMode('qa')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 text-[11.5px] font-medium rounded-none cursor-pointer transition-colors whitespace-nowrap ${
              previewMode === 'qa'
                ? 'bg-surface-elevated text-ink-bright shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                : 'text-ink-muted hover:text-ink-primary'
            }`}
          >
            <CheckSquareOffset weight={previewMode === 'qa' ? 'fill' : 'regular'} className="w-3.5 h-3.5" />
            <span>{tr('Shaping QA Studio', 'تدقيق الوصل والتشكيل')}</span>
          </button>
        </div>

        <span dir="ltr" className="hidden sm:inline text-[11px] font-mono tabular-nums text-ink-subtle">
          {project.metadata.familyName} {project.metadata.styleName} · {m.unitsPerEm} UPM
        </span>
      </div>

      {previewMode === 'specimen' ? (
        <PreviewSpecimenPanel
          project={project}
          sampleText={sampleText}
          activeProof={activeProof}
          fontFeatureSettings={cssFontFeatureSettings}
          activeFeatures={activeFeatureTags}
          preferAlternates={featureToggles.salt}
          onChangeSampleText={setSampleText}
          onOpenGlyph={onOpenGlyph}
        />
      ) : previewMode === 'micro' ? (
        <Suspense
          fallback={
            <StudioViewSkeleton
              variant="micro"
              label={tr('Loading Micro-Size Lab…', 'جارٍ تحميل مختبر الأحجام الصغيرة…')}
              delayMs={120}
            />
          }
        >
          <SmallSizeProofPanel
            project={project}
            sampleText={sampleText}
            activeProof={activeProof}
            fontFeatureSettings={cssFontFeatureSettings}
            activeFeatures={activeFeatureTags}
            preferAlternates={featureToggles.salt}
            onChangeSampleText={setSampleText}
            onOpenGlyph={onOpenGlyph}
          />
        </Suspense>
      ) : previewMode === 'qa' ? (
        <Suspense
          fallback={
            <StudioViewSkeleton
              variant="qa"
              label={tr('Loading Shaping QA Studio…', 'جارٍ تحميل استوديو تدقيق الوصل والتشكيل…')}
              delayMs={120}
            />
          }
        >
          <ArabicShapingQaTab
            project={project}
            activeProof={activeProof}
            activeVariableProof={activeVariableProof}
            onOpenGlyph={onOpenGlyph}
            onApplySampleText={(text) => {
              setSampleText(text);
              setPreviewMode('proof');
            }}
          />
        </Suspense>
      ) : (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {isDesktopXl && shapingPanelSection ? (
            <SplitPaneContainer
              key="split-preview-ot"
              storageKey="maharif-split-preview-ot"
              testId="split-preview-ot"
              direction="horizontal"
              primarySide="end"
              defaultPrimarySize={420}
              minPrimarySize={300}
              maxPrimarySize={600}
              collapsible
              dir={locale === 'ar' ? 'rtl' : 'ltr'}
              secondary={previewWithSequenceSplit}
              primary={shapingPanelSection}
            />
          ) : (
            previewWithSequenceSplit
          )}
        </div>
      )}
    </div>
  );
}
