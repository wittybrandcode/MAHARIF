import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { shapeArabicTextForPreview } from '../domain/arabicShapingEngine';
import { fontYToSvgY } from '../domain/fontUnits';
import type { LocalFontCompileOptions } from '../domain/localFontCompiler';
import {
  CHARACTER_VARIANT_TAGS,
  DECORATIVE_ALTERNATE_FEATURES,
  getActiveDynamicPreviewFeatures,
  getActiveLocalizationLanguages,
  STYLISTIC_SET_TAGS,
} from '../domain/stylisticAlternates';
import type {
  ArabicLanguageSystemTag,
  FontProject,
  GlyphDefinition,
  OpenTypeFeatureTag,
  ShapingConfig,
} from '../domain/types';
import type { VariableFontCompileOptions } from '../domain/variable/variableFontCompiler';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useUiLocale } from '../i18n/uiLocale';
import { useStudioPreferences } from '../state/StudioPreferencesContext';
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
import { PreviewModeHeader, type TextPreviewMode } from './preview/PreviewModeHeader';
import {
  PreviewOpenTypeFeatureBar,
  type InteractiveFeatureTag,
} from './preview/PreviewOpenTypeFeatureBar';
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

const CORE_ALWAYS_VISIBLE_FEATURES = new Set<string>(['calt', 'liga', 'dlig', 'salt']);

const INTERACTIVE_FEATURES: readonly InteractiveFeatureTag[] = [
  'calt',
  'clig',
  'liga',
  'dlig',
  'cswh',
  ...DECORATIVE_ALTERNATE_FEATURES,
  ...STYLISTIC_SET_TAGS,
  ...CHARACTER_VARIANT_TAGS,
  'salt',
];

const HARFBUZZ_LANG_BY_OT_TAG: Record<ArabicLanguageSystemTag, string> = {
  dflt: 'ar',
  'ARA ': 'ar',
  'FAR ': 'fa',
  'URD ': 'ur',
  'SND ': 'sd',
  'KSH ': 'ks',
};

function createInitialFeatureToggles(
  enableContextualAlternates: boolean,
  defaultFeatures: readonly string[],
): Record<InteractiveFeatureTag, boolean> {
  const defaultsSet = new Set(defaultFeatures);
  const toggles = {
    calt: enableContextualAlternates && defaultsSet.has('calt'),
    clig: defaultsSet.has('clig'),
    liga: defaultsSet.has('liga'),
    dlig: defaultsSet.has('dlig'),
    cswh: false,
    swsh: false,
    jalt: false,
    titl: false,
    ornm: false,
    rand: false,
    salt: defaultsSet.has('salt'),
  } as Record<InteractiveFeatureTag, boolean>;
  for (const ssTag of STYLISTIC_SET_TAGS) {
    toggles[ssTag] = false;
  }
  for (const cvTag of CHARACTER_VARIANT_TAGS) {
    toggles[cvTag] = false;
  }
  return toggles;
}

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
  const { preferences } = useStudioPreferences();
  const isDesktopXl = useMediaQuery('(min-width: 1280px)');
  const [previewMode, setPreviewMode] = useState<TextPreviewMode>('proof');
  const [sampleText, setSampleText] = useState(
    () => preferences.preview.defaultSampleText.trim() || TEST_SUITES[0].text,
  );
  const [zoomHeightPx, setZoomHeightPx] = useState(() =>
    Math.min(420, Math.max(140, Math.round(preferences.preview.defaultFontSize / 0.24))),
  );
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

  const [featureToggles, setFeatureToggles] = useState<Record<InteractiveFeatureTag, boolean>>(() =>
    createInitialFeatureToggles(
      project.shapingConfig.enableContextualAlternates ?? true,
      preferences.preview.defaultOpenTypeFeatures,
    ),
  );
  const [previewLanguageTag, setPreviewLanguageTag] = useState<ArabicLanguageSystemTag>('dflt');
  const [tokenAlternateOverrides, setTokenAlternateOverrides] = useState<Record<number, string>>({});

  useEffect(() => {
    setTokenAlternateOverrides({});
  }, [sampleText, project.id]);

  const activeOverrideCount = Object.keys(tokenAlternateOverrides).length;

  const activeDynamicFeatures = useMemo(
    () => new Set<string>(getActiveDynamicPreviewFeatures(project)),
    [project],
  );

  const activeLocalizationLanguages = useMemo(
    () => getActiveLocalizationLanguages(project),
    [project],
  );

  const handleSelectTokenAlternate = useCallback(
    (tokenIndex: number, chosenGlyph: GlyphDefinition, isBase: boolean) => {
      setTokenAlternateOverrides((prev) => {
        const anyGlobalAltActive =
          featureToggles.salt ||
          DECORATIVE_ALTERNATE_FEATURES.some((tag) => featureToggles[tag]) ||
          STYLISTIC_SET_TAGS.some((tag) => featureToggles[tag]) ||
          CHARACTER_VARIANT_TAGS.some((tag) => featureToggles[tag]);
        if (isBase && !anyGlobalAltActive) {
          if (!(tokenIndex in prev)) return prev;
          const next = { ...prev };
          delete next[tokenIndex];
          return next;
        }
        return {
          ...prev,
          [tokenIndex]: chosenGlyph.productionName,
        };
      });
    },
    [featureToggles],
  );

  const visibleInteractiveFeatures = useMemo(
    () =>
      INTERACTIVE_FEATURES.filter((tag) => {
        if (CORE_ALWAYS_VISIBLE_FEATURES.has(tag)) return true;
        if (tag === 'clig') return activeDynamicFeatures.has('clig');
        return activeDynamicFeatures.has(tag) || featureToggles[tag];
      }),
    [activeDynamicFeatures, featureToggles],
  );

  const activeFeatureTags = useMemo(
    () =>
      INTERACTIVE_FEATURES.filter((tag) => {
        if (!featureToggles[tag]) return false;
        if (tag === 'clig' && !activeDynamicFeatures.has('clig')) return false;
        return true;
      }),
    [activeDynamicFeatures, featureToggles],
  );

  const disabledFeatureTags = useMemo(
    () =>
      (['calt', 'liga', 'clig'] as const).filter(
        (tag) =>
          !featureToggles[tag] &&
          (tag !== 'clig' || activeDynamicFeatures.has('clig')),
      ),
    [activeDynamicFeatures, featureToggles],
  );

  const cssFontFeatureSettings = useMemo(() => {
    const base = ['"locl" 1', '"ccmp" 1', '"rlig" 1', '"kern" 1', '"mark" 1', '"mkmk" 1'];
    const dynamic = visibleInteractiveFeatures.map(
      (tag) => `"${tag}" ${featureToggles[tag] ? 1 : 0}`,
    );
    return [...base, ...dynamic].join(', ');
  }, [featureToggles, visibleInteractiveFeatures]);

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
        language: HARFBUZZ_LANG_BY_OT_TAG[previewLanguageTag],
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
    previewLanguageTag,
    sampleText,
  ]);

  const shaped = useMemo(
    () =>
      shapeArabicTextForPreview(sampleText, project, {
        preferAlternates: featureToggles.salt,
        activeFeatures: activeFeatureTags,
        languageTag: previewLanguageTag,
        tokenAlternateOverrides:
          activeOverrideCount > 0 ? tokenAlternateOverrides : undefined,
      }),
    [
      activeFeatureTags,
      activeOverrideCount,
      featureToggles.salt,
      previewLanguageTag,
      project,
      sampleText,
      tokenAlternateOverrides,
    ],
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

        <PreviewOpenTypeFeatureBar
          project={project}
          sampleText={sampleText}
          visibleInteractiveFeatures={visibleInteractiveFeatures}
          featureToggles={featureToggles}
          activeLocalizationLanguages={activeLocalizationLanguages}
          previewLanguageTag={previewLanguageTag}
          activeOverrideCount={activeOverrideCount}
          kashidaCount={kashidaCount}
          onToggleFeatureTag={toggleFeatureTag}
          onChangePreviewLanguageTag={setPreviewLanguageTag}
          onResetAlternateSwaps={() => setTokenAlternateOverrides({})}
          onChangeKashidaCount={setKashidaCount}
          onChangeSampleText={setSampleText}
        />

        <PreviewVectorCanvas
          project={project}
          shaped={shaped}
          svgGeometry={svgGeometry}
          zoomHeightPx={zoomHeightPx}
          showMetricGuides={showMetricGuides}
          showAdvanceBoxes={showAdvanceBoxes}
          onSelectTokenAlternate={handleSelectTokenAlternate}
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
      <PreviewModeHeader
        previewMode={previewMode}
        familyName={project.metadata.familyName}
        styleName={project.metadata.styleName}
        unitsPerEm={m.unitsPerEm}
        onChangeMode={setPreviewMode}
      />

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
