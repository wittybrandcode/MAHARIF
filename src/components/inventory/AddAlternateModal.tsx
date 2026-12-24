import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { PenNib, Plus, Sparkle, X } from '@phosphor-icons/react';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../../domain/componentResolver';
import {
  buildAlternateMetadata,
  CHARACTER_VARIANT_TAGS,
  DECORATIVE_ALTERNATE_FEATURES,
  getActiveCharacterVariantTags,
  getFeatureDisplayName,
  getNextUnusedCharacterVariantTag,
  isCharacterVariantTag,
  isStylisticSetTag,
  listEligibleAlternateBaseGlyphs,
  STYLISTIC_SET_TAGS,
  suggestAlternateProductionName,
  type StylisticAlternateFeatureTag,
} from '../../domain/stylisticAlternates';
import type {
  FontProject,
  GlyphDefinition,
  GlyphForm,
  JoiningType,
  OpenTypeFeatureTag,
} from '../../domain/types';
import { localizeGlyphForm, useUiLocale } from '../../i18n/uiLocale';
import { GlyphOutlineThumb } from '../GlyphOutlineThumb';
import { StudioTooltip } from '../StudioTooltip';
import { StudioCheckbox } from '../ui/StudioCheckbox';
import { StudioModal } from '../ui/StudioModal';
import { StudioSelect } from '../ui/StudioSelect';
import { STUDIO_TEXT_INPUT_COMPACT_CLASS } from '../ui/studioFieldClasses';

export interface AddAlternateSubmission {
  productionName: string;
  kind: 'alternate';
  openTypeFeature: OpenTypeFeatureTag;
  baseChar: string;
  baseUnicode: string | null;
  referenceDisplay: string;
  arabicName: string;
  transliteration: string;
  joiningType: JoiningType;
  form: GlyphForm;
  duplicateFromGlyphId?: string;
}

interface AddAlternateModalProps {
  open: boolean;
  project: FontProject;
  initialBaseGlyphId?: string | null;
  onClose: () => void;
  onCreateAlternate: (
    input: AddAlternateSubmission,
    openInWorkspace: boolean,
  ) => GlyphDefinition | null;
}

export function AddAlternateModal({
  open,
  project,
  initialBaseGlyphId = null,
  onClose,
  onCreateAlternate,
}: AddAlternateModalProps) {
  const { locale, tr } = useUiLocale();

  const eligibleBaseGlyphs = useMemo(
    () => listEligibleAlternateBaseGlyphs(project),
    [project],
  );
  const glyphsById = useMemo(() => buildGlyphLookupMap(project.glyphs), [project.glyphs]);
  const existingNames = useMemo(
    () => new Set(project.glyphs.map((g) => g.productionName)),
    [project.glyphs],
  );

  const [baseSearch, setBaseSearch] = useState('');
  const [selectedBaseId, setSelectedBaseId] = useState<string>('');
  const [featureTag, setFeatureTag] = useState<StylisticAlternateFeatureTag>('salt');
  const [productionName, setProductionName] = useState('');
  const [nameEditedManually, setNameEditedManually] = useState(false);
  const [duplicateBaseOutline, setDuplicateBaseOutline] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filteredBaseGlyphs = useMemo(() => {
    const q = baseSearch.trim().toLowerCase();
    if (!q) return eligibleBaseGlyphs;
    return eligibleBaseGlyphs.filter(
      (g) =>
        g.productionName.toLowerCase().includes(q) ||
        g.transliteration.toLowerCase().includes(q) ||
        g.arabicName.includes(q) ||
        g.baseChar.includes(q),
    );
  }, [eligibleBaseGlyphs, baseSearch]);

  const selectedBaseGlyph = useMemo(() => {
    return (
      filteredBaseGlyphs.find((g) => g.id === selectedBaseId) ??
      filteredBaseGlyphs[0] ??
      eligibleBaseGlyphs[0] ??
      null
    );
  }, [eligibleBaseGlyphs, filteredBaseGlyphs, selectedBaseId]);

  useEffect(() => {
    if (!open) return;
    const preferred =
      (initialBaseGlyphId &&
        eligibleBaseGlyphs.find((g) => g.id === initialBaseGlyphId)) ||
      eligibleBaseGlyphs[0] ||
      null;
    const nextBaseId = preferred?.id ?? '';
    setBaseSearch('');
    setSelectedBaseId(nextBaseId);
    setFeatureTag('salt');
    setNameEditedManually(false);
    setErrorMsg(null);
    if (preferred) {
      setProductionName(suggestAlternateProductionName(preferred, 'salt', existingNames));
      setDuplicateBaseOutline(glyphHasResolvedArtwork(preferred, glyphsById));
    } else {
      setProductionName('');
      setDuplicateBaseOutline(false);
    }
  }, [open, initialBaseGlyphId, eligibleBaseGlyphs, existingNames, glyphsById]);

  useEffect(() => {
    if (!open || !selectedBaseGlyph || nameEditedManually) return;
    setProductionName(suggestAlternateProductionName(selectedBaseGlyph, featureTag, existingNames));
  }, [open, selectedBaseGlyph, featureTag, existingNames, nameEditedManually]);

  const nextUnusedCvTag = useMemo(
    () => getNextUnusedCharacterVariantTag(project),
    [project],
  );
  const activeCvTags = useMemo(
    () => getActiveCharacterVariantTags(project, { includeLabeled: true }),
    [project],
  );

  if (!open) return null;

  const baseHasArtwork = selectedBaseGlyph
    ? glyphHasResolvedArtwork(selectedBaseGlyph, glyphsById)
    : false;

  const featureDescription = (tag: StylisticAlternateFeatureTag): string => {
    const customSsLabel = isStylisticSetTag(tag)
      ? project.shapingConfig.stylisticSetLabels?.[tag]
      : undefined;
    const customCvLabel = isCharacterVariantTag(tag)
      ? project.shapingConfig.characterVariantLabels?.[tag]
      : undefined;
    const customLabel = customSsLabel || customCvLabel;
    if (customLabel?.trim()) {
      return `${tag} — ${customLabel.trim()}`;
    }
    return `${tag} — ${getFeatureDisplayName(tag, locale)}`;
  };

  const handleSubmit = (openInWorkspace: boolean) => {
    if (!selectedBaseGlyph) return;
    const trimmed = productionName
      .trim()
      .replace(/[^A-Za-z0-9._-]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (!trimmed) {
      setErrorMsg(
        tr(
          'Enter a valid Latin production name (e.g. beh.init.alt or beh.init.ss01).',
          'أدخل اسم إنتاج لاتينياً صالحاً (مثل beh.init.alt أو beh.init.ss01).',
        ),
      );
      return;
    }
    if (existingNames.has(trimmed)) {
      setErrorMsg(
        tr(
          `A glyph named "${trimmed}" already exists. Choose a different name or feature set.`,
          `يوجد محرف باسم "${trimmed}" مسبقاً. اختر اسماً أو مجموعة أسلوبية أخرى.`,
        ),
      );
      return;
    }
    setErrorMsg(null);
    const meta = buildAlternateMetadata(selectedBaseGlyph, featureTag);
    const created = onCreateAlternate(
      {
        productionName: trimmed,
        kind: 'alternate',
        openTypeFeature: featureTag,
        baseChar: selectedBaseGlyph.baseChar,
        baseUnicode: selectedBaseGlyph.baseUnicode ?? selectedBaseGlyph.unicode ?? null,
        referenceDisplay: selectedBaseGlyph.referenceDisplay,
        arabicName: meta.arabicName,
        transliteration: meta.transliteration,
        joiningType: selectedBaseGlyph.joiningType,
        form: selectedBaseGlyph.form,
        duplicateFromGlyphId:
          duplicateBaseOutline && baseHasArtwork ? selectedBaseGlyph.id : undefined,
      },
      openInWorkspace,
    );
    if (created) {
      onClose();
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    handleSubmit(false);
  };

  return (
    <StudioModal
      open={open}
      onClose={onClose}
      size="md"
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      ariaLabelledBy="add-alternate-modal-title"
      testId="add-alternate-modal"
      panelClassName="max-w-lg bg-surface-raised border-line-strong rounded-none shadow-2xl"
      header={
        <div className="px-5 py-3 bg-surface-hover border-b border-line-default flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkle weight="fill" className="w-4 h-4 text-accent-primary shrink-0" />
            <h2
              id="add-alternate-modal-title"
              className="text-sm font-semibold text-ink-primary truncate"
            >
              {tr('Add Stylistic Alternate', 'إضافة بديل أسلوبي')}
            </h2>
          </div>
          <StudioTooltip label={tr('Close', 'إغلاق')} side={locale === 'ar' ? 'right' : 'left'}>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Close add alternate dialog', 'إغلاق نافذة إضافة البديل')}
              className="studio-btn p-1.5 rounded-none cursor-pointer"
            >
              <X weight="bold" className="w-3.5 h-3.5" />
            </button>
          </StudioTooltip>
        </div>
      }
    >
      <form onSubmit={handleFormSubmit} className="bg-surface-panel">
        <div className="p-5 space-y-4">
          <p className="text-[11.5px] text-ink-secondary leading-relaxed">
            {tr(
              'Create a dynamic OpenType alternate (salt, swsh, jalt, titl, ornm, rand, ss01–ss20, or cv01–cv99) linked to any Arabic letter form. It compiles automatically into GSUB (including aalt) and appears in the live preview.',
              'أنشئ بديلاً أسلوبياً أو زخرفياً (salt، swsh، jalt، titl، ornm، rand، ss01–ss20، أو cv01–cv99) مرتبطاً بأي حرف أو شكل موضعي. يُضمَّن تلقائياً في جدول OpenType GSUB (بما في ذلك aalt) والمعاينة الحيّة.',
            )}
          </p>

          <div className="space-y-2">
            <label
              htmlFor="add-alternate-base-search"
              className="block text-[11px] font-medium text-ink-secondary"
            >
              {tr('Base Glyph / Positional Form', 'الحرف أو الشكل الأساسي')}
            </label>
            <input
              id="add-alternate-base-search"
              type="text"
              dir="auto"
              value={baseSearch}
              onChange={(e) => setBaseSearch(e.target.value)}
              placeholder={tr('Filter base glyph (e.g. beh.init, كاف, lam_alef)…', 'تصفية الحرف الأساسي (مثل beh.init أو كاف)…')}
              className={STUDIO_TEXT_INPUT_COMPACT_CLASS}
            />
            <StudioSelect
              id="add-alternate-base-select"
              data-testid="add-alternate-base-select"
              wrapperClassName="w-full"
              value={selectedBaseGlyph?.id ?? ''}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedBaseId(nextId);
                setNameEditedManually(false);
                const nextGlyph = eligibleBaseGlyphs.find((g) => g.id === nextId);
                if (nextGlyph) {
                  setDuplicateBaseOutline(glyphHasResolvedArtwork(nextGlyph, glyphsById));
                }
              }}
            >
              {filteredBaseGlyphs.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.productionName} — {locale === 'ar' ? g.arabicName : g.transliteration} (
                  {localizeGlyphForm(g.form, locale)})
                </option>
              ))}
            </StudioSelect>

            {selectedBaseGlyph && (
              <div className="flex items-center gap-3 p-2.5 bg-surface-raised border border-line-default">
                <div className="w-11 h-11 bg-surface-canvas border border-white/[0.08] flex items-center justify-center shrink-0 overflow-hidden">
                  {baseHasArtwork ? (
                    <GlyphOutlineThumb
                      glyph={selectedBaseGlyph}
                      fontMetrics={project.metrics}
                      glyphsById={glyphsById}
                      className="w-full h-full p-1"
                    />
                  ) : (
                    <span dir="rtl" className="font-arabic-specimen text-xl text-ink-primary">
                      {selectedBaseGlyph.referenceDisplay}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1 text-[11px]">
                  <div className="font-medium text-ink-bright truncate">
                    {locale === 'ar' ? selectedBaseGlyph.arabicName : selectedBaseGlyph.transliteration}
                  </div>
                  <div className="font-mono text-accent-soft">
                    <span dir="ltr" className="inline-block">
                      {selectedBaseGlyph.productionName}
                      {selectedBaseGlyph.unicode ? ` · ${selectedBaseGlyph.unicode}` : ''}
                    </span>
                  </div>
                  <div className="text-ink-muted">
                    {localizeGlyphForm(selectedBaseGlyph.form, locale)} ·{' '}
                    {baseHasArtwork
                      ? tr('Has vector outline', 'يحتوي على مسار متجه')
                      : tr('Empty slot', 'خانة فارغة')}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="add-alternate-feature-select"
                className="block text-[11px] font-medium text-ink-secondary mb-1"
              >
                {tr('OpenType Feature', 'ميزة OpenType')}
              </label>
              <StudioSelect
                id="add-alternate-feature-select"
                data-testid="add-alternate-feature-select"
                wrapperClassName="w-full"
                value={featureTag}
                onChange={(e) => {
                  setFeatureTag(e.target.value as StylisticAlternateFeatureTag);
                  setNameEditedManually(false);
                }}
              >
                <optgroup label={tr('Primary Stylistic Alternate', 'البديل الأسلوبي العام')}>
                  <option value="salt">{featureDescription('salt')}</option>
                </optgroup>
                <optgroup label={tr('Decorative, Justification & Hand-Drawn', 'الزخرفي والضبط والخط الحر')}>
                  {DECORATIVE_ALTERNATE_FEATURES.map((tag) => (
                    <option key={tag} value={tag}>
                      {featureDescription(tag)}
                    </option>
                  ))}
                </optgroup>
                <optgroup label={tr('Character Variants (Smart cv01–cv99)', 'متغيرات الحرف (اقتراح ذكي cv01–cv99)')}>
                  <option value={nextUnusedCvTag}>
                    {tr(
                      `${nextUnusedCvTag} — Suggested next unused variant`,
                      `${nextUnusedCvTag} — أول متغير حرف غير مستخدم (مقترح)`,
                    )}
                  </option>
                  {activeCvTags
                    .filter((tag) => tag !== nextUnusedCvTag)
                    .map((tag) => (
                      <option key={tag} value={tag}>
                        {featureDescription(tag)}
                      </option>
                    ))}
                  {isCharacterVariantTag(featureTag) &&
                    featureTag !== nextUnusedCvTag &&
                    !activeCvTags.includes(featureTag) && (
                      <option value={featureTag}>{featureDescription(featureTag)}</option>
                    )}
                </optgroup>
                <optgroup label={tr('Stylistic Sets (ss01–ss20)', 'المجموعات الأسلوبية (ss01–ss20)')}>
                  {STYLISTIC_SET_TAGS.map((tag) => (
                    <option key={tag} value={tag}>
                      {featureDescription(tag)}
                    </option>
                  ))}
                </optgroup>
              </StudioSelect>
              {isCharacterVariantTag(featureTag) && (
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="text-[10.5px] text-ink-muted whitespace-nowrap">
                    {tr('Exact cv slot:', 'تحديد رقم cv:')}
                  </span>
                  <StudioSelect
                    size="sm"
                    dir="ltr"
                    data-testid="add-alternate-cv-exact-select"
                    wrapperClassName="flex-1"
                    value={featureTag}
                    onChange={(e) => {
                      setFeatureTag(e.target.value as StylisticAlternateFeatureTag);
                      setNameEditedManually(false);
                    }}
                    className="font-mono"
                  >
                    {CHARACTER_VARIANT_TAGS.map((cv) => (
                      <option key={cv} value={cv}>
                        {cv}
                        {cv === nextUnusedCvTag ? tr(' (next unused)', ' (فارغ مقترح)') : ''}
                      </option>
                    ))}
                  </StudioSelect>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="add-alternate-name-input"
                className="block text-[11px] font-medium text-ink-secondary mb-1"
              >
                {tr('Production Name', 'اسم الإنتاج')}
              </label>
              <input
                id="add-alternate-name-input"
                data-testid="add-alternate-name-input"
                type="text"
                dir="ltr"
                value={productionName}
                onChange={(e) => {
                  setProductionName(e.target.value);
                  setNameEditedManually(true);
                  setErrorMsg(null);
                }}
                className={`${STUDIO_TEXT_INPUT_COMPACT_CLASS} font-mono`}
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-ink-primary cursor-pointer pt-1">
            <StudioCheckbox
              data-testid="add-alternate-duplicate-checkbox"
              checked={duplicateBaseOutline && baseHasArtwork}
              disabled={!baseHasArtwork}
              onChange={(e) => setDuplicateBaseOutline(e.target.checked)}
            />
            <span className="leading-snug">
              <span className="block font-medium">
                {tr(
                  'Duplicate base glyph outline & anchors as starting point',
                  'نسخ مسار الحرف الأساسي ومرتكزاته كنقطة بداية للتعديل',
                )}
              </span>
              <span className="block text-[10.5px] text-ink-muted mt-0.5">
                {baseHasArtwork
                  ? tr(
                      'Copies curves, advance width, and mark anchors so you can immediately tweak the alternate.',
                      'ينسخ المنحنيات وعرض الحرف ونقاط التشكيل لتعدّل البديل مباشرةً دون البدء من الصفر.',
                    )
                  : tr(
                      'Base glyph currently has no outline; the alternate will be created as an empty slot.',
                      'الحرف الأساسي فارغ حالياً؛ ستُنشأ خانة البديل فارغة وجاهزة للرسم.',
                    )}
              </span>
            </span>
          </label>

          {errorMsg && (
            <div
              role="alert"
              className="px-3 py-2 bg-status-danger-surface border border-status-danger-border text-[11.5px] text-status-danger-soft"
            >
              {errorMsg}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-line-default bg-surface-hover flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="studio-btn px-3 py-1.5 text-xs font-medium rounded-none cursor-pointer"
          >
            {tr('Cancel', 'إلغاء')}
          </button>
          <button
            type="button"
            disabled={!selectedBaseGlyph}
            data-testid="add-alternate-create-open-btn"
            onClick={() => handleSubmit(true)}
            className="studio-btn-elevated inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-none cursor-pointer disabled:opacity-40"
          >
            <PenNib weight="fill" className="w-3.5 h-3.5 text-accent-soft" />
            <span>{tr('Create & Draw', 'إنشاء وفتح للرسم')}</span>
          </button>
          <button
            type="submit"
            disabled={!selectedBaseGlyph}
            data-testid="add-alternate-submit-btn"
            className="studio-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs rounded-none cursor-pointer disabled:opacity-40"
          >
            <Plus weight="bold" className="w-3.5 h-3.5" />
            <span>{tr('Add Alternate', 'إضافة البديل')}</span>
          </button>
        </div>
      </form>
    </StudioModal>
  );
}
