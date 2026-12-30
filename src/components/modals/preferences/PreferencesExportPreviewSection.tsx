import type { LocalFontFormat } from '../../../domain/localFontCompiler';
import {
  EXPORT_FORMAT_OPTIONS,
  PREVIEW_DEFAULT_FEATURE_OPTIONS,
  type PreviewDefaultFeatureTag,
  type StudioPreferences,
  type StudioPreferencesPatch,
} from '../../../domain/studioPreferences';
import { useUiLocale } from '../../../i18n/uiLocale';
import { StudioCheckbox } from '../../ui/StudioCheckbox';
import { StudioSegmentedControl } from '../../ui/StudioSegmentedControl';

interface PreferencesSectionProps {
  preferences: StudioPreferences;
  onUpdate: (patch: StudioPreferencesPatch) => void;
}

const FEATURE_LABELS: Record<PreviewDefaultFeatureTag, { en: string; ar: string }> = {
  calt: { en: 'Contextual Alternates', ar: 'البدائل السياقية' },
  clig: { en: 'Contextual Ligatures', ar: 'التراكيب السياقية' },
  liga: { en: 'Standard Ligatures', ar: 'التراكيب القياسية' },
  dlig: { en: 'Discretionary Ligatures', ar: 'التراكيب الاختيارية' },
  salt: { en: 'Stylistic Alternates', ar: 'البدائل الأسلوبية' },
};

export function PreferencesExportSection({
  preferences,
  onUpdate,
}: PreferencesSectionProps) {
  const { locale, tr } = useUiLocale();
  const { export: exp } = preferences;

  const togglePreferredFormat = (format: LocalFontFormat) => {
    const exists = exp.preferredFormats.includes(format);
    if (exists && exp.preferredFormats.length <= 1) return;
    const next = exists
      ? exp.preferredFormats.filter((f) => f !== format)
      : [...exp.preferredFormats, format];
    const nextDefault = next.includes(exp.defaultFormat) ? exp.defaultFormat : next[0];
    onUpdate({
      export: {
        preferredFormats: next,
        defaultFormat: nextDefault,
      },
    });
  };

  return (
    <div className="space-y-4">
      {/* Default Primary Format */}
      <div className="bg-surface-base border border-line-subtle p-3.5 flex items-center justify-between gap-4 flex-wrap">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-ink-bright">
            {tr('Primary Default Export Format', 'صيغة التصدير الرئيسية الافتراضية')}
          </div>
          <div className="text-[11px] text-ink-muted mt-0.5">
            {tr(
              'Pre-selected format inside the Build & Export compiler panel.',
              'الصيغة المختارة تلقائياً عند فتح لوحة البناء والتصدير المحلي.',
            )}
          </div>
        </div>
        <StudioSegmentedControl<LocalFontFormat>
          ariaLabel={tr('Primary Default Export Format', 'صيغة التصدير الرئيسية الافتراضية')}
          size="sm"
          dir="ltr"
          value={exp.defaultFormat}
          onChange={(defaultFormat) => {
            const preferredFormats = exp.preferredFormats.includes(defaultFormat)
              ? exp.preferredFormats
              : [...exp.preferredFormats, defaultFormat];
            onUpdate({ export: { defaultFormat, preferredFormats } });
          }}
          options={EXPORT_FORMAT_OPTIONS.map((fmt) => ({
            value: fmt,
            label: fmt.toUpperCase(),
            testId: `prefs-export-default-${fmt}`,
          }))}
        />
      </div>

      {/* Preferred Release Formats */}
      <div className="bg-surface-base border border-line-subtle p-3.5 space-y-2.5">
        <div>
          <div className="text-xs font-semibold text-ink-bright">
            {tr('Preferred Delivery Formats', 'صيغ التصدير المفضلة للإصدار')}
          </div>
          <div className="text-[11px] text-ink-muted mt-0.5">
            {tr(
              'Highlighted formats inside the Export dialog and Webfont packages.',
              'الصيغ المميزة كخيارات مفضلة داخل نافذة التصدير وحزم الويب.',
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {EXPORT_FORMAT_OPTIONS.map((fmt) => {
            const active = exp.preferredFormats.includes(fmt);
            return (
              <label
                key={fmt}
                className={`flex items-center justify-between gap-2 px-3 py-2 border cursor-pointer transition-colors ${
                  active
                    ? 'bg-surface-elevated border-accent-primary/45 text-ink-bright'
                    : 'bg-surface-well border-line-subtle text-ink-secondary hover:border-line-strong'
                }`}
              >
                <span dir="ltr" className="text-xs font-mono font-semibold">
                  .{fmt.toUpperCase()}
                </span>
                <StudioCheckbox
                  data-testid={`prefs-export-pref-${fmt}`}
                  checked={active}
                  onChange={() => togglePreferredFormat(fmt)}
                />
              </label>
            );
          })}
        </div>
      </div>

      {/* QA & Geometry Export Switches */}
      <div className="bg-surface-base border border-line-subtle divide-y divide-line-subtle/60">
        <label className="p-3.5 flex items-start justify-between gap-4 cursor-pointer">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink-bright">
              {tr(
                'Enable Non-Destructive Overlap Removal by Default',
                'تفعيل دمج التداخلات غير التدميري افتراضياً',
              )}
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5">
              {tr(
                'New projects start with boolean union overlap removal enabled during font export.',
                'تبدأ المشاريع الجديدة مع تفعيل إزالة التداخلات تلقائياً عند تصدير ملفات الخط.',
              )}
            </div>
          </div>
          <StudioCheckbox
            data-testid="prefs-toggle-default-remove-overlaps"
            checked={exp.defaultRemoveOverlapsOnExport}
            onChange={(e) =>
              onUpdate({ export: { defaultRemoveOverlapsOnExport: e.target.checked } })
            }
          />
        </label>

        <label className="p-3.5 flex items-start justify-between gap-4 cursor-pointer">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink-bright">
              {tr(
                'Run Commercial Quality Audit Before Export',
                'تشغيل مدقق الجودة التجارية تلقائياً قبل التصدير',
              )}
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5">
              {tr(
                'Displays live commercial readiness diagnostics right inside the Export modal.',
                'يعرض خلاصة فحص الجودة التجارية والتحذيرات الحرجة مباشرة داخل نافذة التصدير.',
              )}
            </div>
          </div>
          <StudioCheckbox
            data-testid="prefs-toggle-auto-audit"
            checked={exp.autoRunCommercialAuditBeforeExport}
            onChange={(e) =>
              onUpdate({ export: { autoRunCommercialAuditBeforeExport: e.target.checked } })
            }
          />
        </label>

        <label className="p-3.5 flex items-start justify-between gap-4 cursor-pointer">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink-bright">
              {tr(
                'Block Font Export When Critical Errors Exist',
                'منع تصدير الخط عند وجود أخطاء حرجة',
              )}
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5">
              {locale === 'ar'
                ? 'يُقفّل أزرار التنزيل مؤقتاً حتى يتم إصلاح الأخطاء الحرجة في مدقق الجودة (مع زر انتقال مباشر للإصلاح التلقائي).'
                : 'Locks direct download buttons until critical QA errors are resolved (with a 1-click jump to Auto-Fix).'}
            </div>
          </div>
          <StudioCheckbox
            data-testid="prefs-toggle-block-critical-export"
            checked={exp.blockExportOnCriticalErrors}
            onChange={(e) =>
              onUpdate({ export: { blockExportOnCriticalErrors: e.target.checked } })
            }
          />
        </label>
      </div>
    </div>
  );
}

export function PreferencesPreviewSection({
  preferences,
  onUpdate,
}: PreferencesSectionProps) {
  const { locale, tr } = useUiLocale();
  const { preview } = preferences;

  const toggleDefaultFeature = (tag: PreviewDefaultFeatureTag) => {
    const active = preview.defaultOpenTypeFeatures.includes(tag);
    const next = active
      ? preview.defaultOpenTypeFeatures.filter((t) => t !== tag)
      : [...preview.defaultOpenTypeFeatures, tag];
    onUpdate({ preview: { defaultOpenTypeFeatures: next } });
  };

  return (
    <div className="space-y-4">
      {/* Custom Default Arabic Specimen Sentence */}
      <div className="bg-surface-base border border-line-subtle p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-ink-bright">
              {tr('Default Arabic Proof Sentence', 'جملة المعاينة العربية الافتراضية')}
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5">
              {tr(
                'Loaded automatically whenever you open Shaping & Preview (leave empty for studio default).',
                'تُحمّل تلقائياً في كل مرة تفتح فيها شاشة الربط والمعاينة (اتركها فارغة لاستخدام الجملة الافتراضية).',
              )}
            </div>
          </div>
          {preview.defaultSampleText && (
            <button
              type="button"
              onClick={() => onUpdate({ preview: { defaultSampleText: '' } })}
              className="h-7 px-2.5 text-[11px] studio-btn cursor-pointer shrink-0"
            >
              {tr('Clear', 'مسح')}
            </button>
          )}
        </div>
        <input
          type="text"
          dir="rtl"
          data-testid="prefs-preview-sample-input"
          value={preview.defaultSampleText}
          onChange={(e) => onUpdate({ preview: { defaultSampleText: e.target.value } })}
          placeholder="بسم الله الرحمن الرحيم — أبجد هوز حطي كلمن"
          className="w-full h-9 px-3 bg-surface-well border border-line-default focus:border-accent-primary focus:outline-none text-sm text-ink-bright rounded-none"
        />
      </div>

      {/* Default Preview Font Size */}
      <div className="bg-surface-base border border-line-subtle p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink-bright">
              {tr('Default Preview Font Size', 'حجم خط المعاينة الافتراضي')}
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5">
              {tr(
                'Initial optical rendering size when opening Shaping & Preview.',
                'الحجم البصري الأولي لعرض النص عند فتح شاشة المعاينة.',
              )}
            </div>
          </div>
          <span dir="ltr" className="text-xs font-mono font-semibold text-accent-primary tabular-nums">
            {preview.defaultFontSize}px
          </span>
        </div>
        <input
          type="range"
          dir="ltr"
          min={36}
          max={160}
          step={4}
          data-testid="prefs-preview-font-size"
          value={preview.defaultFontSize}
          onChange={(e) =>
            onUpdate({ preview: { defaultFontSize: Number(e.target.value) } })
          }
          className="w-full studio-range"
        />
      </div>

      {/* Default OpenType Features */}
      <div className="bg-surface-base border border-line-subtle p-3.5 space-y-2.5">
        <div>
          <div className="text-xs font-semibold text-ink-bright">
            {tr('Default Active OpenType Features', 'ميزات OpenType المفعّلة افتراضياً في المعاينة')}
          </div>
          <div className="text-[11px] text-ink-muted mt-0.5">
            {tr(
              'Select which shaping features start enabled whenever you open the Preview workspace.',
              'اختر الميزات الطباعية التي تبدأ مفعّلة تلقائياً عند فتح شاشة المعاينة.',
            )}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {PREVIEW_DEFAULT_FEATURE_OPTIONS.map((tag) => {
            const active = preview.defaultOpenTypeFeatures.includes(tag);
            const meta = FEATURE_LABELS[tag];
            return (
              <label
                key={tag}
                className={`flex items-center justify-between gap-2 px-3 py-2 border cursor-pointer transition-colors ${
                  active
                    ? 'bg-surface-elevated border-accent-primary/45 text-ink-bright'
                    : 'bg-surface-well border-line-subtle text-ink-secondary hover:border-line-strong'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span dir="ltr" className="text-xs font-mono font-semibold text-accent-primary">
                    {tag}
                  </span>
                  <span className="text-xs truncate">
                    {locale === 'ar' ? meta.ar : meta.en}
                  </span>
                </div>
                <StudioCheckbox
                  data-testid={`prefs-preview-feature-${tag}`}
                  checked={active}
                  onChange={() => toggleDefaultFeature(tag)}
                />
              </label>
            );
          })}
        </div>
      </div>
    </div>
  );
}
