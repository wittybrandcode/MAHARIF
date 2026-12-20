import { useMemo } from 'react';
import {
  ArrowsClockwise,
  CheckCircle,
  Eye,
  EyeSlash,
  SlidersHorizontal,
  WarningCircle,
} from '@phosphor-icons/react';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../../domain/componentResolver';
import type { FontProject, GlyphDefinition } from '../../domain/types';
import { checkGlyphMasterCompatibility } from '../../domain/variable/masterCompatibility';
import { resolveMasterGlyphOutline } from '../../domain/variable/spineMasterGenerator';
import { getDefaultMaster } from '../../domain/variable/variableDesignSpace';
import type { FontMaster } from '../../domain/variable/variableTypes';
import { useUiLocale } from '../../i18n/uiLocale';

export interface ActiveMasterCanvasPreview {
  master: FontMaster;
  isDefault: boolean;
  normalizedPathData: string[];
  advanceWidth: number;
  anchors: Array<{ id: string; name: string; x: number; y: number; anchorClass: string }>;
  showDefaultGhost: boolean;
}

interface MasterSwitcherStripProps {
  project: FontProject;
  glyph: GlyphDefinition;
  showMasterOverlay: boolean;
  onToggleMasterOverlay: () => void;
  onSelectMaster: (masterId: string) => void;
  onSyncMasters: () => void;
}

export function useActiveMasterPreview(
  project: FontProject,
  glyph: GlyphDefinition | null,
  showMasterOverlay: boolean,
): {
  activeMaster: FontMaster | null;
  overlay: ActiveMasterCanvasPreview | null;
  compatibilityStatus: 'compatible' | 'mismatch' | 'static' | null;
  compatibilityDetail: string | null;
} {
  const vf = project.variableFont;
  const glyphsById = useMemo(() => buildGlyphLookupMap(project.glyphs), [project.glyphs]);

  return useMemo(() => {
    if (!vf || !vf.enabled || vf.masters.length === 0 || !glyph) {
      return {
        activeMaster: null,
        overlay: null,
        compatibilityStatus: null,
        compatibilityDetail: null,
      };
    }

    const defaultMaster = getDefaultMaster(vf) ?? vf.masters[0];
    const activeMaster =
      vf.masters.find((m) => m.id === vf.activeMasterId) ?? defaultMaster;

    const hasArt = glyphHasResolvedArtwork(glyph, glyphsById);
    if (!hasArt) {
      return {
        activeMaster,
        overlay: null,
        compatibilityStatus: 'static',
        compatibilityDetail: null,
      };
    }

    const resolvedByMaster = vf.masters.map((m) => ({
      master: m,
      resolved: resolveMasterGlyphOutline(project, m, glyph, glyphsById),
    }));

    const hasSecondaryLayer = vf.masters.some(
      (m) => !m.isDefault && Boolean(m.glyphLayers[glyph.id]),
    );

    const compat = checkGlyphMasterCompatibility(
      resolvedByMaster.map((entry) => ({
        masterId: entry.master.id,
        normalizedPathData: entry.resolved.normalizedPathData,
      })),
      defaultMaster.id,
    );

    const compatibilityStatus: 'compatible' | 'mismatch' | 'static' = !hasSecondaryLayer
      ? 'static'
      : compat.compatible
        ? 'compatible'
        : 'mismatch';
    const compatibilityDetail = compat.issues[0]?.message ?? null;

    const activeResolved =
      resolvedByMaster.find((r) => r.master.id === activeMaster.id)?.resolved ?? null;

    const overlay: ActiveMasterCanvasPreview | null =
      activeResolved && (!activeMaster.isDefault || showMasterOverlay)
        ? {
            master: activeMaster,
            isDefault: activeMaster.isDefault,
            normalizedPathData: activeResolved.normalizedPathData,
            advanceWidth: activeResolved.advanceWidth,
            anchors: activeResolved.anchors,
            showDefaultGhost: showMasterOverlay,
          }
        : null;

    return {
      activeMaster,
      overlay,
      compatibilityStatus,
      compatibilityDetail,
    };
  }, [glyph, glyphsById, project, showMasterOverlay, vf]);
}

export function MasterSwitcherStrip({
  project,
  glyph,
  showMasterOverlay,
  onToggleMasterOverlay,
  onSelectMaster,
  onSyncMasters,
}: MasterSwitcherStripProps) {
  const { locale, tr } = useUiLocale();
  const vf = project.variableFont;
  const { activeMaster, compatibilityStatus, compatibilityDetail } = useActiveMasterPreview(
    project,
    glyph,
    showMasterOverlay,
  );

  if (!vf || !vf.enabled || vf.masters.length === 0 || !activeMaster) {
    return null;
  }

  const axesTagSummary = vf.axes.map((a) => a.tag).join(' · ');

  const isDenseMultiAxis = vf.masters.length > 6;

  return (
    <div
      data-testid="workspace-master-switcher-strip"
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className="shrink-0 h-[32px] px-3 bg-surface-well border-b border-white/[0.07] flex items-center justify-between gap-2.5 overflow-hidden select-none"
    >
      {/* Master selector segmented controls */}
      <div className="flex items-center gap-2 flex-1 min-w-0">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-ink-secondary whitespace-nowrap shrink-0">
          <SlidersHorizontal weight="regular" className="w-3.5 h-3.5 text-ink-subtle" />
          <span>{tr('Masters', 'الماسترز')}</span>
          {axesTagSummary && (
            <span dir="ltr" className="font-mono text-[10px] text-ink-dim">
              ({axesTagSummary})
            </span>
          )}
        </span>

        <div className="flex-1 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div
            role="group"
            aria-label={tr('Variable font masters', 'ماسترز الخط المتغير')}
            className="inline-flex items-center bg-surface-input border border-white/[0.07] rounded-none p-[2px] gap-[2px] w-max"
          >
            {vf.masters.map((master) => {
              const isSelected = master.id === activeMaster.id;
              const compactCoordText = vf.axes
                .map((axis) => Math.round(master.location[axis.tag] ?? axis.defaultValue))
                .join('/');
              const fullCoordTitle = vf.axes
                .map(
                  (axis) =>
                    `${axis.tag} ${Math.round(master.location[axis.tag] ?? axis.defaultValue)}`,
                )
                .join(' · ');
              return (
                <button
                  key={master.id}
                  type="button"
                  data-testid={`workspace-master-btn-${master.id}`}
                  title={fullCoordTitle}
                  aria-pressed={isSelected}
                  onClick={() => onSelectMaster(master.id)}
                  className={`h-[22px] rounded-none ${isDenseMultiAxis ? 'px-1.5 gap-1' : 'px-2 gap-1.5'} text-[11px] font-medium whitespace-nowrap shrink-0 transition-all duration-150 cursor-pointer inline-flex items-center ${
                    isSelected
                      ? 'bg-accent-primary/[0.16] text-[#F2F8EA] font-semibold ring-1 ring-inset ring-accent-primary/45'
                      : 'text-ink-secondary hover:bg-white/[0.06] hover:text-[#F3F5F8]'
                  }`}
                >
                  <span>{locale === 'ar' ? master.nameAr : master.nameEn}</span>
                  {compactCoordText && (
                    <span
                      dir="ltr"
                      className={`font-mono tabular-nums text-[10px] ${
                        isSelected ? 'text-accent-soft' : 'text-ink-dim'
                      }`}
                    >
                      {compactCoordText}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right zone: Compatibility status + Ghost overlay toggle + Sync */}
      <div className="flex items-center gap-1.5 shrink-0 ps-2.5 border-s border-white/[0.07] bg-surface-well">
        {compatibilityStatus && (
          <span
            data-testid="workspace-master-compat-status"
            title={compatibilityDetail ?? undefined}
            className={`inline-flex items-center gap-1 text-[11px] whitespace-nowrap shrink-0 pe-1 ${
              compatibilityStatus === 'compatible'
                ? 'text-ink-secondary'
                : compatibilityStatus === 'mismatch'
                  ? 'text-status-warn'
                  : 'text-ink-muted'
            }`}
          >
            {compatibilityStatus === 'compatible' ? (
              <CheckCircle weight="fill" className="w-3.5 h-3.5 shrink-0 text-accent-primary" />
            ) : (
              <WarningCircle weight="fill" className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
              {compatibilityStatus === 'compatible'
                ? tr('Topology compatible', 'طوبولوجيا متوافقة')
                : compatibilityStatus === 'mismatch'
                  ? tr('Topology mismatch', 'اختلاف طوبولوجي')
                  : tr('Static fallback', 'ثابت')}
            </span>
          </span>
        )}

        <button
          type="button"
          data-testid="workspace-master-ghost-toggle"
          aria-pressed={showMasterOverlay}
          onClick={onToggleMasterOverlay}
          className={`h-[22px] px-2 rounded-none text-[11px] font-medium border whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            showMasterOverlay
              ? 'border-accent-primary/45 bg-accent-primary/[0.14] text-[#EDF7E1]'
              : 'border-white/[0.09] bg-surface-panel text-[#C8CDD7] hover:bg-surface-raised hover:border-white/[0.16] hover:text-white'
          }`}
        >
          {showMasterOverlay ? (
            <Eye weight="fill" className="w-3.5 h-3.5 text-accent-primary" />
          ) : (
            <EyeSlash className="w-3.5 h-3.5 text-ink-muted" />
          )}
          <span>{tr('Master Ghost', 'شبح الماستر')}</span>
        </button>

        <button
          type="button"
          data-testid="workspace-master-sync-btn"
          onClick={onSyncMasters}
          className="h-[22px] px-2 rounded-none text-[11px] font-medium border border-white/[0.09] bg-surface-panel hover:bg-surface-raised hover:border-white/[0.16] text-ink-primary hover:text-white whitespace-nowrap shrink-0 inline-flex items-center gap-1 cursor-pointer transition-colors"
        >
          <ArrowsClockwise className="w-3 h-3 text-ink-secondary" />
          <span>{tr('Sync Masters', 'مزامنة')}</span>
        </button>
      </div>
    </div>
  );
}
