import { useMemo } from 'react';
import { buildGlyphLookupMap } from '../../domain/componentResolver';
import type {
  FontProject,
  GlyphDefinition,
  GlyphForm,
  OpenTypeFeatureTag,
  ShapingConfig,
} from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { StudioCheckbox } from '../ui/StudioCheckbox';
import { ContextualRulesSection } from './advancedOpenType/ContextualRulesSection';
import { CustomLigaturesSection } from './advancedOpenType/CustomLigaturesSection';
import { LocalizationAndCcmpSection } from './advancedOpenType/LocalizationAndCcmpSection';
import { StylisticSetsAndKashidaSection } from './advancedOpenType/StylisticSetsAndKashidaSection';

export type AddCustomGlyphSlotFn = (input: {
  productionName: string;
  kind: 'ligature' | 'alternate';
  openTypeFeature: OpenTypeFeatureTag;
  baseChar?: string;
  arabicName?: string;
  transliteration?: string;
  form?: GlyphForm;
  componentSourceNames?: string[];
}) => GlyphDefinition | null;

interface PreviewAdvancedOpenTypePanelProps {
  project: FontProject;
  sampleText: string;
  onUpdateShaping: (config: ShapingConfig) => void;
  onOpenGlyph: (glyphId: string) => void;
  onAddCustomGlyphSlot?: AddCustomGlyphSlotFn;
  onApplySampleText?: (text: string) => void;
  onEnablePreviewFeature?: (tag: OpenTypeFeatureTag) => void;
}

export function PreviewAdvancedOpenTypePanel({
  project,
  sampleText,
  onUpdateShaping,
  onOpenGlyph,
  onAddCustomGlyphSlot,
  onApplySampleText,
  onEnablePreviewFeature,
}: PreviewAdvancedOpenTypePanelProps) {
  const { tr } = useUiLocale();
  const sc = project.shapingConfig;

  const glyphByName = useMemo(
    () => new Map(project.glyphs.map((g) => [g.productionName, g])),
    [project.glyphs],
  );
  const glyphsById = useMemo(() => buildGlyphLookupMap(project.glyphs), [project.glyphs]);

  return (
    <div data-testid="advanced-opentype-panel" className="@container space-y-4 min-w-0">
      <datalist id="maharif-glyph-production-names">
        {project.glyphs.map((g) => (
          <option key={g.id} value={g.productionName}>
            {g.arabicName} ({g.transliteration})
          </option>
        ))}
      </datalist>

      {/* Master Advanced GSUB switches */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-3 py-2 bg-surface-panel border border-line-default rounded-none">
        <label className="inline-flex items-center gap-2 text-xs text-ink-primary cursor-pointer">
          <StudioCheckbox
            data-testid="enable-locl-checkbox"
            checked={sc.enableLocalization !== false}
            onChange={(e) =>
              onUpdateShaping({ ...sc, enableLocalization: e.target.checked })
            }
          />
          <span dir="ltr" className="font-mono text-accent-primary">locl</span>
          <span>{tr('Localized Forms', 'التوطين اللغوي')}</span>
        </label>

        <label className="inline-flex items-center gap-2 text-xs text-ink-primary cursor-pointer">
          <StudioCheckbox
            data-testid="enable-ccmp-checkbox"
            checked={sc.enableGlyphComposition !== false}
            onChange={(e) =>
              onUpdateShaping({ ...sc, enableGlyphComposition: e.target.checked })
            }
          />
          <span dir="ltr" className="font-mono text-accent-primary">ccmp</span>
          <span>{tr('Composition / Decomposition', 'التركيب والتفكيك')}</span>
        </label>

        <label className="inline-flex items-center gap-2 text-xs text-ink-primary cursor-pointer">
          <StudioCheckbox
            checked={sc.enableContextualAlternates ?? true}
            onChange={(e) =>
              onUpdateShaping({ ...sc, enableContextualAlternates: e.target.checked })
            }
          />
          <span dir="ltr" className="font-mono text-accent-primary">calt</span>
          <span>{tr('Contextual Alternates', 'البدائل السياقية')}</span>
        </label>

        <label className="inline-flex items-center gap-2 text-xs text-ink-primary cursor-pointer">
          <StudioCheckbox
            checked={sc.enableDiscretionaryLigatures ?? true}
            onChange={(e) =>
              onUpdateShaping({ ...sc, enableDiscretionaryLigatures: e.target.checked })
            }
          />
          <span dir="ltr" className="font-mono text-accent-primary">dlig</span>
          <span>{tr('Discretionary Ligatures', 'التراكيب الاختيارية')}</span>
        </label>

        <label className="inline-flex items-center gap-2 text-xs text-ink-primary cursor-pointer">
          <StudioCheckbox
            data-testid="enable-aalt-checkbox"
            checked={sc.enableAccessAllAlternates !== false}
            onChange={(e) =>
              onUpdateShaping({ ...sc, enableAccessAllAlternates: e.target.checked })
            }
          />
          <span dir="ltr" className="font-mono text-accent-primary">aalt</span>
          <span>
            {tr(
              'Access All Alternates (Illustrator / InDesign)',
              'جميع البدائل تلقائياً (Illustrator / InDesign)',
            )}
          </span>
        </label>
      </div>

      {/* 1 & 2. Contextual Alternates + Multi-Glyph Ligatures */}
      <div className="grid grid-cols-1 @[760px]:grid-cols-2 gap-4">
        <ContextualRulesSection
          project={project}
          glyphByName={glyphByName}
          onUpdateShaping={onUpdateShaping}
          onOpenGlyph={onOpenGlyph}
          onAddCustomGlyphSlot={onAddCustomGlyphSlot}
          onEnablePreviewFeature={onEnablePreviewFeature}
        />
        <CustomLigaturesSection
          project={project}
          glyphByName={glyphByName}
          onUpdateShaping={onUpdateShaping}
          onOpenGlyph={onOpenGlyph}
          onAddCustomGlyphSlot={onAddCustomGlyphSlot}
          onEnablePreviewFeature={onEnablePreviewFeature}
        />
      </div>

      {/* 3. Localization (locl) + Composition / Decomposition (ccmp) */}
      <LocalizationAndCcmpSection
        project={project}
        glyphByName={glyphByName}
        onUpdateShaping={onUpdateShaping}
        onOpenGlyph={onOpenGlyph}
        onAddCustomGlyphSlot={onAddCustomGlyphSlot}
      />

      {/* 4. Stylistic Set Labels + Kashida Inspector */}
      <StylisticSetsAndKashidaSection
        project={project}
        sampleText={sampleText}
        glyphsById={glyphsById}
        onUpdateShaping={onUpdateShaping}
        onOpenGlyph={onOpenGlyph}
        onApplySampleText={onApplySampleText}
      />
    </div>
  );
}
