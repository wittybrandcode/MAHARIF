import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowCounterClockwise,
  Desktop,
  DownloadSimple,
  Keyboard,
  LinkSimple,
  UploadSimple,
  Warning,
} from '@phosphor-icons/react';
import { KEYBOARD_SHORTCUTS } from '../../../domain/keyboardShortcuts';
import {
  detectShortcutConflicts,
  serializePreferencesForExport,
  validateExternalEngineUrl,
  type StudioPreferences,
  type StudioPreferencesPatch,
} from '../../../domain/studioPreferences';
import { useUiLocale } from '../../../i18n/uiLocale';
import { downloadTextFile } from '../../../services/fileDownloadService';

interface PreferencesAdvancedSectionProps {
  preferences: StudioPreferences;
  onUpdate: (patch: StudioPreferencesPatch) => void;
  onImportJson: (rawJson: string) => { ok: boolean; error?: string };
}

const CUSTOMIZABLE_SHORTCUT_IDS = new Set([
  'tool-select',
  'tool-node',
  'tool-pen',
  'tool-spline',
  'tool-knife',
  'tool-measure',
  'tool-hand',
  'view-grid',
  'view-snap',
  'view-fit',
  'nav-palette',
  'nav-preferences',
]);

export function PreferencesAdvancedSection({
  preferences,
  onUpdate,
  onImportJson,
}: PreferencesAdvancedSectionProps) {
  const { tr } = useUiLocale();
  const [engineUrlDraft, setEngineUrlDraft] = useState(
    preferences.advanced.externalFontEngineUrl,
  );
  const [importFeedback, setImportFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const overrides = preferences.advanced.customShortcutOverrides;
  const conflicts = useMemo(() => detectShortcutConflicts(overrides), [overrides]);
  const conflictShortcutIds = useMemo(() => {
    const ids = new Set<string>();
    for (const conflict of conflicts) {
      for (const id of conflict.shortcutIds) ids.add(id);
    }
    return ids;
  }, [conflicts]);

  const customizableShortcuts = useMemo(
    () => KEYBOARD_SHORTCUTS.filter((entry) => CUSTOMIZABLE_SHORTCUT_IDS.has(entry.id)),
    [],
  );

  const urlIsValid = validateExternalEngineUrl(engineUrlDraft);
  const urlDirty = engineUrlDraft.trim() !== preferences.advanced.externalFontEngineUrl;

  const handleShortcutChange = (shortcutId: string, nextValue: string) => {
    const cleaned = nextValue.trim();
    const nextOverrides = { ...overrides };
    if (!cleaned) {
      delete nextOverrides[shortcutId];
    } else {
      nextOverrides[shortcutId] = cleaned;
    }
    onUpdate({
      advanced: {
        customShortcutOverrides: nextOverrides,
      },
    });
  };

  const handleSaveEngineUrl = () => {
    if (!urlIsValid) return;
    const trimmed = engineUrlDraft.trim();
    setEngineUrlDraft(trimmed);
    onUpdate({
      advanced: {
        externalFontEngineUrl: trimmed,
      },
    });
  };

  const handleExportJson = () => {
    const payload = serializePreferencesForExport(preferences);
    downloadTextFile(
      payload,
      'maharif-studio-preferences.json',
      'application/json;charset=utf-8',
    );
    setImportFeedback({
      kind: 'success',
      text: tr(
        'Exported studio preferences to maharif-studio-preferences.json.',
        'تم تصدير تفضيلات التطبيق إلى ملف maharif-studio-preferences.json.',
      ),
    });
  };

  const handleImportFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const res = onImportJson(text);
      if (res.ok) {
        setImportFeedback({
          kind: 'success',
          text: tr(
            `Imported preferences from ${file.name}.`,
            `تم استيراد التفضيلات بنجاح من ${file.name}.`,
          ),
        });
      } else {
        setImportFeedback({
          kind: 'error',
          text:
            res.error ??
            tr('Invalid preferences JSON file.', 'ملف التفضيلات غير صالح.'),
        });
      }
    } catch {
      setImportFeedback({
        kind: 'error',
        text: tr('Could not read the selected file.', 'تعذرت قراءة الملف المحدد.'),
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Custom Shortcut Overrides */}
      <section className="bg-surface-base border border-line-subtle">
        <div className="px-3.5 py-2.5 bg-surface-raised border-b border-line-subtle flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Keyboard weight="duotone" className="w-4 h-4 text-accent-primary shrink-0" />
            <h3 className="text-xs font-semibold text-ink-bright truncate">
              {tr('Custom Shortcut Overrides', 'تخصيص اختصارات لوحة المفاتيح')}
            </h3>
          </div>
          {Object.keys(overrides).length > 0 && (
            <button
              type="button"
              onClick={() => onUpdate({ advanced: { customShortcutOverrides: {} } })}
              className="inline-flex items-center gap-1 px-2 h-6 text-[11px] studio-btn cursor-pointer shrink-0"
            >
              <ArrowCounterClockwise weight="bold" className="w-3 h-3" />
              <span>{tr('Clear Overrides', 'مسح التخصيصات')}</span>
            </button>
          )}
        </div>

        {conflicts.length > 0 && (
          <div
            data-testid="prefs-shortcut-conflicts-banner"
            role="alert"
            className="px-3.5 py-2 bg-status-warn-surface border-b border-status-warn-border flex items-start gap-2 text-[11px] text-status-warn-soft"
          >
            <Warning weight="fill" className="w-3.5 h-3.5 text-status-warn shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">
                {tr('Shortcut conflict detected:', 'تم رصد تعارض في الاختصارات:')}
              </span>{' '}
              <span dir="ltr" className="font-mono">
                {conflicts.map((c) => `${c.binding} (${c.shortcutIds.length})`).join(' · ')}
              </span>
            </div>
          </div>
        )}

        <div className="divide-y divide-line-subtle/60 max-h-[210px] overflow-y-auto">
          {customizableShortcuts.map((entry) => {
            const defaultBinding = entry.keys.join('+');
            const currentOverride = overrides[entry.id] ?? '';
            const hasConflict = conflictShortcutIds.has(entry.id);
            return (
              <div
                key={entry.id}
                className="px-3.5 py-2 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-ink-primary truncate">
                    {tr(entry.labelEn, entry.labelAr)}
                  </div>
                  <div className="text-[10.5px] text-ink-muted truncate">
                    {tr('Default:', 'الافتراضي:')}{' '}
                    <span dir="ltr" className="font-mono text-ink-secondary">
                      {defaultBinding}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <input
                    type="text"
                    dir="ltr"
                    data-testid={`prefs-shortcut-input-${entry.id}`}
                    value={currentOverride}
                    onChange={(e) => handleShortcutChange(entry.id, e.target.value)}
                    placeholder={defaultBinding}
                    aria-label={tr(
                      `Custom shortcut for ${entry.labelEn}`,
                      `اختصار مخصص لـ ${entry.labelAr}`,
                    )}
                    className={`w-[118px] h-7 px-2 bg-surface-well border text-[11px] font-mono text-ink-primary placeholder-ink-dim rounded-none focus:outline-none ${
                      hasConflict
                        ? 'border-status-warn text-status-warn-soft focus:border-status-warn'
                        : 'border-line-default focus:border-accent-primary'
                    }`}
                  />
                  {currentOverride && (
                    <button
                      type="button"
                      onClick={() => handleShortcutChange(entry.id, '')}
                      aria-label={tr(
                        `Reset ${entry.labelEn} shortcut`,
                        `إعادة ضبط اختصار ${entry.labelAr}`,
                      )}
                      className="w-7 h-7 flex items-center justify-center studio-btn cursor-pointer"
                    >
                      <ArrowCounterClockwise weight="bold" className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Windows Desktop Auto-Updates */}
      <section className="bg-surface-base border border-line-subtle p-3.5 space-y-3">
        <div className="flex items-center gap-2">
          <Desktop weight="duotone" className="w-4 h-4 text-accent-primary shrink-0" />
          <h3 className="text-xs font-semibold text-ink-bright">
            {tr('Desktop App Updates (Windows / Tauri)', 'تحديثات تطبيق سطح المكتب (Windows / Tauri)')}
          </h3>
        </div>
        <p className="text-[11px] text-ink-muted leading-relaxed">
          {tr(
            'When running MAHARIF on Windows, updates are checked directly against official GitHub Releases and installed silently inside the app only with your approval.',
            'عند تشغيل محارف على ويندوز، تُفحص التحديثات مباشرة من إصدارات GitHub الرسمية وتُثبّت بصمت من داخل التطبيق فقط بعد موافقتك.',
          )}
        </p>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-ink-primary cursor-pointer select-none">
            <input
              type="checkbox"
              data-testid="prefs-auto-check-updates"
              checked={preferences.advanced.autoCheckDesktopUpdates}
              onChange={(e) =>
                onUpdate({
                  advanced: {
                    autoCheckDesktopUpdates: e.target.checked,
                  },
                })
              }
              className="accent-accent-primary w-3.5 h-3.5 rounded-none cursor-pointer"
            />
            <span>
              {tr('Check for updates automatically on startup', 'فحص التحديثات تلقائياً عند التشغيل')}
            </span>
          </label>

          <div className="inline-flex items-center border border-line-default bg-surface-well p-0.5">
            {(['stable', 'beta'] as const).map((channel) => {
              const active = preferences.advanced.desktopUpdateChannel === channel;
              return (
                <button
                  key={channel}
                  type="button"
                  data-testid={`prefs-update-channel-${channel}`}
                  aria-pressed={active}
                  onClick={() =>
                    onUpdate({
                      advanced: {
                        desktopUpdateChannel: channel,
                      },
                    })
                  }
                  className={`h-6 px-2.5 text-[11px] font-medium rounded-none transition-colors cursor-pointer ${
                    active
                      ? 'bg-accent-primary text-surface-canvas font-semibold'
                      : 'text-ink-secondary hover:text-ink-bright'
                  }`}
                >
                  {channel === 'stable'
                    ? tr('Stable', 'مستقر (Stable)')
                    : tr('Beta', 'تجريبي (Beta)')}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* External Font Engine Endpoint */}
      <section className="bg-surface-base border border-line-subtle p-3.5 space-y-2.5">
        <div className="flex items-center gap-2">
          <LinkSimple weight="duotone" className="w-4 h-4 text-accent-primary shrink-0" />
          <h3 className="text-xs font-semibold text-ink-bright">
            {tr('External Build Engine Endpoint (Optional)', 'عنوان محرك البناء الخارجي (اختياري)')}
          </h3>
        </div>
        <p className="text-[11px] text-ink-muted leading-relaxed">
          {tr(
            'Leave empty to use the built-in offline OpenType/WOFF2 engine. Provide an http(s) URL only if connecting a local FontTools/FontMake sidecar.',
            'اتركه فارغاً لاستخدام محرك OpenType/WOFF2 المدمج محلياً. أدخل رابط http(s) فقط عند الربط مع خادم FontTools/FontMake محلي.',
          )}
        </p>
        <div className="flex items-center gap-2">
          <input
            type="url"
            dir="ltr"
            data-testid="prefs-external-engine-url"
            value={engineUrlDraft}
            onChange={(e) => setEngineUrlDraft(e.target.value)}
            placeholder="https://localhost:8765/compile"
            aria-label={tr('External build engine URL', 'رابط محرك البناء الخارجي')}
            className={`flex-1 h-8 px-2.5 bg-surface-well border text-xs font-mono text-ink-primary placeholder-ink-dim rounded-none focus:outline-none ${
              !urlIsValid
                ? 'border-status-danger focus:border-status-danger'
                : 'border-line-default focus:border-accent-primary'
            }`}
          />
          <button
            type="button"
            data-testid="prefs-save-engine-url-btn"
            disabled={!urlIsValid || !urlDirty}
            onClick={handleSaveEngineUrl}
            className="h-8 px-3 text-xs studio-btn-primary disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
          >
            {tr('Apply', 'تطبيق')}
          </button>
        </div>
        {!urlIsValid && (
          <p data-testid="prefs-engine-url-error" className="text-[11px] text-status-danger">
            {tr(
              'Enter a valid http:// or https:// URL, or leave empty.',
              'أدخل رابطاً صحيحاً يبدأ بـ http:// أو https:// أو اترك الحقل فارغاً.',
            )}
          </p>
        )}
      </section>

      {/* Portable Preferences JSON */}
      <section className="bg-surface-base border border-line-subtle p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h3 className="text-xs font-semibold text-ink-bright">
              {tr('Backup & Transfer Preferences', 'نسخ احتياطي ونقل التفضيلات')}
            </h3>
            <p className="text-[11px] text-ink-muted mt-0.5">
              {tr(
                'Export your workspace preferences to JSON or import a saved configuration on another workstation.',
                'صدّر إعدادات بيئة العمل بصيغة JSON أو استورد ملف إعدادات محفوظ على جهاز آخر.',
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="prefs-export-json-btn"
              onClick={handleExportJson}
              className="h-8 px-3 inline-flex items-center gap-1.5 text-xs studio-btn cursor-pointer"
            >
              <DownloadSimple weight="bold" className="w-3.5 h-3.5" />
              <span>{tr('Export JSON', 'تصدير JSON')}</span>
            </button>
            <button
              type="button"
              data-testid="prefs-import-json-btn"
              onClick={() => fileInputRef.current?.click()}
              className="h-8 px-3 inline-flex items-center gap-1.5 text-xs studio-btn cursor-pointer"
            >
              <UploadSimple weight="bold" className="w-3.5 h-3.5" />
              <span>{tr('Import JSON', 'استيراد JSON')}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportFileChange}
              className="hidden"
            />
          </div>
        </div>
        {importFeedback && (
          <div
            data-testid="prefs-import-feedback"
            className={`px-2.5 py-1.5 text-[11px] border ${
              importFeedback.kind === 'success'
                ? 'bg-accent-surface border-accent-border text-accent-soft'
                : 'bg-status-danger-surface border-status-danger-border text-status-danger-soft'
            }`}
          >
            {importFeedback.text}
          </div>
        )}
      </section>
    </div>
  );
}
