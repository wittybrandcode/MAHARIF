import { useMemo, useState } from 'react';
import {
  KASHIDA_CHAR,
  insertKashidaIntoArabicText,
  stripKashidaFromText,
} from '../../../domain/arabicShapingEngine';
import {
  computeCompositeBounds,
  glyphHasResolvedArtwork,
} from '../../../domain/componentResolver';
import {
  getActiveStylisticSetTags,
  STYLISTIC_SET_TAGS,
} from '../../../domain/stylisticAlternates';
import type {
  FontProject,
  GlyphDefinition,
  ShapingConfig,
  StylisticSetTag,
} from '../../../domain/types';
import { useUiLocale } from '../../../i18n/uiLocale';
import { StudioSelect } from '../../ui/StudioSelect';
import { STUDIO_TEXT_INPUT_BASE } from '../../ui/studioFieldClasses';

interface StylisticSetsAndKashidaSectionProps {
  project: FontProject;
  sampleText: string;
  glyphsById: ReadonlyMap<string, GlyphDefinition>;
  onUpdateShaping: (config: ShapingConfig) => void;
  onOpenGlyph: (glyphId: string) => void;
  onApplySampleText?: (text: string) => void;
}

export function StylisticSetsAndKashidaSection({
  project,
  sampleText,
  glyphsById,
  onUpdateShaping,
  onOpenGlyph,
  onApplySampleText,
}: StylisticSetsAndKashidaSectionProps) {
  const { tr } = useUiLocale();
  const sc = project.shapingConfig;

  const [extraLabelSets, setExtraLabelSets] = useState<StylisticSetTag[]>([]);
  const [addLabelTag, setAddLabelTag] = useState<StylisticSetTag>('ss06');

  const visibleLabelSets = useMemo(() => {
    const active = getActiveStylisticSetTags(project, { includeLabeled: true });
    const baseList = active.length > 0 ? active : (['ss01', 'ss02', 'ss03'] as const);
    const merged = new Set<StylisticSetTag>([...baseList, ...extraLabelSets]);
    return STYLISTIC_SET_TAGS.filter((tag) => merged.has(tag));
  }, [extraLabelSets, project]);

  const remainingLabelSets = useMemo(
    () => STYLISTIC_SET_TAGS.filter((tag) => !visibleLabelSets.includes(tag)),
    [visibleLabelSets],
  );

  const tatweelSlot = useMemo(
    () =>
      project.glyphs.find((g) => g.productionName === 'tatweel' || g.unicode === 'U+0640') ??
      null,
    [project.glyphs],
  );
  const tatweelBounds = useMemo(
    () =>
      tatweelSlot && glyphHasResolvedArtwork(tatweelSlot, glyphsById)
        ? computeCompositeBounds(tatweelSlot, glyphsById)
        : null,
    [glyphsById, tatweelSlot],
  );
  const tatweelTolerance = Math.max(40, Math.round(project.metrics.unitsPerEm * 0.08));
  const tatweelBaselineAligned = Boolean(
    tatweelBounds &&
      tatweelBounds.minY <= project.metrics.baseline + tatweelTolerance &&
      tatweelBounds.maxY >= project.metrics.baseline - tatweelTolerance,
  );

  return (
    <div className="grid grid-cols-1 @[760px]:grid-cols-2 gap-4">
      <section className="min-w-0 bg-surface-panel border border-line-default rounded-none p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-ink-primary">
            {tr('Stylistic Sets Names (ss01–ss20)', 'تسميات المجموعات الأسلوبية (ss01–ss20)')}
          </h3>
          {remainingLabelSets.length > 0 && (
            <div className="flex items-center gap-1" dir="ltr">
              <StudioSelect
                size="sm"
                aria-label={tr('Select stylistic set to label', 'اختر مجموعة أسلوبية للتسمية')}
                value={
                  remainingLabelSets.includes(addLabelTag)
                    ? addLabelTag
                    : remainingLabelSets[0]
                }
                onChange={(e) => setAddLabelTag(e.target.value as StylisticSetTag)}
                className="font-mono text-[10.5px]"
              >
                {remainingLabelSets.map((tag) => (
                  <option key={tag} value={tag}>
                    {tag}
                  </option>
                ))}
              </StudioSelect>
              <button
                type="button"
                onClick={() => {
                  const nextTag = remainingLabelSets.includes(addLabelTag)
                    ? addLabelTag
                    : remainingLabelSets[0];
                  if (nextTag) {
                    setExtraLabelSets((prev) =>
                      prev.includes(nextTag) ? prev : [...prev, nextTag],
                    );
                  }
                }}
                aria-label={tr('Add stylistic set label field', 'إضافة حقل تسمية لمجموعة أسلوبية')}
                className="studio-btn px-2 py-1 text-[10.5px] font-mono rounded-none cursor-pointer"
              >
                +
              </button>
            </div>
          )}
        </div>
        <div className="grid grid-cols-1 @[420px]:grid-cols-2 gap-2">
          {visibleLabelSets.map((tag) => (
            <label key={tag} className="flex items-center gap-2 text-xs">
              <span dir="ltr" className="font-mono text-[11px] text-accent-primary w-9 shrink-0">
                {tag}
              </span>
              <input
                type="text"
                maxLength={48}
                value={sc.stylisticSetLabels?.[tag] ?? ''}
                onChange={(e) =>
                  onUpdateShaping({
                    ...sc,
                    stylisticSetLabels: {
                      ...(sc.stylisticSetLabels ?? {}),
                      [tag]: e.target.value,
                    },
                  })
                }
                placeholder={tr('Optional label…', 'تسمية اختيارية…')}
                className={`flex-1 px-2 py-1 text-[11px] ${STUDIO_TEXT_INPUT_BASE}`}
              />
            </label>
          ))}
        </div>
      </section>

      <section
        data-testid="kashida-inspector-card"
        className="min-w-0 bg-surface-panel border border-line-default rounded-none p-3.5 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-ink-primary">
            {tr('Kashida Elongation Inspector (U+0640)', 'مفتش وضبط الكشيدة (U+0640)')}
          </h3>
          {tatweelSlot && (
            <button
              type="button"
              onClick={() => onOpenGlyph(tatweelSlot.id)}
              className="studio-btn px-2 py-0.5 text-[11px] text-accent-primary rounded-none cursor-pointer"
            >
              {tr('Edit tatweel', 'تعديل tatweel')}
            </button>
          )}
        </div>

        <p className="text-[11px] text-ink-secondary">
          {!tatweelSlot
            ? tr(
                'Enable Punctuation in Coverage to add the tatweel (ـ) slot.',
                'فعّل علامات الترقيم في التغطية لإضافة خانة tatweel (ـ).',
              )
            : !tatweelBounds
              ? tr(
                  'tatweel (U+0640) has no vector outline yet — draw or import a horizontal bar sitting on baseline.',
                  'خانة tatweel (U+0640) فارغة — ارسم أو استورد شريط توصيل أفقي يرتكز على خط الأساس.',
                )
              : tatweelBaselineAligned
                ? tr(
                    `tatweel baseline check OK (${Math.round(tatweelBounds.minY)}..${Math.round(tatweelBounds.maxY)} u vs baseline ${project.metrics.baseline} u).`,
                    `محاذاة الكشيدة مع خط الأساس سليمة (${Math.round(tatweelBounds.minY)}..${Math.round(tatweelBounds.maxY)} u مقارنة بخط الأساس ${project.metrics.baseline} u).`,
                  )
                : tr(
                    `Baseline mismatch: tatweel vertical bounds (${Math.round(tatweelBounds.minY)}..${Math.round(tatweelBounds.maxY)} u) miss baseline (${project.metrics.baseline} u).`,
                    `عدم تطابق خط الأساس: نطاق الكشيدة (${Math.round(tatweelBounds.minY)}..${Math.round(tatweelBounds.maxY)} u) لا يلامس خط الأساس (${project.metrics.baseline} u).`,
                  )}
        </p>

        {onApplySampleText && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() =>
                onApplySampleText(insertKashidaIntoArabicText(sampleText, 1, project))
              }
              className="studio-btn-elevated px-2.5 py-1 text-[11px] rounded-none cursor-pointer"
            >
              {tr('Insert 1× Kashida (ـ)', 'إدراج كشيدة 1× (ـ)')}
            </button>
            <button
              type="button"
              onClick={() =>
                onApplySampleText(insertKashidaIntoArabicText(sampleText, 2, project))
              }
              className="studio-btn-elevated px-2.5 py-1 text-[11px] rounded-none cursor-pointer"
            >
              {tr('Insert 2× Kashida (ـ)', 'إدراج كشيدة 2× (ـ)')}
            </button>
            {sampleText.includes(KASHIDA_CHAR) && (
              <button
                type="button"
                onClick={() => onApplySampleText(stripKashidaFromText(sampleText))}
                className="studio-btn px-2.5 py-1 text-[11px] rounded-none cursor-pointer"
              >
                {tr('Strip Kashida', 'إزالة الكشيدة')}
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
