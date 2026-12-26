import { useEffect, useRef, useState } from 'react';
import {
  ArrowCounterClockwise,
  BuildingOffice,
  DownloadSimple,
  FloppyDiskBack,
  HardDrives,
  Keyboard,
  PenNib,
  SlidersHorizontal,
  Translate,
  X,
} from '@phosphor-icons/react';
import {
  AUTOSAVE_DEBOUNCE_OPTIONS,
  AUTO_SNAPSHOT_INTERVAL_OPTIONS,
  MAX_SNAPSHOTS_OPTIONS,
  UI_DENSITY_OPTIONS,
  type AutosaveDebounceOption,
  type AutoSnapshotIntervalOption,
  type MaxSnapshotsOption,
  type PreferencesSectionId,
  type UiDensityMode,
} from '../../domain/studioPreferences';
import { useUiLocale } from '../../i18n/uiLocale';
import { useStudioPreferences } from '../../state/StudioPreferencesContext';
import type { WorkspaceStorageActions } from '../../state/useWorkspaceStorageActions';
import { StudioCheckbox } from '../ui/StudioCheckbox';
import { StudioModal } from '../ui/StudioModal';
import { StudioSegmentedControl } from '../ui/StudioSegmentedControl';
import { PreferencesAdvancedSection } from './preferences/PreferencesAdvancedSection';
import { PreferencesCanvasSection } from './preferences/PreferencesCanvasSection';
import {
  PreferencesExportSection,
  PreferencesPreviewSection,
} from './preferences/PreferencesExportPreviewSection';
import { PreferencesFoundrySection } from './preferences/PreferencesFoundrySection';
import { PreferencesStorageSection } from './preferences/PreferencesStorageSection';

export type PreferencesModalTabId = PreferencesSectionId | 'storage';

interface StudioPreferencesModalProps {
  open: boolean;
  onClose: () => void;
  initialSection?: PreferencesModalTabId;
  storageActions?: WorkspaceStorageActions;
}

interface SidebarSectionMeta {
  id: PreferencesModalTabId;
  labelEn: string;
  labelAr: string;
  descEn: string;
  descAr: string;
  icon: typeof SlidersHorizontal;
}

const PREF_SECTIONS: readonly SidebarSectionMeta[] = [
  {
    id: 'general',
    labelEn: 'General & Access',
    labelAr: 'عام وسهولة الوصول',
    descEn: 'Interface language, density, motion preferences, and top-bar shortcuts.',
    descAr: 'لغة الواجهة، الكثافة، تقليل الحركة، وإظهار الوصول السريع في الشريط العلوي.',
    icon: SlidersHorizontal,
  },
  {
    id: 'foundry',
    labelEn: 'Foundry Profiles',
    labelAr: 'بروفايلات المسبك',
    descEn: 'Save multiple designer, foundry, Vendor ID, and license profiles for New Projects & Export.',
    descAr: 'احفظ عدة بروفايلات للمصمم والمسبك ومعرّف المسبك والترخيص للاختيار بينها عند الإنشاء أو التصدير.',
    icon: BuildingOffice,
  },
  {
    id: 'canvas',
    labelEn: 'Canvas & Geometry',
    labelAr: 'مساحة الرسم والهندسة',
    descEn: 'Nudge steps, integer rounding, snap tolerance, path direction warnings, and Arabic neighbors.',
    descAr: 'التحريك بالأسهم، تقريب الإحداثيات، حساسية الالتقاط، أسهم اتجاه المسار، والحروف المجاورة.',
    icon: PenNib,
  },
  {
    id: 'export',
    labelEn: 'Export & Quality',
    labelAr: 'التصدير والجودة',
    descEn: 'Preferred delivery formats, default overlap removal, and commercial quality-audit rules.',
    descAr: 'صيغ التصدير المفضلة، دمج التداخلات الافتراضي، وقواعد مدقق الجودة التجارية قبل التصدير.',
    icon: DownloadSimple,
  },
  {
    id: 'preview',
    labelEn: 'Arabic Preview',
    labelAr: 'المعاينة العربية',
    descEn: 'Custom Arabic proof sentence, default optical size, and initial OpenType shaping features.',
    descAr: 'جملة المعاينة العربية المخصصة، الحجم الافتراضي للعرض، وميزات OpenType المفعّلة تلقائياً.',
    icon: Translate,
  },
  {
    id: 'persistence',
    labelEn: 'Autosave & Recovery',
    labelAr: 'الحفظ واللقطات',
    descEn: 'IndexedDB save debounce, automatic checkpoints, and snapshot retention limits.',
    descAr: 'توقيت الحفظ التلقائي، اللقطات الاحتياطية الدورية، والحد الأقصى للقطات.',
    icon: FloppyDiskBack,
  },
  {
    id: 'storage',
    labelEn: 'Storage & Backup',
    labelAr: 'التخزين والنسخ الاحتياطي',
    descEn: 'Monitor local quota, request persistent storage, prune snapshots, and export/restore full backups.',
    descAr: 'مراقبة المساحة المحلية، تفعيل التخزين الدائم، تنظيف اللقطات، وتصدير/استعادة نسخة احتياطية شاملة.',
    icon: HardDrives,
  },
  {
    id: 'advanced',
    labelEn: 'Shortcuts & Engine',
    labelAr: 'الاختصارات والمحرك',
    descEn: 'Custom keybindings with conflict checks, external engine URL, and JSON transfer.',
    descAr: 'تخصيص الاختصارات مع فحص التعارض، رابط المحرك الخارجي، وتصدير الإعدادات.',
    icon: Keyboard,
  },
] as const;

export function StudioPreferencesModal({
  open,
  onClose,
  initialSection = 'general',
  storageActions,
}: StudioPreferencesModalProps) {
  const { locale, setLocale, tr, t } = useUiLocale();
  const isRtl = locale === 'ar';
  const {
    preferences,
    updatePreferences,
    resetSection,
    resetAll,
    importPreferencesJson,
  } = useStudioPreferences();

  const [activeSection, setActiveSection] = useState<PreferencesModalTabId>(initialSection);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const firstTabRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setActiveSection(initialSection);
    setConfirmResetAll(false);
  }, [open, initialSection]);

  const activeMeta =
    PREF_SECTIONS.find((section) => section.id === activeSection) ?? PREF_SECTIONS[0];

  return (
    <StudioModal
      open={open}
      onClose={onClose}
      initialFocusRef={firstTabRef}
      dir={isRtl ? 'rtl' : 'ltr'}
      ariaLabelledBy="studio-preferences-title"
      testId="studio-preferences-modal"
      overlayClassName="bg-black/75"
      panelClassName="max-w-[900px] h-[min(680px,88vh)] bg-surface-panel border-line-strong rounded-none shadow-2xl text-ink-primary"
      header={
        <div className="px-5 py-3 bg-surface-raised border-b border-line-default flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <SlidersHorizontal weight="duotone" className="w-4 h-4 text-accent-primary shrink-0" />
            <h2
              id="studio-preferences-title"
              className="text-sm font-bold text-ink-bright truncate"
            >
              {tr('Studio Preferences', 'تفضيلات التطبيق العامة')}
            </h2>
            <span
              dir="ltr"
              className="px-1.5 py-0.5 text-[10px] font-mono bg-surface-base border border-line-default text-accent-primary shrink-0"
            >
              Ctrl+,
            </span>
          </div>

          <button
            type="button"
            data-testid="preferences-modal-close-btn"
            onClick={onClose}
            aria-label={tr('Close studio preferences', 'إغلاق تفضيلات التطبيق')}
            className="w-7 h-7 flex items-center justify-center studio-btn cursor-pointer shrink-0"
          >
            <X weight="bold" className="w-3.5 h-3.5" />
          </button>
        </div>
      }
      footerClassName="bg-surface-base border-t border-line-default py-2.5"
      footer={
        <>
          <div className="flex items-center gap-2">
            {confirmResetAll ? (
              <>
                <span className="text-[11px] text-status-warn-soft font-medium">
                  {tr('Reset all preferences to factory defaults?', 'استعادة جميع التفضيلات للوضع الافتراضي؟')}
                </span>
                <button
                  type="button"
                  data-testid="prefs-confirm-reset-all-btn"
                  onClick={() => {
                    resetAll();
                    setConfirmResetAll(false);
                  }}
                  className="h-7 px-2.5 text-[11px] bg-status-danger-surface border border-status-danger-border text-status-danger-soft font-semibold cursor-pointer rounded-none"
                >
                  {tr('Confirm Reset', 'تأكيد الاستعادة')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetAll(false)}
                  className="h-7 px-2.5 text-[11px] studio-btn cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
              </>
            ) : (
              <button
                type="button"
                data-testid="prefs-reset-all-btn"
                onClick={() => setConfirmResetAll(true)}
                className="h-7 px-2.5 inline-flex items-center gap-1.5 text-[11px] studio-btn text-ink-secondary hover:text-ink-bright cursor-pointer"
              >
                <ArrowCounterClockwise weight="bold" className="w-3.5 h-3.5" />
                <span>{tr('Reset All Defaults', 'استعادة الافتراضي الكامل')}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden sm:inline text-[11px] text-ink-muted">
              {tr('Changes apply immediately and persist locally.', 'تُطبّق التغييرات فوراً وتُحفظ محلياً.')}
            </span>
            <button
              type="button"
              data-testid="prefs-done-btn"
              onClick={onClose}
              className="h-7 px-3.5 text-xs studio-btn-primary cursor-pointer"
            >
              {tr('Done', 'تم')}
            </button>
          </div>
        </>
      }
    >
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Start Navigation Rail */}
        <aside
          aria-label={tr('Preference sections', 'أقسام التفضيلات')}
          className="w-[224px] shrink-0 bg-surface-well border-e border-line-default p-2 flex flex-col gap-1 overflow-y-auto"
        >
          {PREF_SECTIONS.map((section, idx) => {
            const Icon = section.icon;
            const active = activeSection === section.id;
            return (
              <button
                key={section.id}
                ref={idx === 0 ? firstTabRef : undefined}
                type="button"
                data-testid={`prefs-tab-${section.id}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveSection(section.id)}
                className={`flex items-center gap-2.5 px-3 py-2 text-start text-xs font-medium rounded-none border transition-colors shrink-0 cursor-pointer ${
                  active
                    ? `bg-surface-elevated border-line-strong text-ink-bright font-semibold ${
                        isRtl
                          ? 'shadow-[inset_-2px_0_0_var(--color-accent-primary)]'
                          : 'shadow-[inset_2px_0_0_var(--color-accent-primary)]'
                      }`
                    : 'bg-transparent border-transparent text-ink-secondary hover:bg-surface-hover hover:text-ink-bright'
                }`}
              >
                <Icon
                  weight={active ? 'duotone' : 'regular'}
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-accent-primary' : 'text-ink-muted'
                  }`}
                />
                <span className="truncate">{tr(section.labelEn, section.labelAr)}</span>
              </button>
            );
          })}
        </aside>

        {/* End Scrollable Settings Pane */}
        <div className="flex-1 min-w-0 overflow-y-auto p-5 space-y-5">
          <div className="pb-3 border-b border-line-subtle flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-ink-bright">
                {tr(activeMeta.labelEn, activeMeta.labelAr)}
              </h3>
              <p className="text-[11.5px] text-ink-muted mt-0.5 leading-relaxed">
                {tr(activeMeta.descEn, activeMeta.descAr)}
              </p>
            </div>
            {activeSection !== 'storage' && (
              <button
                type="button"
                data-testid="prefs-reset-section-btn"
                onClick={() => resetSection(activeSection)}
                className="h-7 px-2.5 inline-flex items-center gap-1.5 text-[11px] studio-btn shrink-0 cursor-pointer"
              >
                <ArrowCounterClockwise weight="bold" className="w-3 h-3" />
                <span>{tr('Reset Section', 'إعادة ضبط القسم')}</span>
              </button>
            )}
          </div>

          {activeSection === 'general' && (
            <div className="space-y-4">
              {/* Interface Language */}
              <div className="bg-surface-base border border-line-subtle p-3.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-ink-bright">
                    {tr('Interface Language', 'لغة الواجهة')}
                  </div>
                  <div className="text-[11px] text-ink-muted mt-0.5">
                    {tr(
                      'Switch studio chrome between English (LTR) and Arabic (RTL).',
                      'تبديل واجهة الاستوديو بين العربية (RTL) والإنجليزية (LTR).',
                    )}
                  </div>
                </div>
                <StudioSegmentedControl<'en' | 'ar'>
                  ariaLabel={tr('Interface Language', 'لغة الواجهة')}
                  size="sm"
                  dir="ltr"
                  value={locale}
                  onChange={setLocale}
                  options={[
                    { value: 'en', label: 'English', testId: 'prefs-locale-en' },
                    { value: 'ar', label: 'العربية', testId: 'prefs-locale-ar' },
                  ]}
                />
              </div>

              {/* UI Density */}
              <div className="bg-surface-base border border-line-subtle p-3.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-ink-bright">
                    {tr('Workspace Density', 'كثافة الواجهة')}
                  </div>
                  <div className="text-[11px] text-ink-muted mt-0.5">
                    {tr(
                      'Choose comfortable spacing or compact high-density panels.',
                      'اختر التباعد المريح أو الكثافة المدمجة لألواح العمل.',
                    )}
                  </div>
                </div>
                <StudioSegmentedControl<UiDensityMode>
                  ariaLabel={tr('Workspace Density', 'كثافة الواجهة')}
                  size="sm"
                  value={preferences.general.uiDensity}
                  onChange={(uiDensity) => updatePreferences({ general: { uiDensity } })}
                  options={UI_DENSITY_OPTIONS.map((mode) => ({
                    value: mode,
                    label:
                      mode === 'compact'
                        ? tr('Compact', 'مدمج')
                        : tr('Comfortable', 'مريح'),
                    testId: `prefs-density-${mode}`,
                  }))}
                />
              </div>

              {/* Toggles */}
              <div className="bg-surface-base border border-line-subtle divide-y divide-line-subtle/60">
                <label className="p-3.5 flex items-start justify-between gap-4 cursor-pointer">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-ink-bright">
                      {tr('Show App Preferences Button in Top Bar', 'إظهار زر تفضيلات التطبيق في الشريط العلوي')}
                    </div>
                    <div className="text-[11px] text-ink-muted mt-0.5">
                      {tr(
                        'Keeps quick 1-click access to Studio Preferences next to Project Settings in the desktop header.',
                        'يوفر وصولاً سريعاً بضغطة واحدة لتفضيلات التطبيق بجانب إعدادات المشروع في الشريط العلوي.',
                      )}
                    </div>
                  </div>
                  <StudioCheckbox
                    data-testid="prefs-toggle-topbar-prefs"
                    checked={preferences.general.showPreferencesInTopBar}
                    onChange={(e) =>
                      updatePreferences({
                        general: { showPreferencesInTopBar: e.target.checked },
                      })
                    }
                  />
                </label>

                <label className="p-3.5 flex items-start justify-between gap-4 cursor-pointer">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-ink-bright">
                      {tr('Reduce Motion & Skip Boot Animation', 'تقليل الحركة وتجاوز حركة شاشة البداية')}
                    </div>
                    <div className="text-[11px] text-ink-muted mt-0.5">
                      {tr(
                        'Disables UI transitions and opens MAHARIF immediately for maximum responsiveness on desktop & Tauri.',
                        'يعطّل التحريكات والانتقالات ويفتح الاستوديو مباشرة لأعلى استجابة على أجهزة سطح المكتب وبيئة Tauri.',
                      )}
                    </div>
                  </div>
                  <StudioCheckbox
                    data-testid="prefs-toggle-reduce-motion"
                    checked={preferences.general.reduceMotion}
                    onChange={(e) =>
                      updatePreferences({
                        general: { reduceMotion: e.target.checked },
                      })
                    }
                  />
                </label>

                <label className="p-3.5 flex items-start justify-between gap-4 cursor-pointer">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-ink-bright">
                      {tr('Show Welcome Screen on Startup', 'عرض الشاشة الترحيبية عند بدء التشغيل')}
                    </div>
                    <div className="text-[11px] text-ink-muted mt-0.5">
                      {tr(
                        'Open the quick-launch studio hub whenever MAHARIF starts.',
                        'فتح لوحة الإطلاق السريع تلقائياً عند تشغيل محارف.',
                      )}
                    </div>
                  </div>
                  <StudioCheckbox
                    data-testid="prefs-toggle-welcome"
                    checked={preferences.general.showWelcomeOnStartup}
                    onChange={(e) =>
                      updatePreferences({
                        general: { showWelcomeOnStartup: e.target.checked },
                      })
                    }
                  />
                </label>

                <label className="p-3.5 flex items-start justify-between gap-4 cursor-pointer">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-ink-bright">
                      {tr('Show Interactive Tooltips', 'عرض تلميحات الأدوات التفاعلية')}
                    </div>
                    <div className="text-[11px] text-ink-muted mt-0.5">
                      {tr(
                        'Display shortcut hints and command descriptions when hovering buttons.',
                        'إظهار تلميحات الاختصارات وأوصاف الأدوات عند تمرير المؤشر.',
                      )}
                    </div>
                  </div>
                  <StudioCheckbox
                    data-testid="prefs-toggle-tooltips"
                    checked={preferences.general.showTooltips}
                    onChange={(e) =>
                      updatePreferences({
                        general: { showTooltips: e.target.checked },
                      })
                    }
                  />
                </label>

                <label className="p-3.5 flex items-start justify-between gap-4 cursor-pointer">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-ink-bright">
                      {tr('Confirm Before Destructive Actions', 'طلب تأكيد قبل الإجراءات الحساسة')}
                    </div>
                    <div className="text-[11px] text-ink-muted mt-0.5">
                      {tr(
                        'Prompt before deleting projects, clearing glyph outlines, or purging snapshots.',
                        'التنبيه قبل حذف المشاريع أو مسح مسارات الحروف أو إزالة اللقطات.',
                      )}
                    </div>
                  </div>
                  <StudioCheckbox
                    data-testid="prefs-toggle-confirm-destructive"
                    checked={preferences.general.confirmBeforeDestructiveActions}
                    onChange={(e) =>
                      updatePreferences({
                        general: { confirmBeforeDestructiveActions: e.target.checked },
                      })
                    }
                  />
                </label>
              </div>
            </div>
          )}

          {activeSection === 'foundry' && (
            <PreferencesFoundrySection
              preferences={preferences}
              onUpdate={updatePreferences}
            />
          )}

          {activeSection === 'canvas' && (
            <PreferencesCanvasSection
              preferences={preferences}
              onUpdate={updatePreferences}
            />
          )}

          {activeSection === 'export' && (
            <PreferencesExportSection
              preferences={preferences}
              onUpdate={updatePreferences}
            />
          )}

          {activeSection === 'preview' && (
            <PreferencesPreviewSection
              preferences={preferences}
              onUpdate={updatePreferences}
            />
          )}

          {activeSection === 'persistence' && (
            <div className="space-y-4">
              <div className="bg-surface-base border border-line-subtle p-3.5 flex items-center justify-between gap-4 flex-wrap">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-ink-bright">
                    {tr('Autosave Debounce Interval', 'زمن تجميع الحفظ التلقائي')}
                  </div>
                  <div className="text-[11px] text-ink-muted mt-0.5">
                    {tr(
                      'Delay after your last edit before writing the project to local IndexedDB.',
                      'المدة الفاصلة بعد آخر تعديل قبل حفظ المشروع في قاعدة البيانات المحلية IndexedDB.',
                    )}
                  </div>
                </div>
                <StudioSegmentedControl<string>
                  ariaLabel={tr('Autosave Debounce Interval', 'زمن تجميع الحفظ التلقائي')}
                  size="sm"
                  dir="ltr"
                  value={String(preferences.persistence.autosaveDebounceMs)}
                  onChange={(val) =>
                    updatePreferences({
                      persistence: {
                        autosaveDebounceMs: Number(val) as AutosaveDebounceOption,
                      },
                    })
                  }
                  options={AUTOSAVE_DEBOUNCE_OPTIONS.map((ms) => ({
                    value: String(ms),
                    label: ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`,
                    testId: `prefs-autosave-${ms}`,
                  }))}
                />
              </div>

              <div className="bg-surface-base border border-line-subtle p-3.5 flex items-center justify-between gap-4 flex-wrap">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-ink-bright">
                    {tr('Periodic Auto-Snapshot Interval', 'الفاصل الزمني للقطات التلقائية')}
                  </div>
                  <div className="text-[11px] text-ink-muted mt-0.5">
                    {tr(
                      'Automatically capture a recovery checkpoint while editing an active project.',
                      'التقاط نقطة استعادة تلقائية بشكل دوري أثناء العمل على المشروع النشط.',
                    )}
                  </div>
                </div>
                <StudioSegmentedControl<string>
                  ariaLabel={tr('Periodic Auto-Snapshot Interval', 'الفاصل الزمني للقطات التلقائية')}
                  size="sm"
                  value={String(preferences.persistence.autoSnapshotIntervalMinutes)}
                  onChange={(val) =>
                    updatePreferences({
                      persistence: {
                        autoSnapshotIntervalMinutes: Number(val) as AutoSnapshotIntervalOption,
                      },
                    })
                  }
                  options={AUTO_SNAPSHOT_INTERVAL_OPTIONS.map((mins) => ({
                    value: String(mins),
                    label: mins === 0 ? tr('Off', 'معطّل') : tr(`${mins} min`, `${mins} د`),
                    testId: `prefs-autosnap-interval-${mins}`,
                  }))}
                />
              </div>

              <div className="bg-surface-base border border-line-subtle p-3.5 flex items-center justify-between gap-4 flex-wrap">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-ink-bright">
                    {tr('Maximum Snapshots per Project', 'الحد الأقصى للقطات لكل مشروع')}
                  </div>
                  <div className="text-[11px] text-ink-muted mt-0.5">
                    {tr(
                      'Older automatic snapshots are pruned cleanly once this limit is reached.',
                      'تُحذف اللقطات الأقدم تلقائياً عند تجاوز هذا الحد للحفاظ على سرعة التخزين.',
                    )}
                  </div>
                </div>
                <StudioSegmentedControl<string>
                  ariaLabel={tr('Maximum Snapshots per Project', 'الحد الأقصى للقطات لكل مشروع')}
                  size="sm"
                  dir="ltr"
                  value={String(preferences.persistence.maxSnapshotsPerProject)}
                  onChange={(val) =>
                    updatePreferences({
                      persistence: {
                        maxSnapshotsPerProject: Number(val) as MaxSnapshotsOption,
                      },
                    })
                  }
                  options={MAX_SNAPSHOTS_OPTIONS.map((count) => ({
                    value: String(count),
                    label: String(count),
                    testId: `prefs-max-snapshots-${count}`,
                  }))}
                />
              </div>

              <div className="bg-surface-base border border-line-subtle">
                <label className="p-3.5 flex items-start justify-between gap-4 cursor-pointer">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-ink-bright">
                      {tr('Create Auto-Snapshot Before Font Export', 'إنشاء لقطة تلقائية قبل تصدير الخط')}
                    </div>
                    <div className="text-[11px] text-ink-muted mt-0.5">
                      {tr(
                        'Saves a timestamped checkpoint before downloading OTF, TTF, Variable, or Webfont Kit builds.',
                        'يحفظ نقطة استعادة مؤرخة تلقائياً قبل تنزيل ملفات OTF أو TTF أو الخط المتغير أو حزمة الويب.',
                      )}
                    </div>
                  </div>
                  <StudioCheckbox
                    data-testid="prefs-toggle-autosnap-export"
                    checked={preferences.persistence.autoSnapshotBeforeExport}
                    onChange={(e) =>
                      updatePreferences({
                        persistence: { autoSnapshotBeforeExport: e.target.checked },
                      })
                    }
                  />
                </label>
              </div>
            </div>
          )}

          {activeSection === 'storage' && (
            <PreferencesStorageSection storageActions={storageActions} />
          )}

          {activeSection === 'advanced' && (
            <PreferencesAdvancedSection
              preferences={preferences}
              onUpdate={updatePreferences}
              onImportJson={importPreferencesJson}
            />
          )}
        </div>
      </div>
    </StudioModal>
  );
}
