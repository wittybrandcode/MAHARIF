import { SlidersHorizontal } from '@phosphor-icons/react';
import {
  EMBEDDING_PERMISSION_OPTIONS,
  WEIGHT_CLASS_OPTIONS,
  WIDTH_CLASS_OPTIONS,
} from '../../domain/commercialMetadata';
import type {
  FontEmbeddingPermission,
  FontMetadata,
  FontWidthClass,
} from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { STUDIO_TEXT_INPUT_CLASS } from '../ui/studioFieldClasses';

interface ProjectOpenTypeClassCardProps {
  metadata: FontMetadata;
  onChange: (next: FontMetadata) => void;
  errors: Record<string, string>;
}

export function ProjectOpenTypeClassCard({
  metadata,
  onChange,
  errors,
}: ProjectOpenTypeClassCardProps) {
  const { locale, tr } = useUiLocale();

  const currentEmbedding: FontEmbeddingPermission = metadata.embeddingPermission ?? 'installable';
  const activeEmbeddingOption =
    EMBEDDING_PERMISSION_OPTIONS.find((opt) => opt.value === currentEmbedding) ??
    EMBEDDING_PERMISSION_OPTIONS[0];

  const handleNumberField = (
    field: 'italicAngle' | 'underlinePosition' | 'underlineThickness',
    raw: string,
    isInteger: boolean,
  ) => {
    const trimmed = raw.trim();
    if (trimmed === '') {
      onChange({ ...metadata, [field]: undefined });
      return;
    }
    const parsed = isInteger ? Number.parseInt(trimmed, 10) : Number.parseFloat(trimmed);
    if (!Number.isFinite(parsed)) return;
    onChange({ ...metadata, [field]: parsed });
  };

  return (
    <section
      data-testid="settings-opentype-class-card"
      className="bg-surface-raised border border-line-default rounded-none overflow-hidden"
    >
      <div className="px-3.5 py-2 border-b border-line-default bg-surface-hover flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <SlidersHorizontal weight="fill" className="w-3.5 h-3.5 text-accent-primary shrink-0" />
          <h2 className="text-xs font-semibold text-ink-primary truncate">
            {tr('OpenType Classification', 'تصنيف OpenType التقني')}
          </h2>
        </div>
        <span dir="ltr" className="text-[10px] font-mono text-ink-muted shrink-0">
          OS/2 &amp; post
        </span>
      </div>

      <div className="p-3.5 space-y-3">
        {/* OS/2 Weight Class & Width Class */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="settings-weight-class" className="block text-[11px] text-ink-secondary mb-1">
              {tr('Weight Class (OS/2.usWeightClass)', 'فئة الوزن (OS/2.usWeightClass)')}
            </label>
            <select
              id="settings-weight-class"
              data-testid="settings-weight-class"
              value={metadata.weightClassOverride ?? ''}
              onChange={(e) => {
                const raw = e.target.value;
                onChange({
                  ...metadata,
                  weightClassOverride: raw === '' ? null : Number(raw),
                });
              }}
              className={STUDIO_TEXT_INPUT_CLASS}
            >
              <option value="">
                {tr('Auto (infer from Style Name)', 'تلقائي (استنتاج من اسم النمط)')}
              </option>
              {WEIGHT_CLASS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {locale === 'ar' ? opt.labelAr : opt.labelEn}
                </option>
              ))}
            </select>
            {errors.weightClassOverride && (
              <p className="text-[11px] text-status-danger mt-1">{errors.weightClassOverride}</p>
            )}
          </div>

          <div>
            <label htmlFor="settings-width-class" className="block text-[11px] text-ink-secondary mb-1">
              {tr('Width Class (OS/2.usWidthClass)', 'فئة العرض (OS/2.usWidthClass)')}
            </label>
            <select
              id="settings-width-class"
              data-testid="settings-width-class"
              value={metadata.widthClass ?? 5}
              onChange={(e) =>
                onChange({
                  ...metadata,
                  widthClass: Number(e.target.value) as FontWidthClass,
                })
              }
              className={STUDIO_TEXT_INPUT_CLASS}
            >
              {WIDTH_CLASS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {locale === 'ar' ? opt.labelAr : opt.labelEn}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* OS/2 fsType Embedding Permissions */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="settings-embedding-perm" className="text-[11px] text-ink-secondary">
              {tr('Embedding Permissions (OS/2.fsType)', 'صلاحيات التضمين (OS/2.fsType)')}
            </label>
            <span
              dir="ltr"
              data-testid="settings-fstype-hex"
              className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 bg-surface-panel border border-line-default text-accent-primary"
            >
              fsType = {activeEmbeddingOption.hex}
            </span>
          </div>
          <select
            id="settings-embedding-perm"
            data-testid="settings-embedding-perm"
            value={currentEmbedding}
            onChange={(e) =>
              onChange({
                ...metadata,
                embeddingPermission: e.target.value as FontEmbeddingPermission,
              })
            }
            className={STUDIO_TEXT_INPUT_CLASS}
          >
            {EMBEDDING_PERMISSION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {locale === 'ar' ? `${opt.labelAr} (${opt.hex})` : `${opt.labelEn} (${opt.hex})`}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-ink-muted leading-relaxed">
            {locale === 'ar' ? activeEmbeddingOption.descAr : activeEmbeddingOption.descEn}
          </p>
        </div>

        {/* post Table Metrics */}
        <div className="pt-2.5 border-t border-line-default grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label htmlFor="settings-italic-angle" className="block text-[11px] text-ink-secondary mb-1">
              {tr('Italic Angle (°)', 'زاوية الميل (°)')}
            </label>
            <input
              id="settings-italic-angle"
              data-testid="settings-italic-angle"
              type="number"
              dir="ltr"
              step={0.5}
              min={-45}
              max={45}
              placeholder="0"
              value={metadata.italicAngle ?? ''}
              onChange={(e) => handleNumberField('italicAngle', e.target.value, false)}
              className={`${STUDIO_TEXT_INPUT_CLASS} font-mono tabular-nums`}
            />
            {errors.italicAngle && (
              <p className="text-[11px] text-status-danger mt-1">{errors.italicAngle}</p>
            )}
          </div>

          <div>
            <label htmlFor="settings-underline-pos" className="block text-[11px] text-ink-secondary mb-1">
              {tr('Underline Pos', 'موضع التسطير')}
            </label>
            <input
              id="settings-underline-pos"
              data-testid="settings-underline-pos"
              type="number"
              dir="ltr"
              step={5}
              min={-1000}
              max={1000}
              placeholder="-100"
              value={metadata.underlinePosition ?? ''}
              onChange={(e) => handleNumberField('underlinePosition', e.target.value, true)}
              className={`${STUDIO_TEXT_INPUT_CLASS} font-mono tabular-nums`}
            />
            {errors.underlinePosition && (
              <p className="text-[11px] text-status-danger mt-1">{errors.underlinePosition}</p>
            )}
          </div>

          <div>
            <label htmlFor="settings-underline-thick" className="block text-[11px] text-ink-secondary mb-1">
              {tr('Underline Thick', 'سماكة التسطير')}
            </label>
            <input
              id="settings-underline-thick"
              data-testid="settings-underline-thick"
              type="number"
              dir="ltr"
              step={5}
              min={0}
              max={500}
              placeholder="50"
              value={metadata.underlineThickness ?? ''}
              onChange={(e) => handleNumberField('underlineThickness', e.target.value, true)}
              className={`${STUDIO_TEXT_INPUT_CLASS} font-mono tabular-nums`}
            />
            {errors.underlineThickness && (
              <p className="text-[11px] text-status-danger mt-1">{errors.underlineThickness}</p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
