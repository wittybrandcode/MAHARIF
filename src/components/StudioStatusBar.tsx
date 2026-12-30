import { memo, useEffect, useMemo, useState } from 'react';
import {
  ArrowUp,
  Compass,
  GridFour,
  HardDrive,
  Keyboard,
  Magnet,
  SlidersHorizontal,
  Warning,
  WifiSlash,
} from '@phosphor-icons/react';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../domain/componentResolver';
import {
  computeProjectCompletion,
  formatGlyphTopologySummary,
  formatStatusCoordinates,
} from '../domain/studioChromeModel';
import type { FontProject, NavigationSection, SaveState } from '../domain/types';
import { APP_RELEASE_INFO } from '../domain/welcomeScreenModel';
import { formatStatusSaveTime } from '../i18n/arabicFormatting';
import { useUiLocale } from '../i18n/uiLocale';
import { readStorageQuotaStatus, type StorageQuotaStatus } from '../services/storageQuotaService';
import { useOnlineStatus } from '../services/useOnlineStatus';
import { useStudioCursorPos, useStudioStatusMeta } from '../state/StudioStatusContext';
import { StudioInlineStatus } from './ui/StudioInlineStatus';

const StudioStatusBarCoords = memo(function StudioStatusBarCoords() {
  const cursorPos = useStudioCursorPos();
  return (
    <span
      dir="ltr"
      data-testid="status-bar-coords"
      className="hidden sm:inline-block min-w-[96px] text-center font-mono tabular-nums text-ink-secondary"
    >
      {formatStatusCoordinates(cursorPos)}
    </span>
  );
});

interface StudioStatusBarProps {
  activeProject: FontProject | null;
  activeSection: NavigationSection;
  saveState: SaveState;
  onRetrySave?: () => void;
  desktopUpdateVersion?: string | null;
  desktopUpdateDownloading?: boolean;
  onOpenDesktopUpdate?: () => void;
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
  onRetrySave,
  desktopUpdateVersion,
  desktopUpdateDownloading,
  onOpenDesktopUpdate,
  onOpenShortcuts,
  onOpenWorkflowGuide,
  onOpenPreferences,
  onOpenStorageManager,
  onOpenAbout,
}: StudioStatusBarProps) {
  const { locale, tr } = useUiLocale();
  const isOnline = useOnlineStatus();
  const workspaceStatus = useStudioStatusMeta();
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

  const completion = useMemo(
    () => computeProjectCompletion(outlinedCount, activeProject?.glyphs.length ?? 0),
    [activeProject?.glyphs.length, outlinedCount],
  );

  const topologySummary = formatGlyphTopologySummary(
    workspaceStatus.contourCount,
    workspaceStatus.nodeCount,
    workspaceStatus.anchorCount,
  );

  const savedTimeText =
    saveState.status === 'saved' && saveState.lastSavedAt
      ? formatStatusSaveTime(saveState.lastSavedAt)
      : '';

  return (
    <footer
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-testid="studio-status-bar"
      className="h-[26px] shrink-0 bg-surface-canvas border-t border-white/[0.07] px-3 flex items-center justify-between gap-3 text-[11px] text-ink-muted select-none overflow-hidden"
    >
      {/* Start Cluster: Vital Persistence, Project Progress, and Active Glyph Context */}
      <div className="flex items-center gap-2 min-w-0">
        {saveState.status === 'saving' ? (
          <StudioInlineStatus
            state="working"
            label={tr('Saving…', 'جارٍ الحفظ…')}
            testId="status-bar-save-state"
          />
        ) : saveState.status === 'error' ? (
          onRetrySave ? (
            <button
              type="button"
              data-testid="status-bar-save-retry-btn"
              onClick={onRetrySave}
              title={
                saveState.message
                  ? `${saveState.message} — ${tr('Click to retry saving', 'اضغط لإعادة محاولة الحفظ')}`
                  : tr('Save failed — click to retry saving', 'تعذر الحفظ — اضغط لإعادة محاولة الحفظ')
              }
              className="inline-flex items-center h-[20px] px-1.5 rounded-none bg-status-danger-surface/60 border border-status-danger/40 hover:brightness-110 transition-all cursor-pointer"
            >
              <StudioInlineStatus
                state="error"
                label={tr('Save error · Retry', 'تعذر الحفظ · إعادة المحاولة')}
                testId="status-bar-save-state"
              />
            </button>
          ) : (
            <StudioInlineStatus
              state="error"
              label={tr('Save error', 'تعذر الحفظ')}
              testId="status-bar-save-state"
            />
          )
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
            <span className="text-white/[0.16]" aria-hidden="true">
              ·
            </span>
            <span className="inline-flex items-center gap-1 text-status-warn whitespace-nowrap">
              <WifiSlash weight="regular" className="w-3 h-3" />
              <span>{tr('Offline', 'دون اتصال')}</span>
            </span>
          </>
        )}

        {quotaStatus?.warningActive && (
          <>
            <span className="text-white/[0.16]" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              data-testid="status-bar-storage-warning"
              onClick={onOpenStorageManager ?? onOpenPreferences}
              title={tr(
                'Browser storage usage exceeded 80%. Open Storage & Backup Manager.',
                'تجاوز استهلاك التخزين المحلي 80%. افتح مدير التخزين والنسخ الاحتياطي.',
              )}
              className="inline-flex items-center gap-1 h-[19px] px-1.5 rounded-none bg-status-warn-surface border border-status-warn/40 text-status-warn text-[10.5px] font-medium whitespace-nowrap cursor-pointer hover:brightness-110 transition-all"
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
            <span className="hidden sm:inline text-white/[0.16]" aria-hidden="true">
              ·
            </span>
            <span
              dir="ltr"
              className="hidden sm:inline font-mono tabular-nums text-ink-secondary whitespace-nowrap"
            >
              {activeProject.metrics.unitsPerEm} UPM
            </span>

            <span className="hidden md:inline text-white/[0.16]" aria-hidden="true">
              ·
            </span>
            <span
              data-testid="status-bar-completion-meter"
              title={tr(
                `Font completion: ${completion.percent}% (${completion.remaining} glyphs remaining)`,
                `نسبة إنجاز الخط: ${completion.percent}% (متبقٍ ${completion.remaining} حرف)`,
              )}
              className="hidden md:inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <span>
                <span dir="ltr" className="font-mono tabular-nums text-ink-primary font-medium">
                  {completion.outlinedCount}/{completion.totalGlyphs}
                </span>{' '}
                {tr('glyphs', 'حرف')}
              </span>
              <span
                aria-hidden="true"
                className="inline-block w-11 h-[3px] bg-white/[0.09] overflow-hidden align-middle"
              >
                <span
                  className="block h-full bg-accent-primary transition-[width] duration-300"
                  style={{ width: `${completion.percent}%` }}
                />
              </span>
              <span
                dir="ltr"
                className="font-mono tabular-nums text-[10.5px] text-accent-soft font-medium"
              >
                {completion.percent}%
              </span>
            </span>
          </>
        )}

        {inWorkspace && workspaceStatus.glyphName && (
          <>
            <span className="hidden lg:inline text-white/[0.16]" aria-hidden="true">
              ·
            </span>
            <span
              dir="ltr"
              className="hidden lg:inline font-mono text-ink-primary font-medium truncate max-w-[144px]"
            >
              {workspaceStatus.glyphName}
            </span>
            {topologySummary && (
              <span
                dir="ltr"
                className="hidden xl:inline font-mono tabular-nums text-ink-subtle whitespace-nowrap"
              >
                {topologySummary}
              </span>
            )}
          </>
        )}
      </div>

      {/* End Cluster: Calm Live Canvas Controls & Quiet Utilities */}
      <div className="flex items-center gap-1 shrink-0">
        {inWorkspace && (
          <>
            <StudioStatusBarCoords />

            {(workspaceStatus.onToggleGrid || workspaceStatus.onToggleSnap) && (
              <div className="inline-flex items-center gap-0.5 h-[20px]">
                {workspaceStatus.onToggleGrid && (
                  <button
                    type="button"
                    onClick={workspaceStatus.onToggleGrid}
                    aria-pressed={Boolean(workspaceStatus.showGrid)}
                    className={`h-full px-1.5 rounded-none inline-flex items-center gap-1 text-[10.5px] cursor-pointer transition-colors ${
                      workspaceStatus.showGrid
                        ? 'bg-accent-primary/[0.1] text-accent-soft font-medium'
                        : 'text-ink-muted hover:text-ink-primary hover:bg-white/[0.05]'
                    }`}
                  >
                    <GridFour weight={workspaceStatus.showGrid ? 'duotone' : 'regular'} className="w-3 h-3 shrink-0" />
                    <span>{tr('Grid', 'شبكة')}</span>
                  </button>
                )}

                {workspaceStatus.onToggleSnap && (
                  <button
                    type="button"
                    onClick={workspaceStatus.onToggleSnap}
                    aria-pressed={Boolean(workspaceStatus.snapEnabled)}
                    className={`h-full px-1.5 rounded-none inline-flex items-center gap-1 text-[10.5px] cursor-pointer transition-colors ${
                      workspaceStatus.snapEnabled
                        ? 'bg-accent-primary/[0.1] text-accent-soft font-medium'
                        : 'text-ink-muted hover:text-ink-primary hover:bg-white/[0.05]'
                    }`}
                  >
                    <Magnet weight={workspaceStatus.snapEnabled ? 'duotone' : 'regular'} className="w-3 h-3 shrink-0" />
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
                className="h-[20px] px-1.5 rounded-none text-[10.5px] font-mono tabular-nums text-ink-secondary hover:text-ink-bright hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                {workspaceStatus.zoomPercent}%
              </button>
            )}

            <span className="w-px h-3 bg-white/[0.1] mx-1 shrink-0" aria-hidden="true" />
          </>
        )}

        {onOpenWorkflowGuide && (
          <button
            type="button"
            data-testid="status-bar-workflow-guide-btn"
            onClick={onOpenWorkflowGuide}
            title={tr('Font Design Workflow Guide', 'دليل مسار تصميم الخط')}
            aria-label={tr('Font Design Workflow Guide', 'دليل مسار تصميم الخط')}
            className="inline-flex items-center gap-1 h-[20px] px-1.5 rounded-none text-[10.5px] text-ink-muted hover:text-ink-bright hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <Compass weight="regular" className="w-3 h-3 text-accent-soft shrink-0" />
            <span className="hidden lg:inline">{tr('Guide', 'الدليل')}</span>
          </button>
        )}

        {onOpenPreferences && (
          <button
            type="button"
            data-testid="status-bar-preferences-btn"
            onClick={onOpenPreferences}
            title={tr('Studio Preferences (Ctrl+,)', 'تفضيلات التطبيق العامة (Ctrl+,)')}
            aria-label={tr('Studio Preferences', 'تفضيلات التطبيق العامة')}
            className="inline-flex items-center gap-1 h-[20px] px-1.5 rounded-none text-[10.5px] text-ink-muted hover:text-ink-bright hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <SlidersHorizontal weight="regular" className="w-3 h-3 text-ink-subtle shrink-0" />
            <span className="hidden xl:inline">{tr('Preferences', 'التفضيلات')}</span>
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
            className="inline-flex items-center gap-1 h-[20px] px-1.5 rounded-none text-[10.5px] font-mono text-ink-muted hover:text-ink-bright hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <Keyboard weight="regular" className="w-3 h-3 text-ink-subtle shrink-0" />
            <span>?</span>
          </button>
        )}

        {(onOpenAbout || (desktopUpdateVersion && onOpenDesktopUpdate)) && (
          <button
            type="button"
            data-testid={desktopUpdateVersion ? 'status-bar-desktop-update-btn' : 'status-bar-version-btn'}
            onClick={() => {
              if (desktopUpdateVersion && onOpenDesktopUpdate) {
                onOpenDesktopUpdate();
              } else {
                onOpenAbout?.();
              }
            }}
            title={
              desktopUpdateVersion
                ? tr(`Install update v${desktopUpdateVersion}`, `تثبيت التحديث v${desktopUpdateVersion}`)
                : tr('About MAHARIF & Release Notes', 'حول محارف وملاحظات الإصدار')
            }
            dir="ltr"
            className={`hidden sm:inline-flex items-center gap-1 h-[20px] px-1.5 rounded-none text-[10.5px] font-mono tabular-nums transition-colors cursor-pointer ${
              desktopUpdateVersion
                ? 'text-accent-soft hover:bg-accent-primary/15 font-medium'
                : 'text-ink-subtle hover:text-ink-primary hover:bg-white/[0.06]'
            }`}
          >
            {desktopUpdateVersion && <ArrowUp weight="bold" className="w-2.5 h-2.5 shrink-0" />}
            <span>
              {desktopUpdateDownloading
                ? tr('Updating…', 'تحديث…')
                : desktopUpdateVersion
                  ? `v${desktopUpdateVersion}`
                  : APP_RELEASE_INFO.releaseTag}
            </span>
          </button>
        )}
      </div>
    </footer>
  );
}
