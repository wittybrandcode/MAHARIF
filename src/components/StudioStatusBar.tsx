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
      className="h-[26px] shrink-0 bg-[#202328] border-t border-[#434853] px-2.5 flex items-center justify-between gap-3 text-[11px] text-[#B8BEC9] select-none overflow-hidden"
    >
      {/* Left/Start Cluster: Project & Persistence */}
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          {saveState.status === 'saving' ? (
            <SpinnerGap weight="bold" className="w-3 h-3 animate-spin text-[#8CC63F]" />
          ) : (
            <HardDrive weight="fill" className="w-3.5 h-3.5 text-[#8CC63F]" />
          )}
          {saveState.status === 'saving' ? (
            <span>{tr('Saving…', 'جارٍ الحفظ…')}</span>
          ) : saveState.status === 'error' ? (
            <span>{tr('Save error', 'تعذر الحفظ')}</span>
          ) : saveState.status === 'saved' && savedTimeText ? (
            <span className="inline-flex items-center gap-1">
              <span>{tr('Saved', 'محفوظ')}</span>
              <span aria-hidden="true">·</span>
              <span dir="ltr" className="font-mono tabular-nums">
                {savedTimeText}
              </span>
            </span>
          ) : (
            <span>{tr('Local ready', 'جاهز محلياً')}</span>
          )}
        </span>

        {!isOnline && (
          <>
            <span className="text-[#434853]" aria-hidden="true">
              |
            </span>
            <span className="inline-flex items-center gap-1 text-[#D9A74A] whitespace-nowrap">
              <WifiSlash weight="fill" className="w-3 h-3" />
              <span>{tr('Offline', 'دون اتصال')}</span>
            </span>
          </>
        )}

        {activeProject && (
          <>
            <span className="hidden sm:inline text-[#434853]" aria-hidden="true">
              |
            </span>
            <span
              dir="ltr"
              className="hidden sm:inline font-mono tabular-nums text-[#DCE0E8] whitespace-nowrap"
            >
              {activeProject.metrics.unitsPerEm} UPM
            </span>
            <span className="hidden md:inline text-[#434853]" aria-hidden="true">
              |
            </span>
            <span className="hidden md:inline whitespace-nowrap">
              <span dir="ltr" className="font-mono tabular-nums text-[#8CC63F] font-semibold">
                {outlinedCount}/{activeProject.glyphs.length}
              </span>{' '}
              {tr('glyphs', 'حرف')}
            </span>
          </>
        )}

        {inWorkspace && workspaceStatus.glyphName && (
          <>
            <span className="hidden lg:inline text-[#434853]" aria-hidden="true">
              |
            </span>
            <span
              dir="ltr"
              className="hidden lg:inline font-mono text-[#DCE0E8] font-semibold truncate max-w-[160px]"
            >
              {workspaceStatus.glyphName}
            </span>
            {workspaceStatus.contourCount !== null && workspaceStatus.nodeCount !== null && (
              <span
                dir="ltr"
                className="hidden xl:inline font-mono tabular-nums text-[#8E95A2] whitespace-nowrap"
              >
                {workspaceStatus.contourCount}c · {workspaceStatus.nodeCount}n ·{' '}
                {workspaceStatus.anchorCount ?? 0}a
              </span>
            )}
          </>
        )}
      </div>

      {/* Right/End Cluster: Live Canvas Telemetry & Quick Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        {inWorkspace && (
          <>
            <span
              dir="ltr"
              data-testid="status-bar-coords"
              className="hidden sm:inline-block min-w-[110px] text-center font-mono tabular-nums text-[#DCE0E8]"
            >
              {workspaceStatus.cursorPos
                ? `X ${Math.round(workspaceStatus.cursorPos.x)}  Y ${Math.round(workspaceStatus.cursorPos.y)}`
                : 'X —  Y —'}
            </span>

            {workspaceStatus.onToggleGrid && (
              <button
                type="button"
                onClick={workspaceStatus.onToggleGrid}
                aria-pressed={Boolean(workspaceStatus.showGrid)}
                className={`h-[20px] px-2 inline-flex items-center gap-1 rounded-none border cursor-pointer transition-colors ${
                  workspaceStatus.showGrid
                    ? 'bg-[#8CC63F] border-[#B5E472] text-[#0E1706] font-bold'
                    : 'bg-[#2C3038] border-[#434853] text-[#B8BEC9] hover:text-white'
                }`}
              >
                <GridFour weight="fill" className="w-3 h-3" />
                <span>{tr('Grid', 'شبكة')}</span>
              </button>
            )}

            {workspaceStatus.onToggleSnap && (
              <button
                type="button"
                onClick={workspaceStatus.onToggleSnap}
                aria-pressed={Boolean(workspaceStatus.snapEnabled)}
                className={`h-[20px] px-2 inline-flex items-center gap-1 rounded-none border cursor-pointer transition-colors ${
                  workspaceStatus.snapEnabled
                    ? 'bg-[#8CC63F] border-[#B5E472] text-[#0E1706] font-bold'
                    : 'bg-[#2C3038] border-[#434853] text-[#B8BEC9] hover:text-white'
                }`}
              >
                <Magnet weight="fill" className="w-3 h-3" />
                <span>{tr('Snap', 'التقاط')}</span>
              </button>
            )}

            {workspaceStatus.zoomPercent !== null && (
              <button
                type="button"
                onClick={workspaceStatus.onFitGlyph}
                title={tr('Fit glyph in viewport (0)', 'ملاءمة الحرف في اللوحة (0)')}
                dir="ltr"
                className="h-[20px] px-2 studio-btn text-[11px] font-mono tabular-nums cursor-pointer"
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
            className="hidden md:inline-flex items-center gap-1 h-[20px] px-2 studio-btn font-mono cursor-pointer"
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
            className="inline-flex items-center gap-1 h-[20px] px-1.5 studio-btn font-mono cursor-pointer"
          >
            <Keyboard weight="fill" className="w-3 h-3 text-[#8CC63F]" />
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
            className="hidden sm:inline-flex items-center h-[20px] px-1.5 text-[10px] font-mono tabular-nums text-[#8E95A2] hover:text-[#8CC63F] transition-colors cursor-pointer"
          >
            {APP_RELEASE_INFO.releaseTag}
          </button>
        )}
      </div>
    </footer>
  );
}
