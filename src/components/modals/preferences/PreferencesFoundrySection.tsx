import { useState } from 'react';
import { Copy, Plus, Star, Trash } from '@phosphor-icons/react';
import { EMBEDDING_PERMISSION_OPTIONS, LICENSE_PRESETS } from '../../../domain/commercialMetadata';
import {
  createFoundryProfile,
  resolveLicensePresetDefaults,
  type FoundryLicensePreset,
  type FoundryProfile,
} from '../../../domain/foundryProfiles';
import type {
  StudioPreferences,
  StudioPreferencesPatch,
} from '../../../domain/studioPreferences';
import type { FontEmbeddingPermission, UnitsPerEm } from '../../../domain/types';
import { useUiLocale } from '../../../i18n/uiLocale';
import { StudioSegmentedControl } from '../../ui/StudioSegmentedControl';
import { StudioSelect } from '../../ui/StudioSelect';

interface PreferencesFoundrySectionProps {
  preferences: StudioPreferences;
  onUpdate: (patch: StudioPreferencesPatch) => void;
}

const INPUT_CLASS =
  'w-full h-8 px-2.5 bg-surface-well border border-line-default focus:border-accent-primary focus:outline-none text-xs text-ink-bright rounded-none';

export function PreferencesFoundrySection({
  preferences,
  onUpdate,
}: PreferencesFoundrySectionProps) {
  const { locale, tr } = useUiLocale();
  const { profiles, defaultProfileId } = preferences.foundry;
  const [selectedId, setSelectedId] = useState<string>(defaultProfileId);

  const activeProfile =
    profiles.find((p) => p.id === selectedId) ??
    profiles.find((p) => p.id === defaultProfileId) ??
    profiles[0];

  const updateProfiles = (nextProfiles: FoundryProfile[], nextDefaultId?: string) => {
    const resolvedDefault =
      nextDefaultId && nextProfiles.some((p) => p.id === nextDefaultId)
        ? nextDefaultId
        : nextProfiles.some((p) => p.id === defaultProfileId)
          ? defaultProfileId
          : nextProfiles[0]?.id ?? defaultProfileId;
    onUpdate({
      foundry: {
        profiles: nextProfiles,
        defaultProfileId: resolvedDefault,
      },
    });
  };

  const patchActiveProfile = (patch: Partial<FoundryProfile>) => {
    if (!activeProfile) return;
    const next = profiles.map((p) => (p.id === activeProfile.id ? { ...p, ...patch } : p));
    updateProfiles(next);
  };

  const handleAddProfile = () => {
    const created = createFoundryProfile({
      name: tr(`Foundry Profile ${profiles.length + 1}`, `بروفايل مسبك ${profiles.length + 1}`),
      designer: activeProfile?.designer ?? '',
      manufacturer: '',
      vendorId: 'MHRF',
      licensePreset: 'commercial',
      defaultUpm: activeProfile?.defaultUpm ?? 1000,
    });
    updateProfiles([...profiles, created]);
    setSelectedId(created.id);
  };

  const handleDuplicateProfile = () => {
    if (!activeProfile) return;
    const copy = createFoundryProfile({
      ...activeProfile,
      id: undefined,
      name: `${activeProfile.name} (${tr('Copy', 'نسخة')})`,
    });
    updateProfiles([...profiles, copy]);
    setSelectedId(copy.id);
  };

  const handleDeleteProfile = (id: string) => {
    if (profiles.length <= 1) return;
    const next = profiles.filter((p) => p.id !== id);
    const nextSelected = next[0]?.id ?? '';
    setSelectedId(nextSelected);
    updateProfiles(next, defaultProfileId === id ? nextSelected : defaultProfileId);
  };

  const handleSelectLicensePreset = (preset: FoundryLicensePreset) => {
    if (preset === 'custom') {
      patchActiveProfile({ licensePreset: 'custom' });
      return;
    }
    const defaults = resolveLicensePresetDefaults(preset);
    patchActiveProfile({
      licensePreset: preset,
      licenseDescription: defaults.licenseDescription,
      licenseUrl: defaults.licenseUrl,
      embeddingPermission: defaults.embeddingPermission,
    });
  };

  return (
    <div className="space-y-4">
      {/* Profile Selector & Toolbar */}
      <div className="bg-surface-base border border-line-subtle p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink-bright">
              {tr('Saved Foundry & Client Profiles', 'بروفايلات المسابك والعملاء المحفوظة')}
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5">
              {tr(
                'Pre-fills new projects automatically and can be switched right inside Export for multi-client releases.',
                'تُعبّئ بيانات المشاريع الجديدة تلقائياً ويمكنك التبديل بينها مباشرة داخل نافذة التصدير لإصدارات العملاء المختلفة.',
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="prefs-add-foundry-profile-btn"
              onClick={handleAddProfile}
              className="h-7 px-2.5 inline-flex items-center gap-1.5 text-[11px] studio-btn-primary cursor-pointer"
            >
              <Plus weight="bold" className="w-3.5 h-3.5" />
              <span>{tr('New Profile', 'بروفايل جديد')}</span>
            </button>
            <button
              type="button"
              data-testid="prefs-duplicate-foundry-profile-btn"
              onClick={handleDuplicateProfile}
              className="h-7 px-2 inline-flex items-center gap-1 text-[11px] studio-btn cursor-pointer"
              title={tr('Duplicate selected profile', 'تكرار البروفايل المحدد')}
            >
              <Copy weight="regular" className="w-3.5 h-3.5" />
              <span>{tr('Duplicate', 'تكرار')}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {profiles.map((profile) => {
            const isSelected = activeProfile?.id === profile.id;
            const isDefault = profile.id === defaultProfileId;
            return (
              <div
                key={profile.id}
                className={`border p-2.5 flex items-center justify-between gap-2 transition-colors ${
                  isSelected
                    ? 'bg-surface-elevated border-accent-primary/50'
                    : 'bg-surface-well border-line-subtle hover:border-line-strong'
                }`}
              >
                <button
                  type="button"
                  data-testid={`prefs-foundry-item-${profile.id}`}
                  onClick={() => setSelectedId(profile.id)}
                  className="min-w-0 flex-1 text-start cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-bright truncate">
                    <span className="truncate">{profile.name}</span>
                    {isDefault && (
                      <span className="text-[10px] font-medium text-accent-primary shrink-0">
                        · {tr('Default', 'افتراضي')}
                      </span>
                    )}
                  </div>
                  <div className="text-[10.5px] text-ink-muted truncate mt-0.5 tabular-nums">
                    <bdi dir="ltr" className="font-mono">
                      {profile.vendorId || 'MHRF'}
                    </bdi>{' '}
                    · <bdi dir="ltr">{profile.defaultUpm} UPM</bdi> ·{' '}
                    <span>{profile.manufacturer || profile.designer || '—'}</span>
                  </div>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  {!isDefault && (
                    <button
                      type="button"
                      data-testid={`prefs-foundry-set-default-${profile.id}`}
                      onClick={() => updateProfiles(profiles, profile.id)}
                      title={tr('Set as default profile', 'تعيين كبروفايل افتراضي')}
                      aria-label={tr('Set as default profile', 'تعيين كبروفايل افتراضي')}
                      className="w-7 h-7 flex items-center justify-center studio-btn cursor-pointer text-ink-muted hover:text-accent-primary"
                    >
                      <Star weight="regular" className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {profiles.length > 1 && (
                    <button
                      type="button"
                      data-testid={`prefs-foundry-delete-${profile.id}`}
                      onClick={() => handleDeleteProfile(profile.id)}
                      title={tr('Delete profile', 'حذف البروفايل')}
                      aria-label={tr('Delete profile', 'حذف البروفايل')}
                      className="w-7 h-7 flex items-center justify-center studio-btn cursor-pointer text-ink-muted hover:text-status-danger"
                    >
                      <Trash weight="regular" className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Active Profile Editor */}
      {activeProfile && (
        <div className="bg-surface-base border border-line-subtle p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-line-subtle/70">
            <div className="text-xs font-semibold text-ink-bright">
              {tr('Edit Profile Details', 'تعديل بيانات البروفايل')}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-ink-muted">
                {tr('Default UPM', 'وحدات UPM الافتراضية')}
              </span>
              <StudioSegmentedControl<string>
                ariaLabel={tr('Default UPM', 'وحدات UPM الافتراضية')}
                size="sm"
                dir="ltr"
                value={String(activeProfile.defaultUpm)}
                onChange={(v) =>
                  patchActiveProfile({ defaultUpm: Number(v) as UnitsPerEm })
                }
                options={[
                  { value: '1000', label: '1000' },
                  { value: '2048', label: '2048' },
                ]}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[11px] text-ink-secondary">
                {tr('Profile Label', 'اسم البروفايل')}
              </span>
              <input
                type="text"
                data-testid="prefs-foundry-name-input"
                value={activeProfile.name}
                onChange={(e) => patchActiveProfile({ name: e.target.value })}
                className={INPUT_CLASS}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-ink-secondary">
                {tr('Vendor ID (4 ASCII chars)', 'معرّف المسبك (4 أحرف ASCII)')}
              </span>
              <input
                type="text"
                dir="ltr"
                maxLength={4}
                data-testid="prefs-foundry-vendor-input"
                value={activeProfile.vendorId}
                onChange={(e) =>
                  patchActiveProfile({
                    vendorId: e.target.value.replace(/[^\x20-\x7E]/g, '').toUpperCase().slice(0, 4),
                  })
                }
                placeholder="MHRF"
                className={`${INPUT_CLASS} font-mono uppercase`}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] text-ink-secondary">
                {tr('Manufacturer / Foundry (NameID 8)', 'اسم المسبك / الجهة (NameID 8)')}
              </span>
              <input
                type="text"
                dir="auto"
                data-testid="prefs-foundry-manufacturer-input"
                value={activeProfile.manufacturer}
                onChange={(e) => patchActiveProfile({ manufacturer: e.target.value })}
                className={INPUT_CLASS}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-ink-secondary">
                {tr('Default Designer (NameID 9)', 'اسم المصمم الافتراضي (NameID 9)')}
              </span>
              <input
                type="text"
                dir="auto"
                data-testid="prefs-foundry-designer-input"
                value={activeProfile.designer}
                onChange={(e) => patchActiveProfile({ designer: e.target.value })}
                className={INPUT_CLASS}
              />
            </label>

            <label className="block space-y-1 sm:col-span-2">
              <span className="text-[11px] text-ink-secondary">
                {tr('Copyright Notice (NameID 0)', 'إشعار حقوق الملكية (NameID 0)')}
              </span>
              <input
                type="text"
                dir="auto"
                value={activeProfile.copyright}
                onChange={(e) => patchActiveProfile({ copyright: e.target.value })}
                placeholder={`Copyright © ${new Date().getFullYear()} Studio. All rights reserved.`}
                className={INPUT_CLASS}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] text-ink-secondary">
                {tr('License Template', 'قالب الترخيص')}
              </span>
              <StudioSelect
                value={activeProfile.licensePreset}
                onChange={(e) =>
                  handleSelectLicensePreset(e.target.value as FoundryLicensePreset)
                }
                className="w-full h-8 text-xs"
              >
                {LICENSE_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {locale === 'ar' ? preset.labelAr : preset.labelEn}
                  </option>
                ))}
                <option value="custom">{tr('Custom License', 'ترخيص مخصص')}</option>
              </StudioSelect>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] text-ink-secondary">
                {tr('Embedding Permission (OS/2 fsType)', 'صلاحية التضمين (OS/2 fsType)')}
              </span>
              <StudioSelect
                value={activeProfile.embeddingPermission}
                onChange={(e) =>
                  patchActiveProfile({
                    embeddingPermission: e.target.value as FontEmbeddingPermission,
                  })
                }
                className="w-full h-8 text-xs"
              >
                {EMBEDDING_PERMISSION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {locale === 'ar' ? `${opt.labelAr} (${opt.hex})` : `${opt.labelEn} (${opt.hex})`}
                  </option>
                ))}
              </StudioSelect>
            </label>

            <label className="block space-y-1 sm:col-span-2">
              <span className="text-[11px] text-ink-secondary">
                {tr('License Description (NameID 13)', 'نص الترخيص (NameID 13)')}
              </span>
              <input
                type="text"
                dir="auto"
                value={activeProfile.licenseDescription}
                onChange={(e) =>
                  patchActiveProfile({
                    licensePreset: 'custom',
                    licenseDescription: e.target.value,
                  })
                }
                className={INPUT_CLASS}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] text-ink-secondary">
                {tr('License URL (NameID 14)', 'رابط الترخيص (NameID 14)')}
              </span>
              <input
                type="url"
                dir="ltr"
                value={activeProfile.licenseUrl}
                onChange={(e) => patchActiveProfile({ licenseUrl: e.target.value })}
                placeholder="https://openfontlicense.org"
                className={`${INPUT_CLASS} font-mono`}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-ink-secondary">
                {tr('Trademark (NameID 7)', 'العلامة التجارية (NameID 7)')}
              </span>
              <input
                type="text"
                dir="auto"
                value={activeProfile.trademark}
                onChange={(e) => patchActiveProfile({ trademark: e.target.value })}
                className={INPUT_CLASS}
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
