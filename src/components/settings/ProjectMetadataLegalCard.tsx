import { Certificate, Sparkle } from '@phosphor-icons/react';
import {
  LICENSE_PRESETS,
  generateCopyrightNotice,
  type LicensePreset,
} from '../../domain/commercialMetadata';
import type { FontMetadata } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { STUDIO_TEXT_INPUT_CLASS, STUDIO_TEXTAREA_CLASS } from '../ui/studioFieldClasses';

interface ProjectMetadataLegalCardProps {
  metadata: FontMetadata;
  onChange: (next: FontMetadata) => void;
  errors: Record<string, string>;
}

export function ProjectMetadataLegalCard({
  metadata,
  onChange,
  errors,
}: ProjectMetadataLegalCardProps) {
  const { locale, tr } = useUiLocale();

  const applyLicensePreset = (preset: LicensePreset) => {
    onChange({
      ...metadata,
      license: preset.licenseText,
      licenseUrl: preset.licenseUrl || (metadata.licenseUrl ?? ''),
      embeddingPermission: preset.recommendedEmbedding,
    });
  };

  const handleGenerateCopyright = () => {
    onChange({
      ...metadata,
      copyright: generateCopyrightNotice(metadata.foundry, metadata.designer),
    });
  };

  return (
    <section
      data-testid="settings-legal-card"
      className="bg-surface-raised border border-line-default rounded-none overflow-hidden"
    >
      <div className="px-3.5 py-2 border-b border-line-default bg-surface-hover flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Certificate weight="fill" className="w-3.5 h-3.5 text-accent-primary shrink-0" />
          <h2 className="text-xs font-semibold text-ink-primary truncate">
            {tr('Legal & Commercial Licensing', 'الحقوق والترخيص التجاري')}
          </h2>
        </div>
        <span dir="ltr" className="text-[10px] font-mono text-ink-muted shrink-0">
          name IDs 0, 7, 11–14
        </span>
      </div>

      <div className="p-3.5 space-y-3">
        {/* Copyright (NameID 0) */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <label htmlFor="settings-copyright" className="text-[11px] text-ink-secondary">
              {tr('Copyright Notice (NameID 0)', 'إشعار حقوق الملكية (NameID 0)')}
            </label>
            <button
              type="button"
              data-testid="settings-generate-copyright-btn"
              onClick={handleGenerateCopyright}
              className="studio-btn h-[22px] inline-flex items-center gap-1 px-2 text-[10px] font-medium rounded-none transition-colors cursor-pointer whitespace-nowrap"
            >
              <Sparkle weight="fill" className="w-3 h-3 text-accent-primary" />
              <span>{tr('Auto-generate ©', 'توليد تلقائي ©')}</span>
            </button>
          </div>
          <input
            id="settings-copyright"
            data-testid="settings-copyright"
            type="text"
            dir="auto"
            placeholder={tr(
              'Copyright © 2026 Your Foundry. All rights reserved.',
              'Copyright © 2026 اسم المسبك. جميع الحقوق محفوظة.',
            )}
            value={metadata.copyright}
            onChange={(e) => onChange({ ...metadata, copyright: e.target.value })}
            className={STUDIO_TEXT_INPUT_CLASS}
          />
          {errors.copyright && (
            <p className="text-[11px] text-status-danger mt-1">{errors.copyright}</p>
          )}
        </div>

        {/* License Presets + License Text (NameID 13) */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <label htmlFor="settings-license" className="text-[11px] text-ink-secondary">
              {tr('License Description (NameID 13)', 'نص الترخيص (NameID 13)')}
            </label>
            <div className="flex flex-wrap items-center gap-1">
              {LICENSE_PRESETS.map((preset) => {
                const isActive = metadata.license.trim() === preset.licenseText;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`settings-license-preset-${preset.id}`}
                    onClick={() => applyLicensePreset(preset)}
                    className={`h-[22px] px-2 text-[10px] font-medium rounded-none transition-colors cursor-pointer whitespace-nowrap ${
                      isActive ? 'studio-btn-active' : 'studio-btn text-ink-secondary'
                    }`}
                  >
                    {locale === 'ar' ? preset.labelAr : preset.labelEn}
                  </button>
                );
              })}
            </div>
          </div>
          <textarea
            id="settings-license"
            data-testid="settings-license"
            rows={2}
            dir="auto"
            placeholder={tr(
              'SIL Open Font License, Version 1.1 or Commercial EULA terms...',
              'رخصة SIL Open Font 1.1 أو شروط الترخيص التجاري...',
            )}
            value={metadata.license}
            onChange={(e) => onChange({ ...metadata, license: e.target.value })}
            className={STUDIO_TEXTAREA_CLASS}
          />
          {errors.license && (
            <p className="text-[11px] text-status-danger mt-1">{errors.license}</p>
          )}
        </div>

        {/* URLs (NameIDs 14, 11, 12) + Trademark (NameID 7) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="settings-license-url" className="block text-[11px] text-ink-secondary mb-1">
              {tr('License URL (NameID 14)', 'رابط الترخيص (NameID 14)')}
            </label>
            <input
              id="settings-license-url"
              data-testid="settings-license-url"
              type="text"
              dir="ltr"
              placeholder="https://openfontlicense.org"
              value={metadata.licenseUrl ?? ''}
              onChange={(e) => onChange({ ...metadata, licenseUrl: e.target.value })}
              className={`${STUDIO_TEXT_INPUT_CLASS} font-mono`}
            />
            {errors.licenseUrl && (
              <p data-testid="settings-error-licenseUrl" className="text-[11px] text-status-danger mt-1">
                {errors.licenseUrl}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="settings-trademark" className="block text-[11px] text-ink-secondary mb-1">
              {tr('Trademark (NameID 7)', 'العلامة التجارية (NameID 7)')}
            </label>
            <input
              id="settings-trademark"
              data-testid="settings-trademark"
              type="text"
              dir="auto"
              placeholder={tr('Optional registered mark', 'علامة تجارية مسجلة (اختياري)')}
              value={metadata.trademark ?? ''}
              onChange={(e) => onChange({ ...metadata, trademark: e.target.value })}
              className={STUDIO_TEXT_INPUT_CLASS}
            />
            {errors.trademark && (
              <p className="text-[11px] text-status-danger mt-1">{errors.trademark}</p>
            )}
          </div>

          <div>
            <label htmlFor="settings-manufacturer-url" className="block text-[11px] text-ink-secondary mb-1">
              {tr('Foundry URL (NameID 11)', 'موقع المسبك (NameID 11)')}
            </label>
            <input
              id="settings-manufacturer-url"
              data-testid="settings-manufacturer-url"
              type="text"
              dir="ltr"
              placeholder="https://foundry.example"
              value={metadata.manufacturerUrl ?? ''}
              onChange={(e) => onChange({ ...metadata, manufacturerUrl: e.target.value })}
              className={`${STUDIO_TEXT_INPUT_CLASS} font-mono`}
            />
            {errors.manufacturerUrl && (
              <p className="text-[11px] text-status-danger mt-1">{errors.manufacturerUrl}</p>
            )}
          </div>

          <div>
            <label htmlFor="settings-designer-url" className="block text-[11px] text-ink-secondary mb-1">
              {tr('Designer URL (NameID 12)', 'موقع المصمم (NameID 12)')}
            </label>
            <input
              id="settings-designer-url"
              data-testid="settings-designer-url"
              type="text"
              dir="ltr"
              placeholder="https://designer.example"
              value={metadata.designerUrl ?? ''}
              onChange={(e) => onChange({ ...metadata, designerUrl: e.target.value })}
              className={`${STUDIO_TEXT_INPUT_CLASS} font-mono`}
            />
            {errors.designerUrl && (
              <p className="text-[11px] text-status-danger mt-1">{errors.designerUrl}</p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
