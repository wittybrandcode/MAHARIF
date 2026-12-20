import { useMemo, useState } from 'react';
import { ArrowsOutLineHorizontal, CaretRight, Plus } from '@phosphor-icons/react';
import type { EditableGlyphGraph } from '../../../domain/nodeToolEngine';
import type { FontProject, LiveSpineStroke, SpineWidthStop } from '../../../domain/types';
import {
  cloneLiveSpineStroke,
  evaluateSpineProfileAt,
  normalizeWidthStops,
  type SpinePresetId,
} from '../../../domain/vector/liveSpineEngine';
import type { ProjectLiveSpineStylePatch } from '../../../domain/vector/liveSpineSync';
import { useUiLocale } from '../../../i18n/uiLocale';
import type { ActiveTool } from '../workspaceTypes';
import { LiveSpineTerminalControls } from './LiveSpineTerminalControls';
import {
  SpineEmptyGuideCard,
  SpineProjectWeightScalerCard,
} from './liveSpineSection/SpineProjectWeightScalerCard';
import { SpineQalamControls } from './liveSpineSection/SpineQalamControls';
import { SpineSyncAndActionsPanel } from './liveSpineSection/SpineSyncAndActionsPanel';
import { SpineWidthProfileEditor } from './liveSpineSection/SpineWidthProfileEditor';

interface LiveSpineInspectorSectionProps {
  project: FontProject;
  effectiveTool: ActiveTool;
  editableGraph: EditableGlyphGraph | null;
  fontLiveSpines: LiveSpineStroke[];
  selectedSpineId: string | null;
  selectedWidthStopId: string | null;
  onSelectSpineId: (id: string | null) => void;
  onSelectWidthStopId: (id: string | null) => void;
  onSelectWidthTool: () => void;
  onStartDrawLiveSpine?: () => void;
  onContinueLiveSpine?: (spineId: string) => void;
  onUpdateLiveSpine: (updatedSpine: LiveSpineStroke) => void;
  onApplySpinePreset: (spineId: string, presetId: SpinePresetId) => void;
  onFlipSpineProfile: (spineId: string) => void;
  onBakeLiveSpine: (spineId: string) => void;
  onDeleteLiveSpine: (spineId: string) => void;
  onConvertOpenContourToLiveSpine: (contourId: string) => void;
  onScaleProjectLiveSpinesWeight?: (
    multiplier: number,
  ) => { updatedGlyphCount: number; updatedSpineCount: number } | null;
  onSyncProjectQalamStyle?: (
    stylePatch: ProjectLiveSpineStylePatch,
  ) => { updatedGlyphCount: number; updatedSpineCount: number } | null;
}

export function LiveSpineInspectorSection({
  project,
  effectiveTool,
  editableGraph,
  fontLiveSpines,
  selectedSpineId,
  selectedWidthStopId,
  onSelectSpineId,
  onSelectWidthStopId,
  onSelectWidthTool,
  onStartDrawLiveSpine,
  onContinueLiveSpine,
  onUpdateLiveSpine,
  onApplySpinePreset,
  onFlipSpineProfile,
  onBakeLiveSpine,
  onDeleteLiveSpine,
  onConvertOpenContourToLiveSpine,
  onScaleProjectLiveSpinesWeight,
  onSyncProjectQalamStyle,
}: LiveSpineInspectorSectionProps) {
  const { locale, tr } = useUiLocale();
  const [open, setOpen] = useState(true);
  const [activeTerminalTab, setActiveTerminalTab] = useState<'start' | 'end'>('start');

  const openManualContours = useMemo(() => {
    if (!editableGraph) return [];
    return editableGraph.contours.filter(
      (c) => !c.closed && !c.layerMeta?.sourceSpineId && c.nodes.length >= 2,
    );
  }, [editableGraph]);

  const projectSpineStats = useMemo(() => {
    let glyphCount = 0;
    let spineCount = 0;
    for (const g of project.glyphs) {
      const count = g.asset?.liveSpines?.length ?? 0;
      if (count > 0) {
        glyphCount += 1;
        spineCount += count;
      }
    }
    return { glyphCount, spineCount };
  }, [project.glyphs]);

  const activeSpine = useMemo(() => {
    if (fontLiveSpines.length === 0) return null;
    return fontLiveSpines.find((s) => s.id === selectedSpineId) ?? fontLiveSpines[0];
  }, [fontLiveSpines, selectedSpineId]);

  const activeStop = useMemo(() => {
    if (!activeSpine) return null;
    return (
      activeSpine.widthStops.find((st) => st.id === selectedWidthStopId) ??
      activeSpine.widthStops[0] ??
      null
    );
  }, [activeSpine, selectedWidthStopId]);

  const shouldRender =
    effectiveTool === 'width' ||
    effectiveTool === 'pen' ||
    effectiveTool === 'calligraphy' ||
    fontLiveSpines.length > 0 ||
    openManualContours.length > 0 ||
    projectSpineStats.spineCount > 0;

  if (!shouldRender) return null;

  const patchActiveSpine = (updater: (draft: LiveSpineStroke) => void) => {
    if (!activeSpine) return;
    const next = cloneLiveSpineStroke(activeSpine);
    updater(next);
    onUpdateLiveSpine(next);
  };

  const patchActiveStop = (stopId: string, patch: Partial<SpineWidthStop>) => {
    patchActiveSpine((draft) => {
      draft.widthStops = normalizeWidthStops(
        draft.widthStops.map((st) => (st.id === stopId ? { ...st, ...patch } : st)),
      );
    });
  };

  const handleAddMidStop = () => {
    if (!activeSpine) return;
    const u = 0.5;
    const prof = evaluateSpineProfileAt(activeSpine, u);
    const id = `stop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    patchActiveSpine((draft) => {
      draft.widthStops = normalizeWidthStops([
        ...draft.widthStops,
        {
          id,
          position: u,
          widthLeft: Math.round(prof.widthLeft * 10) / 10,
          widthRight: Math.round(prof.widthRight * 10) / 10,
        },
      ]);
    });
    onSelectWidthStopId(id);
  };

  return (
    <div
      data-testid="live-spine-inspector-section"
      className="space-y-2.5 pb-3.5 border-b border-white/[0.07]"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          data-testid="live-spine-section-toggle"
          onClick={() => setOpen((prev) => !prev)}
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-primary hover:text-white cursor-pointer"
        >
          <CaretRight
            weight="bold"
            className={`w-3 h-3 text-ink-subtle transition-transform ${
              open ? 'rotate-90' : locale === 'ar' ? 'rotate-180' : ''
            }`}
          />
          <span>{tr('Live Variable Spine', 'السبلاين الحي المتغير')}</span>
        </button>
        <div className="flex items-center gap-1">
          {fontLiveSpines.length > 0 && (
            <span
              dir="ltr"
              className="px-1.5 py-0.5 rounded-none bg-white/[0.06] border border-white/[0.08] font-mono text-[9.5px] text-ink-secondary tabular-nums"
            >
              {fontLiveSpines.length}
            </span>
          )}
          {effectiveTool !== 'width' && fontLiveSpines.length > 0 && (
            <button
              type="button"
              data-testid="live-spine-activate-width-tool"
              onClick={onSelectWidthTool}
              title={tr('Switch to Width Tool (W)', 'تفعيل أداة السماكة (W)')}
              className="studio-btn px-1.5 py-0.5 text-[10px] inline-flex items-center gap-1 cursor-pointer"
            >
              <ArrowsOutLineHorizontal weight="bold" className="w-3 h-3 text-ink-secondary" />
              <span>W</span>
            </button>
          )}
        </div>
      </div>

      {open && (
        <div className="space-y-2.5">
          {fontLiveSpines.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              {fontLiveSpines.map((sp, idx) => {
                const isSel = activeSpine?.id === sp.id;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    data-testid={`live-spine-select-${idx}`}
                    onClick={() => {
                      onSelectSpineId(sp.id);
                      onSelectWidthStopId(sp.widthStops[0]?.id ?? null);
                    }}
                    className={`px-2 py-0.5 text-[10px] font-mono cursor-pointer ${
                      isSel ? 'studio-btn-active' : 'studio-btn'
                    }`}
                  >
                    {sp.name || `Spine ${idx + 1}`}
                  </button>
                );
              })}
              {onStartDrawLiveSpine && (
                <button
                  type="button"
                  data-testid="inspector-add-new-spine"
                  onClick={onStartDrawLiveSpine}
                  className="inline-flex items-center gap-0.5 px-2 py-0.5 text-[10px] studio-btn cursor-pointer"
                >
                  <Plus weight="bold" className="w-2.5 h-2.5 text-ink-secondary" />
                  <span>{tr('New', 'جديد')}</span>
                </button>
              )}
            </div>
          )}

          {activeSpine ? (
            <div className="space-y-2.5 p-2.5 bg-surface-base border border-white/[0.07] rounded-none">
              <SpineQalamControls
                activeSpine={activeSpine}
                onContinueLiveSpine={onContinueLiveSpine}
                onPatchActiveSpine={patchActiveSpine}
              />

              {!activeSpine.closed && (
                <LiveSpineTerminalControls
                  activeSpine={activeSpine}
                  activeTerminalTab={activeTerminalTab}
                  onSelectTerminalTab={setActiveTerminalTab}
                  onPatchActiveSpine={patchActiveSpine}
                />
              )}

              <SpineWidthProfileEditor
                activeSpine={activeSpine}
                activeStop={activeStop}
                onSelectWidthStopId={onSelectWidthStopId}
                onAddMidStop={handleAddMidStop}
                onPatchActiveStop={patchActiveStop}
                onApplySpinePreset={onApplySpinePreset}
              />

              <SpineSyncAndActionsPanel
                activeSpine={activeSpine}
                projectSpineStats={projectSpineStats}
                onFlipSpineProfile={onFlipSpineProfile}
                onBakeLiveSpine={onBakeLiveSpine}
                onDeleteLiveSpine={onDeleteLiveSpine}
                onSyncProjectQalamStyle={onSyncProjectQalamStyle}
              />
            </div>
          ) : (
            <SpineEmptyGuideCard onStartDrawLiveSpine={onStartDrawLiveSpine} />
          )}

          <SpineProjectWeightScalerCard
            firstOpenContourId={openManualContours[0]?.id ?? null}
            projectSpineStats={projectSpineStats}
            onConvertOpenContourToLiveSpine={onConvertOpenContourToLiveSpine}
            onScaleProjectLiveSpinesWeight={onScaleProjectLiveSpinesWeight}
          />
        </div>
      )}
    </div>
  );
}
