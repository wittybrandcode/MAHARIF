import { useEffect, useMemo, useState } from 'react';
import {
  Compass,
  DownloadSimple,
  GridFour,
  HardDrive,
  Keyboard,
  Magnet,
  SlidersHorizontal,
  Warning,
  WifiSlash,
} from '@phosphor-icons/react';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../domain/componentResolver';
import type { FontProject, NavigationSection, SaveState } from '../domain/types';
import { APP_RELEASE_INFO } from '../domain/welcomeScreenModel';
import { formatStatusSaveTime } from '../i18n/arabicFormatting';
import { useUiLocale } from '../i18n/uiLocale';
import { readStorageQuotaStatus, type StorageQuotaStatus } from '../services/storageQuotaService';
import { useOnlineStatus } from '../services/useOnlineStatus';
import { useStudioStatus } from '../state/StudioStatusContext';
import { StudioInlineStatus } from './ui/StudioInlineStatus';

interface StudioStatusBarProps {
  activeProject: FontProject | null;
  activeSection: NavigationSection;
  saveState: SaveState;
  desktopUpdateVersion?: string | null;
  desktopUpdateDownloading?: boolean;
  onOpenDesktopUpdate?: () => void;
  onOpenCommandPalette?: () => void;
  onOpenShortcuts?: () => void;
  onOpenWorkflowGuide?: () => void;
  onOpenPreferences?: () => void;
  onOpenStorageManager?: () => void;
  onOpenAbout?: () => void;
}

export function StudioStatusBar({
  activeProject,
  activeSection,
  saveState,
  desktopUpdateVersion,
  desktopUpdateDownloading,
  onOpenDesktopUpdate,
  onOpenCommandPalette,
  onOpenShortcuts,
  onOpenWorkflowGuide,
  onOpenPreferences,
  onOpenStorageManager,
  onOpenAbout,
}: StudioStatusBarProps) {
  const { locale, tr } = useUiLocale();
  const isOnline = useOnlineStatus();
  const { workspaceStatus } = useStudioStatus();
  const [quotaStatus, setQuotaStatus] = useState<StorageQuotaStatus | null>(null);

  useEffect(() => {
    let active = true;
    const poll = () => {
      void readStorageQuotaStatus().then((next) => {
        if (active) setQuotaStatus(next);
      });
    };
    poll();
    const timer = window.setInterval(poll, 300_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [saveState.lastSavedAt]);

  const inWorkspace = activeSection === 'workspace' && activeProject !== null;
  const outlinedCount = useMemo(() => {
    if (!activeProject) return 0;
    const glyphsById = buildGlyphLookupMap(activeProject.glyphs);
    return activeProject.glyphs.filter((g) => glyphHasResolvedArtwork(g, glyphsById)).length;
  }, [activeProject]);

  const savedTimeText =
    saveState.status === 'saved' && saveState.lastSavedAt
      ? formatStatusSaveTime(saveState.lastSavedAt)
      : '';

  return (
    <footer
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-testid="studio-status-bar"
      className="h-[24px] shrink-0 bg-surface-base border-t border-white/[0.06] px-2.5 flex items-center justify-between gap-2 text-[10.5px] text-ink-muted select-none overflow-hidden"
    >
      {/* Left/Start Cluster: Project & Persistence */}
      <div className="flex items-center gap-2 min-w-0">
        {saveState.status === 'saving' ? (
          <StudioInlineStatus
            state="working"
            label={tr('Saving…', 'جارٍ الحفظ…')}
            testId="status-bar-save-state"
          />
        ) : saveState.status === 'error' ? (
          <StudioInlineStatus
            state="error"
            label={tr('Save error', 'تعذر الحفظ')}
            testId="status-bar-save-state"
          />
        ) : saveState.status === 'saved' && savedTimeText ? (
          <StudioInlineStatus
            state="success"
            label={tr('Saved', 'محفوظ')}
            detail={savedTimeText}
            testId="status-bar-save-state"
          />
        ) : (
          <StudioInlineStatus
            state="idle"
            idleIcon={<HardDrive weight="regular" className="w-3 h-3 text-ink-subtle" />}
            label={tr('Local ready', 'جاهز محلياً')}
            testId="status-bar-save-state"
          />
        )}

        {!isOnline && (
          <>
            <span className="text-white/[0.12]" aria-hidden="true">
              |
            </span>
            <span className="inline-flex items-center gap-1 text-status-warn whitespace-nowrap">
              <WifiSlash weight="regular" className="w-3 h-3" />
              <span>{tr('Offline', 'دون اتصال')}</span>
            </span>
          </>
        )}

        {quotaStatus?.warningActive && (
          <>
            <span className="text-white/[0.12]" aria-hidden="true">
              |
            </span>
            <button
              type="button"
              data-testid="status-bar-storage-warning"
              onClick={onOpenStorageManager ?? onOpenPreferences}
              title={tr(
                'Browser storage usage exceeded 80%. Open Storage & Backup Manager.',
                'تجاوز استهلاك التخزين المحلي 80%. افتح مدير التخزين والنسخ الاحتياطي.',
              )}
              className="inline-flex items-center gap-1 h-[18px] px-1.5 rounded-none bg-status-warn-surface border border-status-warn/40 text-status-warn text-[10px] font-medium whitespace-nowrap cursor-pointer hover:brightness-110 transition-all"
            >
              <Warning weight="fill" className="w-3 h-3 shrink-0" />
              <span>
                {tr(
                  `Storage ${Math.round(quotaStatus.usagePercent ?? 80)}%`,
                  `التخزين ${Math.round(quotaStatus.usagePercent ?? 80)}%`,
                )}
              </span>
            </button>
          </>
        )}

        {activeProject && (
          <>
            <span className="hidden sm:inline text-white/[0.12]" aria-hidden="true">
              |
            </span>
            <span
              dir="ltr"
              className="hidden sm:inline font-mono tabular-nums text-ink-secondary whitespace-nowrap"
            >
              {activeProject.metrics.unitsPerEm} UPM
            </span>
            <span className="hidden md:inline text-white/[0.12]" aria-hidden="true">
              |
            </span>
            {(() => {
              const totalGlyphs = Math.max(1, activeProject.glyphs.length);
              const completionPct = Math.round((outlinedCount / totalGlyphs) * 100);
              const remaining = Math.max(0, activeProject.glyphs.length - outlinedCount);
              return (
                <span
                  data-testid="status-bar-completion-meter"
                  title={tr(
                    `Font completion: ${completionPct}% (${remaining} glyphs remaining)`,
                    `نسبة إنجاز الخط: ${completionPct}% (متبقٍ ${remaining} حرف)`,
                  )}
                  className="hidden md:inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <span>
                    <span dir="ltr" className="font-mono tabular-nums text-ink-primary font-medium">
                      {outlinedCount}/{activeProject.glyphs.length}
                    </span>{' '}
                    {tr('glyphs', 'حرف')}
                  </span>
                  <span
                    aria-hidden="true"
                    className="inline-block w-11 h-[4px] bg-white/[0.08] overflow-hidden align-middle"
                  >
                    <span
                      className="block h-full bg-accent-primary transition-[width] duration-300"
                      style={{ width: `${Math.min(100, Math.max(0, completionPct))}%` }}
                    />
                  </span>
                  <span
                    dir="ltr"
                    className="font-mono tabular-nums text-[10px] text-accent-soft font-medium"
                  >
                    {completionPct}%
                  </span>
                </span>
              );
            })()}
          </>
        )}

        {inWorkspace && workspaceStatus.glyphName && (
          <>
            <span className="hidden lg:inline text-white/[0.12]" aria-hidden="true">
              |
            </span>
            <span
              dir="ltr"
              className="hidden lg:inline font-mono text-ink-primary font-medium truncate max-w-[150px]"
            >
              {workspaceStatus.glyphName}
            </span>
            {workspaceStatus.contourCount !== null && workspaceStatus.nodeCount !== null && (
              <span
                dir="ltr"
                className="hidden xl:inline font-mono tabular-nums text-ink-subtle whitespace-nowrap"
              >
                {workspaceStatus.contourCount}c · {workspaceStatus.nodeCount}n ·{' '}
                {workspaceStatus.anchorCount ?? 0}a
              </span>
            )}
          </>
        )}
      </div>

      {/* Right/End Cluster: Live Canvas Telemetry & Quick Controls */}
      <div className="flex items-center gap-1 shrink-0">
        {inWorkspace && (
          <>
            <span
              dir="ltr"
              data-testid="status-bar-coords"
              className="hidden sm:inline-block min-w-[104px] text-center font-mono tabular-nums text-ink-secondary"
            >
              {workspaceStatus.cursorPos
                ? `X ${Math.round(workspaceStatus.cursorPos.x)}  Y ${Math.round(workspaceStatus.cursorPos.y)}`
                : 'X —  Y —'}
            </span>

            {(workspaceStatus.onToggleGrid || workspaceStatus.onToggleSnap) && (
              <div className="inline-flex items-center gap-0.5 h-[18px]">
                {workspaceStatus.onToggleGrid && (
                  <button
                    type="button"
                    onClick={workspaceStatus.onToggleGrid}
                    aria-pressed={Boolean(workspaceStatus.showGrid)}
                    className={`h-full px-1.5 rounded-none inline-flex items-center gap-1 text-[10px] cursor-pointer transition-colors hover:bg-white/[0.06] ${
                      workspaceStatus.showGrid
                        ? 'text-ink-primary font-medium'
                        : 'text-ink-dim hover:text-ink-secondary'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-none shrink-0 ${
                        workspaceStatus.showGrid ? 'bg-accent-primary/85' : 'bg-white/20'
                      }`}
                    />
                    <GridFour weight="regular" className="w-2.5 h-2.5 opacity-80" />
                    <span>{tr('Grid', 'شبكة')}</span>
                  </button>
                )}

                {workspaceStatus.onToggleSnap && (
                  <button
                    type="button"
                    onClick={workspaceStatus.onToggleSnap}
                    aria-pressed={Boolean(workspaceStatus.snapEnabled)}
                    className={`h-full px-1.5 rounded-none inline-flex items-center gap-1 text-[10px] cursor-pointer transition-colors hover:bg-white/[0.06] ${
                      workspaceStatus.snapEnabled
                        ? 'text-ink-primary font-medium'
                        : 'text-ink-dim hover:text-ink-secondary'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-none shrink-0 ${
                        workspaceStatus.snapEnabled ? 'bg-accent-primary/85' : 'bg-white/20'
                      }`}
                    />
                    <Magnet weight="regular" className="w-2.5 h-2.5 opacity-80" />
                    <span>{tr('Snap', 'التقاط')}</span>
                  </button>
                )}
              </div>
            )}

            {workspaceStatus.zoomPercent !== null && (
              <button
                type="button"
                onClick={workspaceStatus.onFitGlyph}
                title={tr('Fit glyph in viewport (0)', 'ملاءمة الحرف في اللوحة (0)')}
                dir="ltr"
                className="h-[18px] px-1.5 rounded-none text-[10px] font-mono tabular-nums text-ink-secondary hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                {workspaceStatus.zoomPercent}%
              </button>
            )}
          </>
        )}

        {onOpenCommandPalette && activeProject && (
          <button
            type="button"
            data-testid="status-bar-command-palette-btn"
            onClick={onOpenCommandPalette}
            dir="ltr"
            className="hidden md:inline-flex items-center gap-1 h-[18px] px-1.5 rounded-none text-[10px] font-mono text-ink-muted hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <span>Ctrl+K</span>
          </button>
        )}

        {onOpenWorkflowGuide && (
          <button
            type="button"
            data-testid="status-bar-workflow-guide-btn"
            onClick={onOpenWorkflowGuide}
            title={tr('Font Design Workflow Guide', 'دليل مسار تصميم الخط')}
            aria-label={tr('Font Design Workflow Guide', 'دليل مسار تصميم الخط')}
            className="inline-flex items-center gap-1 h-[18px] px-1.5 rounded-none text-[10px] text-ink-muted hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <Compass weight="regular" className="w-2.5 h-2.5 text-accent-soft" />
            <span className="hidden lg:inline">{tr('Guide', 'دليل المسار')}</span>
          </button>
        )}

        {onOpenPreferences && (
          <button
            type="button"
            data-testid="status-bar-preferences-btn"
            onClick={onOpenPreferences}
            title={tr('Studio Preferences (Ctrl+,)', 'تفضيلات التطبيق العامة (Ctrl+,)')}
            aria-label={tr('Studio Preferences', 'تفضيلات التطبيق العامة')}
            className="inline-flex items-center gap-1 h-[18px] px-1.5 rounded-none text-[10px] text-ink-muted hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <SlidersHorizontal weight="regular" className="w-2.5 h-2.5 text-ink-subtle" />
            <span className="hidden lg:inline">{tr('Preferences', 'التفضيلات')}</span>
          </button>
        )}

        {onOpenShortcuts && (
          <button
            type="button"
            data-testid="status-bar-shortcuts-btn"
            onClick={onOpenShortcuts}
            title={tr('Keyboard Shortcuts (?)', 'اختصارات لوحة المفاتيح (?)')}
            aria-label={tr('Keyboard Shortcuts', 'اختصارات لوحة المفاتيح')}
            dir="ltr"
            className="inline-flex items-center gap-1 h-[18px] px-1.5 rounded-none text-[10px] font-mono text-ink-muted hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <Keyboard weight="regular" className="w-2.5 h-2.5 text-ink-subtle" />
            <span>?</span>
          </button>
        )}

        {desktopUpdateVersion && onOpenDesktopUpdate && (
          <button
            type="button"
            data-testid="status-bar-desktop-update-btn"
            onClick={onOpenDesktopUpdate}
            title={tr(
              `Desktop update v${desktopUpdateVersion} is ready`,
              `يتوفر تحديث سطح المكتب v${desktopUpdateVersion}`,
            )}
            className="inline-flex items-center gap-1 h-[18px] px-1.5 rounded-none bg-accent-surface border border-accent-border text-accent-soft text-[10px] font-medium hover:brightness-110 transition-all cursor-pointer"
          >
            <DownloadSimple weight="bold" className="w-2.5 h-2.5 shrink-0" />
            <span>
              {desktopUpdateDownloading
                ? tr('Updating…', 'جارٍ التحديث…')
                : tr(`Update v${desktopUpdateVersion}`, `تحديث v${desktopUpdateVersion}`)}
            </span>
          </button>
        )}

        {onOpenAbout && (
          <button
            type="button"
            data-testid="status-bar-version-btn"
            onClick={onOpenAbout}
            title={tr('About MAHARIF & Release Notes', 'حول محارف وملاحظات الإصدار')}
            dir="ltr"
            className="hidden sm:inline-flex items-center h-[18px] px-1.5 rounded-none text-[10px] font-mono tabular-nums text-ink-subtle hover:text-ink-primary hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            {APP_RELEASE_INFO.releaseTag}
          </button>
        )}
      </div>
    </footer>
  );
}
