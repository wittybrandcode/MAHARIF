import { useEffect, useMemo, useState } from 'react';
import { ArrowSquareOut, Sparkle } from '@phosphor-icons/react';
import {
  detectSmartDotFamilyForGlyph,
  findSmartDotSpecForGlyph,
  SMART_DOT_FAMILIES,
  type ApplySmartDotsOptions,
  type ApplySmartDotsResult,
  type MasterDotKind,
  type SmartDotStyle,
} from '../../../../domain/arabicSmartTools';
import type { FontProject, GlyphDefinition } from '../../../../domain/types';
import { useUiLocale } from '../../../../i18n/uiLocale';
import { StudioSelect } from '../../../ui/StudioSelect';

interface SmartDotShortcutsCardProps {
  project: FontProject;
  glyph: GlyphDefinition;
  onSelectGlyph: (glyphId: string) => void;
  onApplySmartDotComponents: (options: ApplySmartDotsOptions) => ApplySmartDotsResult | null;
}

export function SmartDotShortcutsCard({
  project,
  glyph,
  onSelectGlyph,
  onApplySmartDotComponents,
}: SmartDotShortcutsCardProps) {
  const { locale, tr } = useUiLocale();
  const detectedFamily = useMemo(() => detectSmartDotFamilyForGlyph(glyph), [glyph]);
  const activeGlyphDotSpec = useMemo(() => findSmartDotSpecForGlyph(glyph), [glyph]);
  const [smartFamilyId, setSmartFamilyId] = useState<string>(
    () => detectedFamily?.id ?? SMART_DOT_FAMILIES[0].id,
  );
  const [smartDotStyle, setSmartDotStyle] = useState<SmartDotStyle>('diamond');
  const [smartDotScope, setSmartDotScope] = useState<'family_all_forms' | 'current_glyph'>(
    'family_all_forms',
  );
  const [lastSmartDotSummary, setLastSmartDotSummary] = useState<{
    linkedCount: number;
    createdCount: number;
  } | null>(null);

  useEffect(() => {
    if (detectedFamily) {
      setSmartFamilyId(detectedFamily.id);
    }
  }, [detectedFamily]);

  const masterDotGlyphs = useMemo(() => {
    const kinds: MasterDotKind[] = ['nuqta1', 'nuqta2', 'nuqta3'];
    return kinds
      .map((kind) => project.glyphs.find((g) => g.productionName === kind) ?? null)
      .filter((g): g is GlyphDefinition => Boolean(g));
  }, [project.glyphs]);

  const selectedSmartFamily = useMemo(
    () => SMART_DOT_FAMILIES.find((f) => f.id === smartFamilyId) ?? SMART_DOT_FAMILIES[0],
    [smartFamilyId],
  );

  const canApplyCurrentGlyph = Boolean(
    activeGlyphDotSpec && activeGlyphDotSpec.family.id === selectedSmartFamily.id,
  );

  return (
    <div
      data-testid="smart-dots-panel"
      className="p-2.5 bg-surface-well border border-accent-border rounded-none space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10.5px] font-semibold text-ink-primary">
          {tr('Arabic Rasm Dot Components', 'مكونات نقاط عائلات الرسم')}
        </span>
        <span dir="rtl" className="font-arabic-specimen text-xs text-accent-primary">
          {selectedSmartFamily.sampleChars}
        </span>
      </div>

      <div className="space-y-1">
        <label htmlFor="smart-dots-family-select" className="block text-[10px] text-ink-muted">
          {tr('Letter Family', 'عائلة الحروف')}
        </label>
        <StudioSelect
          id="smart-dots-family-select"
          data-testid="smart-dots-family-select"
          size="xs"
          wrapperClassName="w-full"
          value={smartFamilyId}
          onChange={(e) => setSmartFamilyId(e.target.value)}
        >
          {SMART_DOT_FAMILIES.map((fam) => (
            <option key={fam.id} value={fam.id}>
              {locale === 'ar' ? `${fam.labelAr}` : `${fam.labelEn} (${fam.sampleChars})`}
            </option>
          ))}
        </StudioSelect>
      </div>

      <div className="space-y-1">
        <span className="block text-[10px] text-ink-muted">
          {tr('Master Nuqta Style', 'شكل النقطة الأصلية')}
        </span>
        <div className="grid grid-cols-3 gap-1">
          {(
            [
              ['diamond', tr('Diamond ◇', 'معيّن ◇')],
              ['round', tr('Round ●', 'دائري ●')],
              ['square', tr('Square ■', 'مربع ■')],
            ] as const
          ).map(([st, label]) => (
            <button
              key={st}
              type="button"
              data-testid={`smart-dots-style-${st}`}
              onClick={() => setSmartDotStyle(st)}
              className={`py-1 px-1 text-[10px] rounded-none cursor-pointer ${
                smartDotStyle === st ? 'studio-btn-active' : 'studio-btn'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1">
        <span className="block text-[10px] text-ink-muted">
          {tr('Apply Scope', 'نطاق التطبيق')}
        </span>
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            data-testid="smart-dots-scope-family"
            onClick={() => setSmartDotScope('family_all_forms')}
            className={`py-1 px-1.5 text-[10px] rounded-none cursor-pointer ${
              smartDotScope === 'family_all_forms' ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            {tr('Entire Family', 'العائلة كاملة')}
          </button>
          <button
            type="button"
            data-testid="smart-dots-scope-current"
            disabled={!canApplyCurrentGlyph}
            onClick={() => setSmartDotScope('current_glyph')}
            className={`py-1 px-1.5 text-[10px] rounded-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              smartDotScope === 'current_glyph' && canApplyCurrentGlyph
                ? 'studio-btn-active'
                : 'studio-btn'
            }`}
          >
            {tr('Active Glyph', 'الحرف الحالي')}
          </button>
        </div>
      </div>

      <button
        type="button"
        data-testid="smart-dots-apply"
        onClick={() => {
          const effectiveScope =
            smartDotScope === 'current_glyph' && !canApplyCurrentGlyph
              ? 'family_all_forms'
              : smartDotScope;
          const res = onApplySmartDotComponents({
            familyId: selectedSmartFamily.id,
            scope: effectiveScope,
            activeGlyphId: glyph.id,
            style: smartDotStyle,
            regenerateMasters: false,
          });
          if (res) {
            setLastSmartDotSummary({
              linkedCount: res.linkedGlyphIds.length,
              createdCount: res.createdMasters.length,
            });
          }
        }}
        className="studio-btn-primary w-full py-1.5 px-2.5 text-[11px] font-semibold rounded-none inline-flex items-center justify-center gap-1.5 cursor-pointer"
      >
        <Sparkle weight="fill" className="w-3.5 h-3.5" />
        <span>
          {smartDotScope === 'current_glyph' && canApplyCurrentGlyph
            ? tr('Link Smart Dot to Active Glyph', 'ربط النقطة بالحرف الحالي')
            : tr('Apply Smart Dots to Family', 'تطبيق النقاط على العائلة')}
        </span>
      </button>

      {lastSmartDotSummary && (
        <div
          data-testid="smart-dots-result-banner"
          className="px-2 py-1 bg-accent-surface border border-accent-border text-[10px] text-accent-bright flex items-center justify-between gap-2"
        >
          <span>
            {tr(
              `Linked ${lastSmartDotSummary.linkedCount} glyph(s)`,
              `تم ربط ${lastSmartDotSummary.linkedCount} حرف`,
            )}
          </span>
          {lastSmartDotSummary.createdCount > 0 && (
            <span className="font-mono text-accent-primary">
              +{lastSmartDotSummary.createdCount} {tr('masters', 'أصل')}
            </span>
          )}
        </div>
      )}

      {masterDotGlyphs.length > 0 && (
        <div className="pt-1.5 border-t border-line-subtle space-y-1">
          <div className="text-[9.5px] uppercase tracking-wider text-ink-muted">
            {tr('Edit Master Dots (Live Sync)', 'تعديل أصول النقاط (تحديث حي)')}
          </div>
          <div className="flex flex-wrap gap-1">
            {masterDotGlyphs.map((mGlyph) => (
              <button
                key={mGlyph.id}
                type="button"
                data-testid={`smart-dots-master-${mGlyph.productionName}`}
                onClick={() => onSelectGlyph(mGlyph.id)}
                className="studio-btn inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-mono hover:border-accent-primary rounded-none cursor-pointer"
              >
                <span>{mGlyph.productionName}</span>
                <ArrowSquareOut weight="fill" className="w-2.5 h-2.5 text-accent-primary" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
