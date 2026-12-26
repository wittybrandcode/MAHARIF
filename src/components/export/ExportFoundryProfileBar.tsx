import { Buildings } from '@phosphor-icons/react';
import type { FoundryProfile } from '../../domain/foundryProfiles';
import type { FontProject } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { useStudioPreferences } from '../../state/StudioPreferencesContext';

interface ExportFoundryProfileBarProps {
  project: FontProject;
  selectedProfileId: string;
  onSelectProfileId: (profileId: string) => void;
  testId?: string;
}

export function ExportFoundryProfileBar({
  project,
  selectedProfileId,
  onSelectProfileId,
  testId = 'export-foundry-profile-select',
}: ExportFoundryProfileBarProps) {
  const { tr } = useUiLocale();
  const { preferences } = useStudioPreferences();
  const { profiles, defaultProfileId } = preferences.foundry;

  const activeProfile: FoundryProfile | null = selectedProfileId
    ? profiles.find((p) => p.id === selectedProfileId) ?? null
    : null;

  const activeManufacturer = activeProfile
    ? activeProfile.manufacturer || activeProfile.name
    : project.metadata.foundry || 'MAHARIF';
  const activeVendorId = activeProfile
    ? activeProfile.vendorId || 'MHRF'
    : project.metadata.vendorId || 'MHRF';
  const activeLicense = activeProfile
    ? activeProfile.licenseDescription || activeProfile.licensePreset.toUpperCase()
    : project.metadata.license || tr('Unset', 'غير محدد');

  return (
    <div className="bg-surface-panel border border-white/[0.08] rounded-none px-4 py-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Buildings weight="regular" className="w-3.5 h-3.5 text-accent-soft shrink-0" />
          <label
            htmlFor={testId}
            className="text-xs font-semibold text-ink-primary whitespace-nowrap"
          >
            {tr('Export Foundry Profile', 'بروفايل المسبك للتصدير')}
          </label>
        </div>

        <select
          id={testId}
          data-testid={testId}
          value={selectedProfileId}
          onChange={(e) => onSelectProfileId(e.target.value)}
          className="h-8 min-w-[210px] max-w-[300px] px-2.5 rounded-none bg-surface-input border border-white/[0.11] text-xs text-ink-bright focus:outline-none focus:border-accent-primary/60 cursor-pointer"
        >
          <option value="">
            {tr('Project Metadata (Current)', 'بيانات المشروع الحالية')}
          </option>
          {profiles.map((profile) => {
            const isDef = profile.id === defaultProfileId;
            return (
              <option key={profile.id} value={profile.id}>
                {profile.name}
                {profile.vendorId ? ` (${profile.vendorId})` : ''}
                {isDef ? tr(' · Default', ' · افتراضي') : ''}
              </option>
            );
          })}
        </select>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-subtle pt-1 border-t border-white/[0.05]">
        <span className="truncate">
          <span className="text-ink-secondary">{activeManufacturer}</span>
          {' · '}
          <bdi dir="ltr" className="font-mono text-ink-primary">
            {activeVendorId}
          </bdi>
          {' · '}
          <span className="truncate">{activeLicense}</span>
        </span>
        <span className="text-[10.5px] text-ink-muted">
          {activeProfile
            ? tr(
                'Stamped on export only — project unchanged',
                'يُدمج في ملف التصدير فقط دون تعديل المشروع',
              )
            : tr('Using project Font Info', 'تُستخدم بيانات المشروع الأصلية')}
        </span>
      </div>
    </div>
  );
}
