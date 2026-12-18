import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { X } from '@phosphor-icons/react';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import { StudioTooltip } from './StudioTooltip';
import {
  generateArabicGlyphInventory,
  getCoveragePresetConfig,
} from '../domain/arabicInventory';
import {
  ARABIC_PROJECT_TEMPLATES,
  createDefaultFontMetrics,
  createMetricsForTemplate,
} from '../domain/fontUnits';
import {
  FontMetricsSchema,
  NewProjectInputSchema,
  type NewProjectInput,
} from '../domain/schemas';
import type {
  CoverageConfig,
  CoveragePreset,
  FontMetrics,
  ProjectTemplateId,
  UnitsPerEm,
} from '../domain/types';
import { useUiLocale } from '../i18n/uiLocale';
import { StudioCheckbox } from './ui/StudioCheckbox';
import { StudioNumberInput } from './ui/StudioNumberInput';
import { STUDIO_TEXT_INPUT_CLASS } from './ui/studioFieldClasses';

interface NewProjectModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (input: NewProjectInput) => Promise<void>;
}

const PRESET_OPTIONS: Array<{
  id: Exclude<CoveragePreset, 'custom'>;
  titleEn: string;
  titleAr: string;
  summary: string;
  summaryAr: string;
}> = [
  {
    id: 'standard_arabic',
    titleEn: 'Standard Arabic',
    titleAr: 'العربية القياسية',
    summary: '28 core letters, Hamza & variants, punctuation, and mandatory Lam-Alef ligatures.',
    summaryAr: '28 حرفاً أساسياً، أشكال الهمزة، علامات الترقيم، وتراكيب لام-ألف الإلزامية.',
  },
  {
    id: 'arabic_extended',
    titleEn: 'Arabic Extended',
    titleAr: 'العربية الموسعة',
    summary: 'Standard Arabic plus Tashkeel diacritics and Arabic-Indic numerals (٠–٩).',
    summaryAr: 'العربية القياسية مع الحركات التشكيلية والأرقام العربية الهندية (٠–٩).',
  },
  {
    id: 'full_arabic_editorial',
    titleEn: 'Full Arabic Editorial',
    titleAr: 'التحرير العربي الكامل',
    summary: 'Complete extended set plus optional stylistic alternates (swash Kaf, knotted Heh).',
    summaryAr: 'المجموعة الموسعة الكاملة مع البدائل الأسلوبية الاختيارية (الكاف الممتدة والهاء المعقودة).',
  },
];

export function NewProjectModal({ open, onClose, onCreate }: NewProjectModalProps) {
  const { locale, tr } = useUiLocale();
  const [familyName, setFamilyName] = useState('');
  const [styleName, setStyleName] = useState('Regular');
  const [designer, setDesigner] = useState('');
  const [foundry, setFoundry] = useState('MAHARIF');
  const [version, setVersion] = useState('1.000');
  const [templateId, setTemplateId] = useState<ProjectTemplateId>('naskh_editorial');
  const [unitsPerEm, setUnitsPerEm] = useState<UnitsPerEm>(1000);
  const [customMetrics, setCustomMetrics] = useState<FontMetrics>(() =>
    createDefaultFontMetrics(1000),
  );
  const [coverage, setCoverage] = useState<CoverageConfig>(() =>
    getCoveragePresetConfig('arabic_extended'),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalFocusTrap(dialogRef, open);

  const activeMetrics = useMemo(
    () => createMetricsForTemplate(templateId, customMetrics, unitsPerEm),
    [templateId, customMetrics, unitsPerEm],
  );

  const previewSummary = useMemo(() => {
    const slots = generateArabicGlyphInventory(
      coverage,
      activeMetrics,
      '2026-01-01T00:00:00.000Z',
    );
    const nominalCount = slots.filter((g) => g.unicode !== null).length;
    const contextualCount = slots.filter((g) => g.unicode === null).length;
    const requiredCount = slots.filter((g) => g.required).length;
    return {
      total: slots.length,
      nominalCount,
      contextualCount,
      requiredCount,
      ascender: activeMetrics.ascender,
      descender: activeMetrics.descender,
      bodyHeight: activeMetrics.arabicBodyHeight,
      defaultAdvance: activeMetrics.defaultAdvanceWidth,
    };
  }, [activeMetrics, coverage]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSelectTemplate = (id: ProjectTemplateId) => {
    setTemplateId(id);
    if (id === 'custom') {
      return;
    }
    const tpl = ARABIC_PROJECT_TEMPLATES.find((t) => t.id === id);
    if (tpl) {
      setUnitsPerEm(tpl.unitsPerEm);
      setCustomMetrics({ ...tpl.metrics });
    }
  };

  const handleSelectUnitsPerEm = (upm: UnitsPerEm) => {
    setUnitsPerEm(upm);
    if (templateId !== 'custom') {
      setTemplateId(upm === 2048 ? 'display_modern' : 'naskh_editorial');
      const next = createMetricsForTemplate(
        upm === 2048 ? 'display_modern' : 'naskh_editorial',
        undefined,
        upm,
      );
      setCustomMetrics(next);
    } else {
      setCustomMetrics(createDefaultFontMetrics(upm));
    }
  };

  const updateCustomMetricField = (
    field: keyof Omit<FontMetrics, 'unitsPerEm'>,
    raw: string,
  ) => {
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    setTemplateId('custom');
    setCustomMetrics((prev) => ({
      ...prev,
      unitsPerEm,
      [field]: Math.round(val),
    }));
  };

  const handlePresetSelect = (preset: Exclude<CoveragePreset, 'custom'>) => {
    setCoverage(getCoveragePresetConfig(preset));
  };

  const toggleGroup = (key: keyof Omit<CoverageConfig, 'preset' | 'arabicLetters'>) => {
    setCoverage((prev) => ({
      ...prev,
      preset: 'custom',
      [key]: !prev[key],
    }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (templateId === 'custom') {
      const metricCheck = FontMetricsSchema.safeParse({
        ...customMetrics,
        unitsPerEm,
      });
      if (!metricCheck.success) {
        setErrors({
          form: metricCheck.error.issues[0]?.message ?? 'Invalid custom font metrics.',
        });
        return;
      }
    }

    const parsed = NewProjectInputSchema.safeParse({
      familyName,
      styleName,
      designer,
      foundry,
      version,
      unitsPerEm,
      templateId,
      customMetrics: templateId === 'custom' ? { ...customMetrics, unitsPerEm } : undefined,
      coverage,
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setIsSubmitting(true);
    try {
      await onCreate(parsed.data);
      setFamilyName('');
      setStyleName('Regular');
      setDesigner('');
      setFoundry('MAHARIF');
      setVersion('1.000');
      setTemplateId('naskh_editorial');
      setUnitsPerEm(1000);
      setCustomMetrics(createDefaultFontMetrics(1000));
      setCoverage(getCoveragePresetConfig('arabic_extended'));
      onClose();
    } catch (err) {
      setErrors({
        form: err instanceof Error ? err.message : 'Unable to create font project.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      ref={dialogRef}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 backdrop-blur-[2px] p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-project-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-[#1A1E26] border border-white/[0.11] rounded-[12px] shadow-[0_24px_64px_rgba(0,0,0,0.62)] overflow-hidden my-auto flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-6 py-3.5 bg-[#181C24] border-b border-white/[0.07] shrink-0">
          <h2 id="new-project-modal-title" className="text-sm font-semibold text-[#ECEFF4]">
            {tr('New MAHARIF Project', 'مشروع محارف جديد')}
          </h2>
          <StudioTooltip label={tr('Close', 'إغلاق')} side={locale === 'ar' ? 'right' : 'left'}>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Close new project dialog', 'إغلاق نافذة مشروع جديد')}
              className="studio-btn p-1.5 cursor-pointer"
            >
              <X weight="bold" className="w-3.5 h-3.5" />
            </button>
          </StudioTooltip>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1 bg-[#14171D]">
          <div className="p-5 space-y-4 overflow-y-auto flex-1">
            {errors.form && (
              <div
                role="alert"
                className="px-3.5 py-2.5 text-xs text-[#FECACA] bg-[#EF4444]/12 border border-[#EF4444]/35 rounded-[6px]"
              >
                {errors.form}
              </div>
            )}

            <fieldset className="space-y-3">
              <legend className="text-xs font-semibold text-[#DCE0E8] mb-1.5">
                {tr('Identity', 'الهوية')}
              </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="new-proj-family"
                  className="block text-xs font-medium text-[#A0A7B4] mb-1.5"
                >
                  {tr('Font Family Name', 'اسم عائلة الخط')} <span className="text-red-400">*</span>
                </label>
                <input
                  id="new-proj-family"
                  type="text"
                  value={familyName}
                  onChange={(e) => setFamilyName(e.target.value)}
                  placeholder="e.g. Qalam Display"
                  autoFocus
                  className={STUDIO_TEXT_INPUT_CLASS}
                />
                {errors.familyName && (
                  <p className="text-xs text-red-400 mt-1">{errors.familyName}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="new-proj-style"
                  className="block text-xs font-medium text-[#A0A7B4] mb-1.5"
                >
                  {tr('Style / Weight', 'النمط / الوزن')} <span className="text-red-400">*</span>
                </label>
                <input
                  id="new-proj-style"
                  type="text"
                  value={styleName}
                  onChange={(e) => setStyleName(e.target.value)}
                  placeholder="Regular"
                  className={STUDIO_TEXT_INPUT_CLASS}
                />
                {errors.styleName && (
                  <p className="text-xs text-red-400 mt-1">{errors.styleName}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="new-proj-designer"
                  className="block text-xs font-medium text-[#A0A7B4] mb-1.5"
                >
                  {tr('Designer', 'المصمم')}
                </label>
                <input
                  id="new-proj-designer"
                  type="text"
                  value={designer}
                  onChange={(e) => setDesigner(e.target.value)}
                  placeholder={tr('Optional', 'اختياري')}
                  className={STUDIO_TEXT_INPUT_CLASS}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="new-proj-foundry"
                    className="block text-xs font-medium text-[#A0A7B4] mb-1.5"
                  >
                    {tr('Foundry', 'المسبك')}
                  </label>
                  <input
                    id="new-proj-foundry"
                    type="text"
                    value={foundry}
                    onChange={(e) => setFoundry(e.target.value)}
                    placeholder="MAHARIF"
                    className={STUDIO_TEXT_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label
                    htmlFor="new-proj-version"
                    className="block text-xs font-medium text-[#A0A7B4] mb-1.5"
                  >
                    {tr('Version', 'الإصدار')}
                  </label>
                  <input
                    id="new-proj-version"
                    type="text"
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    placeholder="1.000"
                    className={`${STUDIO_TEXT_INPUT_CLASS} font-mono tabular-nums`}
                  />
                  {errors.version && (
                    <p className="text-xs text-red-400 mt-1">{errors.version}</p>
                  )}
                </div>
              </div>
            </div>
          </fieldset>

          {/* Section 2: Arabic Metric Templates & UPM */}
          <fieldset className="pt-4 border-t border-white/[0.07] space-y-3">
            <legend className="text-xs font-semibold text-[#ECEFF4]">
              {tr('Metric Template', 'قالب المقاييس')}
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {ARABIC_PROJECT_TEMPLATES.map((tpl) => {
                const selected = templateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    data-testid={`template-card-${tpl.id}`}
                    onClick={() => handleSelectTemplate(tpl.id)}
                    aria-pressed={selected}
                    className={`text-start px-3.5 py-2.5 rounded-[6px] border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      selected
                        ? 'bg-[#8CC63F]/[0.12] border-[#8CC63F]/45 text-[#F2F5FA]'
                        : 'studio-btn text-[#B8BEC9]'
                    }`}
                  >
                    <span className="text-xs font-semibold truncate">
                      {tr(tpl.titleEn, tpl.titleAr)}
                    </span>
                    <span
                      dir="ltr"
                      className={`text-[10px] font-mono tabular-nums shrink-0 ${
                        selected ? 'text-[#9ED94F]' : 'text-[#8E95A2]'
                      }`}
                    >
                      {tpl.id === 'custom'
                        ? tr('Custom', 'مخصص')
                        : `${tpl.unitsPerEm} UPM · Body ${tpl.metrics.arabicBodyHeight}`}
                    </span>
                  </button>
                );
              })}
            </div>

            {templateId === 'custom' && (
              <div
                data-testid="custom-metrics-fields"
                className="bg-[#1A1E26] border border-white/[0.08] rounded-[8px] p-3.5 space-y-3"
              >
                <div className="grid grid-cols-2 gap-2.5">
                  {([1000, 2048] as UnitsPerEm[]).map((upm) => {
                    const selected = unitsPerEm === upm;
                    return (
                      <button
                        key={upm}
                        type="button"
                        onClick={() => handleSelectUnitsPerEm(upm)}
                        aria-pressed={selected}
                        className={`px-3 py-1.5 text-xs font-mono tabular-nums cursor-pointer transition-colors ${
                          selected
                            ? 'studio-btn-active'
                            : 'studio-btn text-[#B8BEC9]'
                        }`}
                      >
                        {upm} UPM
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {(
                    [
                      ['ascender', tr('Ascender', 'الصاعد')],
                      ['descender', tr('Descender', 'الهابط')],
                      ['arabicBodyHeight', tr('Body Height', 'ارتفاع الجسم')],
                      ['defaultAdvanceWidth', tr('Default Adv', 'العرض الافتراضي')],
                    ] as Array<[keyof Omit<FontMetrics, 'unitsPerEm'>, string]>
                  ).map(([field, label]) => (
                    <div key={field}>
                      <label
                        htmlFor={`custom-metric-${field}`}
                        className="block text-[11px] text-[#B8BEC9] mb-1"
                      >
                        {label}
                      </label>
                      <StudioNumberInput
                        id={`custom-metric-${field}`}
                        size="sm"
                        step={10}
                        value={customMetrics[field]}
                        onChange={(e) => updateCustomMetricField(field, e.target.value)}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </fieldset>

          {/* Section 3: Arabic Coverage */}
          <fieldset className="pt-4 border-t border-white/[0.07] space-y-3">
            <legend className="text-xs font-semibold text-[#ECEFF4]">
              {tr('Coverage', 'التغطية')}
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {PRESET_OPTIONS.map((preset) => {
                const active = coverage.preset === preset.id;
                return (
                  <StudioTooltip key={preset.id} label={tr(preset.summary, preset.summaryAr)} side="top">
                    <button
                      type="button"
                      onClick={() => handlePresetSelect(preset.id)}
                      aria-pressed={active}
                      className={`text-start px-3 py-2 rounded-[6px] border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#8CC63F]/[0.12] border-[#8CC63F]/45 text-[#F2F5FA]'
                          : 'studio-btn text-[#B8BEC9]'
                      }`}
                    >
                      <div className="text-xs font-semibold">
                        {tr(preset.titleEn, preset.titleAr)}
                      </div>
                    </button>
                  </StudioTooltip>
                );
              })}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2">
              <label className="flex items-center gap-2 text-xs text-[#7C8596] bg-[#111419] border border-white/[0.06] rounded-[6px] px-3 py-2 cursor-not-allowed">
                <StudioCheckbox checked disabled onChange={() => {}} />
                <span>{tr('Core Arabic Letters (28)', 'الحروف العربية (28)')}</span>
              </label>

              {(
                [
                  ['hamzaForms', tr('Hamza & Variants', 'أشكال الهمزة')],
                  ['diacritics', tr('Diacritics & Marks', 'الحركات والتشكيل')],
                  ['numerals', tr('Arabic-Indic Numerals', 'الأرقام العربية')],
                  ['punctuation', tr('Arabic Punctuation', 'علامات الترقيم')],
                  ['ligatures', tr('Lam-Alef Ligatures', 'تراكيب لام ألف')],
                  ['alternates', tr('Optional Alternates', 'البدائل الشكلية')],
                ] as Array<[keyof Omit<CoverageConfig, 'preset' | 'arabicLetters'>, string]>
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-2 text-xs text-[#DCE0E8] bg-[#1A1E26] border border-white/[0.08] hover:border-white/[0.14] rounded-[6px] px-3 py-2 cursor-pointer transition-colors"
                >
                  <StudioCheckbox
                    checked={coverage[key]}
                    onChange={() => toggleGroup(key)}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {/* Live Calculated Inventory Preview */}
          <div className="border-t border-white/[0.07] pt-3 flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono tabular-nums text-[#8E95A2]">
            <span>
              <strong className="text-[#ECEFF4] font-semibold">{previewSummary.total}</strong>{' '}
              {tr('slots', 'خانة')} · {previewSummary.nominalCount} cmap · {previewSummary.contextualCount} GSUB
            </span>
            <span dir="ltr">
              {unitsPerEm} UPM · Asc {previewSummary.ascender} · Desc {previewSummary.descender} · Body{' '}
              {previewSummary.bodyHeight}
            </span>
          </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 px-5 py-3 border-t border-white/[0.07] bg-[#181C24] shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="studio-btn px-4 py-1.5 text-xs font-medium transition-colors cursor-pointer"
            >
              {tr('Cancel', 'إلغاء')}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="studio-btn-primary px-4 py-1.5 text-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? tr('Creating…', 'جارٍ الإنشاء…') : tr('Create Project', 'إنشاء المشروع')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
