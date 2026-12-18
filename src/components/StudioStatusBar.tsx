import { useMemo } from 'react';
import { GridFour, HardDrive, Keyboard, Magnet, SpinnerGap, WifiSlash } from '@phosphor-icons/react';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../domain/componentResolver';
import type { FontProject, NavigationSection, SaveState } from '../domain/types';
import { APP_RELEASE_INFO } from '../domain/welcomeScreenModel';
import { formatStatusSaveTime } from '../i18n/arabicFormatting';
import { useUiLocale } from '../i18n/uiLocale';
import { useOnlineStatus } from '../services/useOnlineStatus';
import { useStudioStatus } from '../state/StudioStatusContext';

interface StudioStatusBarProps {
  activeProject: FontProject | null;
  activeSection: NavigationSection;
  saveState: SaveState;
  onOpenCommandPalette?: () => void;
  onOpenShortcuts?: () => void;
  onOpenAbout?: () => void;
}

export function StudioStatusBar({
  activeProject,
  activeSection,
  saveState,
  onOpenCommandPalette,
  onOpenShortcuts,
  onOpenAbout,
}: StudioStatusBarProps) {
  const { locale, tr } = useUiLocale();
  const isOnline = useOnlineStatus();
  const { workspaceStatus } = useStudioStatus();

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
      className="h-[24px] shrink-0 bg-[#14171D] border-t border-white/[0.06] px-2.5 flex items-center justify-between gap-2 text-[10.5px] text-[#8E95A2] select-none overflow-hidden"
    >
      {/* Left/Start Cluster: Project & Persistence */}
      <div className="flex items-center gap-2 min-w-0">
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          {saveState.status === 'saving' ? (
            <SpinnerGap weight="bold" className="w-3 h-3 animate-spin text-[#8CC63F]" />
          ) : (
            <HardDrive weight="regular" className="w-3 h-3 text-[#7C8596]" />
          )}
          {saveState.status === 'saving' ? (
            <span>{tr('Saving…', 'جارٍ الحفظ…')}</span>
          ) : saveState.status === 'error' ? (
            <span className="text-[#F87171]">{tr('Save error', 'تعذر الحفظ')}</span>
          ) : saveState.status === 'saved' && savedTimeText ? (
            <span className="inline-flex items-center gap-1">
              <span>{tr('Saved', 'محفوظ')}</span>
              <span aria-hidden="true" className="text-white/20">·</span>
              <span dir="ltr" className="font-mono tabular-nums text-[#A8B0BE]">
                {savedTimeText}
              </span>
            </span>
          ) : (
            <span>{tr('Local ready', 'جاهز محلياً')}</span>
          )}
        </span>

        {!isOnline && (
          <>
            <span className="text-white/[0.12]" aria-hidden="true">
              |
            </span>
            <span className="inline-flex items-center gap-1 text-[#D9A74A] whitespace-nowrap">
              <WifiSlash weight="regular" className="w-3 h-3" />
              <span>{tr('Offline', 'دون اتصال')}</span>
            </span>
          </>
        )}

        {activeProject && (
          <>
            <span className="hidden sm:inline text-white/[0.12]" aria-hidden="true">
              |
            </span>
            <span
              dir="ltr"
              className="hidden sm:inline font-mono tabular-nums text-[#A8B0BE] whitespace-nowrap"
            >
              {activeProject.metrics.unitsPerEm} UPM
            </span>
            <span className="hidden md:inline text-white/[0.12]" aria-hidden="true">
              |
            </span>
            <span className="hidden md:inline whitespace-nowrap">
              <span dir="ltr" className="font-mono tabular-nums text-[#DCE0E8] font-medium">
                {outlinedCount}/{activeProject.glyphs.length}
              </span>{' '}
              {tr('glyphs', 'حرف')}
            </span>
          </>
        )}

        {inWorkspace && workspaceStatus.glyphName && (
          <>
            <span className="hidden lg:inline text-white/[0.12]" aria-hidden="true">
              |
            </span>
            <span
              dir="ltr"
              className="hidden lg:inline font-mono text-[#ECEFF4] font-medium truncate max-w-[150px]"
            >
              {workspaceStatus.glyphName}
            </span>
            {workspaceStatus.contourCount !== null && workspaceStatus.nodeCount !== null && (
              <span
                dir="ltr"
                className="hidden xl:inline font-mono tabular-nums text-[#7C8596] whitespace-nowrap"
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
              className="hidden sm:inline-block min-w-[104px] text-center font-mono tabular-nums text-[#C7CDD8]"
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
                    className={`h-full px-1.5 rounded-[4px] inline-flex items-center gap-1 text-[10px] cursor-pointer transition-colors hover:bg-white/[0.06] ${
                      workspaceStatus.showGrid
                        ? 'text-[#DCE0E8] font-medium'
                        : 'text-[#6F7785] hover:text-[#B8BEC9]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        workspaceStatus.showGrid ? 'bg-[#8CC63F]/85' : 'bg-white/20'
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
                    className={`h-full px-1.5 rounded-[4px] inline-flex items-center gap-1 text-[10px] cursor-pointer transition-colors hover:bg-white/[0.06] ${
                      workspaceStatus.snapEnabled
                        ? 'text-[#DCE0E8] font-medium'
                        : 'text-[#6F7785] hover:text-[#B8BEC9]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        workspaceStatus.snapEnabled ? 'bg-[#8CC63F]/85' : 'bg-white/20'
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
                className="h-[18px] px-1.5 rounded-[4px] text-[10px] font-mono tabular-nums text-[#9AA2B1] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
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
            className="hidden md:inline-flex items-center gap-1 h-[18px] px-1.5 rounded-[4px] text-[10px] font-mono text-[#8E95A2] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <span>Ctrl+K</span>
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
            className="inline-flex items-center gap-1 h-[18px] px-1.5 rounded-[4px] text-[10px] font-mono text-[#8E95A2] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <Keyboard weight="regular" className="w-2.5 h-2.5 text-[#7C8596]" />
            <span>?</span>
          </button>
        )}

        {onOpenAbout && (
          <button
            type="button"
            data-testid="status-bar-version-btn"
            onClick={onOpenAbout}
            title={tr('About MAHARIF & Release Notes', 'حول محارف وملاحظات الإصدار')}
            dir="ltr"
            className="hidden sm:inline-flex items-center h-[18px] px-1.5 rounded-[4px] text-[10px] font-mono tabular-nums text-[#7C8596] hover:text-[#ECEFF4] hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            {APP_RELEASE_INFO.releaseTag}
          </button>
        )}
      </div>
    </footer>
  );
}
