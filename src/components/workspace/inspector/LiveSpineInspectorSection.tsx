import { useEffect, useMemo, useState } from 'react';
import {
  ArrowsLeftRight,
  ArrowsOutLineHorizontal,
  CaretRight,
  Check,
  Eye,
  EyeSlash,
  Flame,
  Lock,
  LockOpen,
  MagicWand,
  PenNib,
  Plus,
  SlidersHorizontal,
  Trash,
} from '@phosphor-icons/react';
import type { EditableGlyphGraph } from '../../../domain/nodeToolEngine';
import type {
  FontProject,
  LiveSpineStroke,
  SpineWidthMode,
  SpineWidthStop,
} from '../../../domain/types';
import {
  cloneLiveSpineStroke,
  evaluateSpineProfileAt,
  normalizeWidthStops,
  SPINE_WIDTH_PROFILE_PRESETS,
  type SpinePresetId,
} from '../../../domain/vector/liveSpineEngine';
import type { ProjectLiveSpineStylePatch } from '../../../domain/vector/liveSpineSync';
import { useUiLocale } from '../../../i18n/uiLocale';
import { StudioNumberInput } from '../../ui/StudioNumberInput';
import type { ActiveTool } from '../workspaceTypes';
import { LiveSpineTerminalControls } from './LiveSpineTerminalControls';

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
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [scalerOpen, setScalerOpen] = useState(false);
  const [weightMultiplier, setWeightMultiplier] = useState('1.15');
  const [confirmBakeSpineId, setConfirmBakeSpineId] = useState<string | null>(null);
  const [activeTerminalTab, setActiveTerminalTab] = useState<'start' | 'end'>('start');
  const [qalamSyncOpen, setQalamSyncOpen] = useState(false);
  const [syncAngle, setSyncAngle] = useState(true);
  const [syncContrast, setSyncContrast] = useState(true);
  const [syncCaps, setSyncCaps] = useState(true);
  const [syncWidthScale, setSyncWidthScale] = useState<number>(1);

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

  useEffect(() => {
    setConfirmBakeSpineId(null);
  }, [activeSpine?.id]);

  const shouldRender =
    effectiveTool === 'width' ||
    effectiveTool === 'pen' ||
    effectiveTool === 'calligraphy' ||
    fontLiveSpines.length > 0 ||
    openManualContours.length > 0 ||
    projectSpineStats.spineCount > 0;

  // Build SVG width profile curve chart points
  const profileChart = useMemo(() => {
    if (!activeSpine) return null;
    const W = 240;
    const H = 68;
    const padX = 10;
    const midY = H / 2;
    const steps = 44;
    const samples: Array<{ u: number; wL: number; wR: number }> = [];
    let maxHalf = Math.max(20, activeSpine.baseWidth * 0.55);
    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      const p = evaluateSpineProfileAt(activeSpine, u);
      samples.push({ u, wL: p.widthLeft, wR: p.widthRight });
      if (p.widthLeft > maxHalf) maxHalf = p.widthLeft;
      if (p.widthRight > maxHalf) maxHalf = p.widthRight;
    }
    const maxDrawY = H / 2 - 8;
    const toX = (u: number) => padX + u * (W - padX * 2);
    const toTopY = (wL: number) => midY - (wL / maxHalf) * maxDrawY;
    const toBotY = (wR: number) => midY + (wR / maxHalf) * maxDrawY;

    const topPts = samples.map((s) => `${toX(s.u).toFixed(1)},${toTopY(s.wL).toFixed(1)}`);
    const botPts = [...samples]
      .reverse()
      .map((s) => `${toX(s.u).toFixed(1)},${toBotY(s.wR).toFixed(1)}`);
    const areaPath = `M ${topPts[0]} L ${topPts.slice(1).join(' L ')} L ${botPts.join(' L ')} Z`;
    const topLine = `M ${topPts.join(' L ')}`;
    const botLine = `M ${samples
      .map((s) => `${toX(s.u).toFixed(1)},${toBotY(s.wR).toFixed(1)}`)
      .join(' L ')}`;

    const stopDots = activeSpine.widthStops.map((st) => ({
      stop: st,
      cx: toX(st.position),
      topY: toTopY(st.widthLeft),
      botY: toBotY(st.widthRight),
    }));

    return { W, H, midY, padX, areaPath, topLine, botLine, stopDots };
  }, [activeSpine]);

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

  const handleApplyWeightScale = () => {
    if (!onScaleProjectLiveSpinesWeight) return;
    const parsed = Number(weightMultiplier);
    if (!Number.isFinite(parsed) || parsed < 0.2 || parsed > 4) return;
    onScaleProjectLiveSpinesWeight(parsed);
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
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#ECEFF4] hover:text-white cursor-pointer"
        >
          <CaretRight
            weight="bold"
            className={`w-3 h-3 text-[#7C8596] transition-transform ${
              open ? 'rotate-90' : locale === 'ar' ? 'rotate-180' : ''
            }`}
          />
          <span>{tr('Live Variable Spine', 'السبلاين الحي المتغير')}</span>
        </button>
        <div className="flex items-center gap-1">
          {fontLiveSpines.length > 0 && (
            <span
              dir="ltr"
              className="px-1.5 py-0.5 rounded-[4px] bg-white/[0.06] border border-white/[0.08] font-mono text-[9.5px] text-[#C7CDD8] tabular-nums"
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
              <ArrowsOutLineHorizontal weight="bold" className="w-3 h-3 text-[#9AA2B1]" />
              <span>W</span>
            </button>
          )}
        </div>
      </div>

      {open && (
        <div className="space-y-2.5">
          {/* Spine list selector + New Spine CTA */}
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
                  <Plus weight="bold" className="w-2.5 h-2.5 text-[#9AA2B1]" />
                  <span>{tr('New', 'جديد')}</span>
                </button>
              )}
            </div>
          )}

          {activeSpine ? (
            <div className="space-y-2.5 p-2.5 bg-[#14171D] border border-white/[0.07] rounded-[8px]">
              {/* Non-destructive status badge + Continue Spine button */}
              <div className="flex items-center justify-between gap-1.5 pb-2 border-b border-white/[0.06]">
                <span
                  data-testid="live-spine-non-destructive-badge"
                  className="inline-flex items-center gap-1.5 text-[10px] font-medium text-[#9AA2B1]"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#8CC63F] shrink-0" />
                  <span>
                    {tr('Live · Auto-expands on Export', 'حي · يُصدَّر تلقائياً بدون Bake')}
                  </span>
                </span>
                {!activeSpine.closed && onContinueLiveSpine && (
                  <button
                    type="button"
                    data-testid="live-spine-continue"
                    onClick={() => onContinueLiveSpine(activeSpine.id)}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 studio-chip text-[9.5px] font-medium text-[#C7CDD8] hover:text-white cursor-pointer shrink-0"
                  >
                    <PenNib weight="regular" className="w-2.5 h-2.5 text-[#9AA2B1]" />
                    <span>{tr('Continue', 'متابعة')}</span>
                  </button>
                )}
              </div>

              {/* Mode toggle + visibility / lock */}
              <div className="flex items-center justify-between gap-1.5">
                <div className="studio-segmented flex flex-1 h-6 p-[2px] gap-[2px]">
                  {(
                    [
                      ['perpendicular', tr('Geometric', 'هندسي')],
                      ['calligraphic', tr('Qalam', 'قلم خطي')],
                    ] as Array<[SpineWidthMode, string]>
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      data-testid={`live-spine-mode-${mode}`}
                      aria-pressed={activeSpine.mode === mode}
                      onClick={() =>
                        patchActiveSpine((draft) => {
                          draft.mode = mode;
                        })
                      }
                      className={`flex-1 h-full rounded-[3px] text-[10.5px] cursor-pointer transition-colors ${
                        activeSpine.mode === mode
                          ? 'bg-[#252B36] text-[#F5F7FA] font-semibold'
                          : 'bg-transparent text-[#8E95A2] font-medium hover:text-white hover:bg-white/[0.04]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="studio-segmented h-6 p-[2px] gap-[1px] shrink-0">
                  <button
                    type="button"
                    aria-label={tr('Toggle spine visibility', 'إظهار/إخفاء السبلاين')}
                    onClick={() =>
                      patchActiveSpine((draft) => {
                        draft.visible = !draft.visible;
                      })
                    }
                    className="w-6 h-full rounded-[3px] flex items-center justify-center bg-transparent text-[#9AA2B1] hover:text-white hover:bg-white/[0.06] cursor-pointer"
                  >
                    {activeSpine.visible ? (
                      <Eye weight="fill" className="w-3.5 h-3.5 text-[#8CC63F]" />
                    ) : (
                      <EyeSlash weight="regular" className="w-3.5 h-3.5 text-[#6F7785]" />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label={tr('Toggle spine lock', 'قفل/فتح السبلاين')}
                    onClick={() =>
                      patchActiveSpine((draft) => {
                        draft.locked = !draft.locked;
                      })
                    }
                    className="w-6 h-full rounded-[3px] flex items-center justify-center bg-transparent text-[#9AA2B1] hover:text-white hover:bg-white/[0.06] cursor-pointer"
                  >
                    {activeSpine.locked ? (
                      <Lock weight="fill" className="w-3.5 h-3.5 text-[#F59E0B]" />
                    ) : (
                      <LockOpen weight="regular" className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Base Width / Angle / Contrast */}
              <div className="grid grid-cols-3 gap-1.5">
                <div className="space-y-0.5">
                  <span className="block text-[9.5px] text-[#8E95A2]">
                    {tr('Base W', 'العرض')}
                  </span>
                  <StudioNumberInput
                    size="2xs"
                    data-testid="live-spine-base-width"
                    aria-label={tr('Base Width', 'العرض الأساسي')}
                    min={4}
                    max={400}
                    step={2}
                    unit="u"
                    value={Math.round(activeSpine.baseWidth)}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (!Number.isFinite(v) || v < 2) return;
                      const clamped = Math.max(4, Math.min(400, v));
                      const ratio = activeSpine.baseWidth > 0 ? clamped / activeSpine.baseWidth : 1;
                      patchActiveSpine((draft) => {
                        draft.baseWidth = clamped;
                        draft.widthStops = draft.widthStops.map((st) => ({
                          ...st,
                          widthLeft: Math.round(st.widthLeft * ratio * 10) / 10,
                          widthRight: Math.round(st.widthRight * ratio * 10) / 10,
                        }));
                      });
                    }}
                  />
                </div>

                <div className="space-y-0.5">
                  <span className="block text-[9.5px] text-[#8E95A2]">
                    {tr('Angle °', 'الزاوية °')}
                  </span>
                  <StudioNumberInput
                    size="2xs"
                    data-testid="live-spine-angle"
                    aria-label={tr('Nib Angle', 'زاوية القلم')}
                    disabled={activeSpine.mode !== 'calligraphic'}
                    min={0}
                    max={180}
                    step={1}
                    unit="°"
                    value={Math.round(activeSpine.baseAngleDeg)}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (!Number.isFinite(v)) return;
                      patchActiveSpine((draft) => {
                        draft.baseAngleDeg = ((v % 180) + 180) % 180;
                      });
                    }}
                  />
                </div>

                <div className="space-y-0.5">
                  <span className="block text-[9.5px] text-[#8E95A2]">
                    {tr('Contrast %', 'التباين %')}
                  </span>
                  <StudioNumberInput
                    size="2xs"
                    data-testid="live-spine-contrast"
                    aria-label={tr('Contrast percent', 'نسبة التباين')}
                    disabled={activeSpine.mode !== 'calligraphic'}
                    min={5}
                    max={100}
                    step={5}
                    unit="%"
                    value={Math.round(activeSpine.baseContrast * 100)}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (!Number.isFinite(v)) return;
                      patchActiveSpine((draft) => {
                        draft.baseContrast = Math.max(0.05, Math.min(1, v / 100));
                      });
                    }}
                  />
                </div>
              </div>

              {/* Start & End Caps + Parametric Arabic Terminals */}
              {!activeSpine.closed && (
                <LiveSpineTerminalControls
                  activeSpine={activeSpine}
                  activeTerminalTab={activeTerminalTab}
                  onSelectTerminalTab={setActiveTerminalTab}
                  onPatchActiveSpine={patchActiveSpine}
                />
              )}

              {/* SVG Width Profile Curve Chart */}
              {profileChart && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[9.5px] text-[#8E95A2]">
                    <span>
                      {tr('Width Profile', 'منحنى السماكة')} ({activeSpine.widthStops.length}{' '}
                      {tr('stops', 'نقطة')})
                    </span>
                    <button
                      type="button"
                      data-testid="live-spine-add-stop"
                      onClick={handleAddMidStop}
                      className="inline-flex items-center gap-0.5 text-[#8CC63F] hover:text-white cursor-pointer"
                    >
                      <Plus weight="bold" className="w-2.5 h-2.5" />
                      <span>{tr('Add Stop', 'إضافة نقطة')}</span>
                    </button>
                  </div>
                  <svg
                    data-testid="live-spine-profile-chart"
                    viewBox={`0 0 ${profileChart.W} ${profileChart.H}`}
                    className="w-full h-[60px] bg-[#0F1115] border border-white/[0.07] rounded-[6px] block"
                  >
                    <line
                      x1={profileChart.padX}
                      y1={profileChart.midY}
                      x2={profileChart.W - profileChart.padX}
                      y2={profileChart.midY}
                      stroke="rgba(255, 255, 255, 0.16)"
                      strokeDasharray="3 3"
                    />
                    <path d={profileChart.areaPath} fill="#8CC63F" fillOpacity={0.14} />
                    <path d={profileChart.topLine} fill="none" stroke="#8CC63F" strokeWidth={1.4} />
                    <path d={profileChart.botLine} fill="none" stroke="#8CC63F" strokeWidth={1.4} />
                    {profileChart.stopDots.map(({ stop, cx, topY, botY }) => {
                      const isSel = activeStop?.id === stop.id;
                      return (
                        <g
                          key={stop.id}
                          className="cursor-pointer"
                          onClick={() => onSelectWidthStopId(stop.id)}
                        >
                          <line
                            x1={cx}
                            y1={topY}
                            x2={cx}
                            y2={botY}
                            stroke={isSel ? '#FFFFFF' : '#8CC63F'}
                            strokeWidth={isSel ? 1.4 : 1}
                            strokeOpacity={0.65}
                          />
                          <circle
                            cx={cx}
                            cy={topY}
                            r={isSel ? 3.5 : 2.5}
                            fill={isSel ? '#A8DF5C' : '#0F1115'}
                            stroke="#8CC63F"
                            strokeWidth={1.25}
                          />
                          <circle
                            cx={cx}
                            cy={botY}
                            r={isSel ? 3.5 : 2.5}
                            fill={isSel ? '#A8DF5C' : '#0F1115'}
                            stroke="#8CC63F"
                            strokeWidth={1.25}
                          />
                        </g>
                      );
                    })}
                  </svg>

                  {/* Selected Stop quick numeric editor */}
                  {activeStop && (
                    <div className="grid grid-cols-3 gap-1 pt-0.5">
                      <div className="space-y-0.5">
                        <span className="block text-[9px] text-[#8E95A2]">
                          {tr('Stop %', 'الموضع %')}
                        </span>
                        <StudioNumberInput
                          size="2xs"
                          min={0}
                          max={100}
                          step={1}
                          value={Math.round(activeStop.position * 100)}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (Number.isFinite(v)) {
                              patchActiveStop(activeStop.id, {
                                position: Math.max(0, Math.min(1, v / 100)),
                              });
                            }
                          }}
                        />
                      </div>
                      <div className="space-y-0.5">
                        <span className="block text-[9px] text-[#8E95A2]">
                          {tr('Left u', 'يسار u')}
                        </span>
                        <StudioNumberInput
                          size="2xs"
                          min={0}
                          max={400}
                          step={1}
                          value={Math.round(activeStop.widthLeft * 10) / 10}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (Number.isFinite(v)) {
                              patchActiveStop(activeStop.id, {
                                widthLeft: Math.max(0, Math.min(400, v)),
                              });
                            }
                          }}
                        />
                      </div>
                      <div className="space-y-0.5">
                        <span className="block text-[9px] text-[#8E95A2]">
                          {tr('Right u', 'يمين u')}
                        </span>
                        <StudioNumberInput
                          size="2xs"
                          min={0}
                          max={400}
                          step={1}
                          value={Math.round(activeStop.widthRight * 10) / 10}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (Number.isFinite(v)) {
                              patchActiveStop(activeStop.id, {
                                widthRight: Math.max(0, Math.min(400, v)),
                              });
                            }
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Built-in Presets (Progressive Disclosure) */}
              <div className="rounded-[6px] bg-[#111419] border border-white/[0.07] overflow-hidden">
                <button
                  type="button"
                  data-testid="live-spine-presets-toggle"
                  aria-expanded={presetsOpen}
                  onClick={() => setPresetsOpen((prev) => !prev)}
                  className="w-full px-2 py-1.5 flex items-center justify-between gap-2 text-[10px] font-medium text-[#C7CDD8] hover:text-white hover:bg-white/[0.03] transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <CaretRight
                      weight="bold"
                      className={`w-2.5 h-2.5 text-[#7C8596] transition-transform ${
                        presetsOpen ? 'rotate-90' : locale === 'ar' ? 'rotate-180' : ''
                      }`}
                    />
                    <span>{tr('Profile Presets', 'قوالب السماكة')}</span>
                  </span>
                  <span dir="ltr" className="text-[9.5px] font-mono text-[#7C8596] tabular-nums">
                    {SPINE_WIDTH_PROFILE_PRESETS.length}
                  </span>
                </button>
                {presetsOpen && (
                  <div className="px-2 pb-2 pt-1.5 border-t border-white/[0.06] grid grid-cols-2 gap-1">
                    {SPINE_WIDTH_PROFILE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        data-testid={`spine-preset-${preset.id}`}
                        onClick={() => onApplySpinePreset(activeSpine.id, preset.id)}
                        className="px-2 py-1 text-[10px] studio-chip text-start truncate cursor-pointer hover:text-white"
                      >
                        {locale === 'ar' ? preset.labelAr : preset.labelEn}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Action buttons */}
              <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="live-spine-flip"
                    onClick={() => onFlipSpineProfile(activeSpine.id)}
                    className="py-1 px-2 studio-btn inline-flex items-center justify-center gap-1 text-[10px] cursor-pointer"
                  >
                    <ArrowsLeftRight weight="bold" className="w-3 h-3" />
                    <span>{tr('Flip Profile', 'عكس البروفايل')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="live-spine-delete"
                    onClick={() => onDeleteLiveSpine(activeSpine.id)}
                    className="py-1 px-2 studio-btn-danger inline-flex items-center justify-center gap-1 text-[10px] cursor-pointer"
                  >
                    <Trash weight="regular" className="w-3 h-3" />
                    <span>{tr('Delete', 'حذف')}</span>
                  </button>
                </div>

                {onSyncProjectQalamStyle && projectSpineStats.spineCount > 0 && (
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      data-testid="live-spine-sync-qalam-global"
                      aria-expanded={qalamSyncOpen}
                      onClick={() => setQalamSyncOpen((prev) => !prev)}
                      title={tr(
                        'Selectively sync Qalam angle, contrast, caps, or relative width across every live spine in the font',
                        'توحيد انتقائي لزاوية القلم أو التباين أو النهايات أو السماكة النسبية عبر جميع حروف السبلاين الحي',
                      )}
                      className={`w-full py-1 px-2 inline-flex items-center justify-between gap-1.5 text-[10px] cursor-pointer ${
                        qalamSyncOpen
                          ? 'studio-btn-active'
                          : 'studio-btn-elevated text-[#DCE0E8] hover:text-white'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <PenNib weight="regular" className="w-3 h-3 text-[#9AA2B1]" />
                        <span>
                          {tr(
                            `Sync Qalam to All (${projectSpineStats.glyphCount}g)`,
                            `توحيد القلم لكل الحروف (${projectSpineStats.glyphCount})`,
                          )}
                        </span>
                      </span>
                      <CaretRight
                        weight="bold"
                        className={`w-2.5 h-2.5 text-[#7C8596] transition-transform ${
                          qalamSyncOpen ? 'rotate-90' : locale === 'ar' ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {qalamSyncOpen && (
                      <div
                        data-testid="live-spine-sync-qalam-panel"
                        className="p-2.5 bg-[#111419] border border-white/[0.07] rounded-[6px] space-y-2 text-[10px]"
                      >
                        <div className="grid grid-cols-3 gap-1">
                          <label className="inline-flex items-center gap-1 text-[#DCE0E8] cursor-pointer">
                            <input
                              type="checkbox"
                              data-testid="qalam-sync-angle-check"
                              checked={syncAngle}
                              onChange={(e) => setSyncAngle(e.target.checked)}
                              className="accent-[#8CC63F]"
                            />
                            <span>{tr('Angle', 'الزاوية')}</span>
                          </label>
                          <label className="inline-flex items-center gap-1 text-[#DCE0E8] cursor-pointer">
                            <input
                              type="checkbox"
                              data-testid="qalam-sync-contrast-check"
                              checked={syncContrast}
                              onChange={(e) => setSyncContrast(e.target.checked)}
                              className="accent-[#8CC63F]"
                            />
                            <span>{tr('Contrast', 'التباين')}</span>
                          </label>
                          <label className="inline-flex items-center gap-1 text-[#DCE0E8] cursor-pointer">
                            <input
                              type="checkbox"
                              data-testid="qalam-sync-caps-check"
                              checked={syncCaps}
                              onChange={(e) => setSyncCaps(e.target.checked)}
                              className="accent-[#8CC63F]"
                            />
                            <span>{tr('Caps', 'النهايات')}</span>
                          </label>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[9.5px] text-[#8E95A2]">
                            <span>{tr('Relative Width Scale', 'تعديل نسبي للسماكة')}</span>
                            <span dir="ltr" className="font-mono text-[#B5E472] tabular-nums">
                              {Math.round(syncWidthScale * 100)}%
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-1" dir="ltr">
                            {[
                              { label: '-10%', val: 0.9 },
                              { label: '100%', val: 1 },
                              { label: '+10%', val: 1.1 },
                              { label: '+20%', val: 1.2 },
                            ].map((opt) => (
                              <button
                                key={opt.label}
                                type="button"
                                data-testid={`qalam-sync-scale-${Math.round(opt.val * 100)}`}
                                onClick={() => setSyncWidthScale(opt.val)}
                                className={`py-0.5 text-[9.5px] font-mono cursor-pointer ${
                                  Math.abs(syncWidthScale - opt.val) < 1e-3
                                    ? 'studio-btn-active'
                                    : 'studio-chip text-[#A4ABB8] hover:text-white'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <button
                          type="button"
                          data-testid="live-spine-sync-qalam-apply"
                          disabled={
                            !syncAngle &&
                            !syncContrast &&
                            !syncCaps &&
                            Math.abs(syncWidthScale - 1) < 1e-4
                          }
                          onClick={() => {
                            const patch: ProjectLiveSpineStylePatch = {};
                            if (syncCaps) {
                              patch.mode = activeSpine.mode;
                              patch.startCap = activeSpine.startCap;
                              patch.endCap = activeSpine.endCap;
                            }
                            if (syncAngle) patch.angleDeg = activeSpine.baseAngleDeg;
                            if (syncContrast) patch.contrast = activeSpine.baseContrast;
                            if (Math.abs(syncWidthScale - 1) > 1e-4) {
                              patch.widthScale = syncWidthScale;
                            }
                            onSyncProjectQalamStyle(patch);
                            setSyncWidthScale(1);
                            setQalamSyncOpen(false);
                          }}
                          className="w-full py-1 px-2 studio-btn-active disabled:opacity-40 font-semibold text-[10px] inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Check weight="bold" className="w-3 h-3 text-[#8CC63F]" />
                          <span>
                            {tr(
                              `Apply to ${projectSpineStats.glyphCount} Glyphs`,
                              `تطبيق على ${projectSpineStats.glyphCount} حرفاً`,
                            )}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Destructive Bake requires explicit 2-step confirmation */}
                {confirmBakeSpineId === activeSpine.id ? (
                  <div
                    data-testid="live-spine-bake-confirm-box"
                    className="p-2 bg-[#F59E0B]/[0.1] border border-[#F59E0B]/35 rounded-[6px] space-y-1.5"
                  >
                    <div className="text-[9.5px] text-[#FDE68A] leading-snug">
                      {tr(
                        'Convert permanently to static outline? Not needed for export.',
                        'تحويل نهائي لمحيط ثابت؟ التصدير لا يتطلب Bake ويبقى السبلاين حياً.',
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        data-testid="live-spine-bake-confirm"
                        onClick={() => {
                          setConfirmBakeSpineId(null);
                          onBakeLiveSpine(activeSpine.id);
                        }}
                        className="py-1 px-2 bg-[#B45309] hover:bg-[#D97706] text-white text-[10px] font-semibold rounded-[5px] cursor-pointer"
                      >
                        {tr('Confirm Bake', 'تأكيد التحويل')}
                      </button>
                      <button
                        type="button"
                        data-testid="live-spine-bake-cancel"
                        onClick={() => setConfirmBakeSpineId(null)}
                        className="py-1 px-2 studio-btn text-[10px] cursor-pointer"
                      >
                        {tr('Cancel', 'إلغاء')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-testid="live-spine-bake"
                    onClick={() => setConfirmBakeSpineId(activeSpine.id)}
                    title={tr(
                      'Optional: flatten into static contours for manual outline node sculpting',
                      'اختياري: تسطيح نهائي إلى محيط ثابت للنحت اليدوي',
                    )}
                    className="w-full py-1 px-2 studio-btn inline-flex items-center justify-center gap-1 text-[10px] text-[#B8BEC9] hover:text-[#FCD34D] cursor-pointer"
                  >
                    <Flame weight="regular" className="w-3 h-3" />
                    <span>{tr('Flatten / Bake Outline (Optional)', 'تحويل نهائي لمحيط ثابت (اختياري)')}</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="p-2.5 bg-[#14171D] border border-white/[0.07] rounded-[8px] space-y-2">
              <div className="text-[10.5px] text-[#ECEFF4] font-semibold">
                {tr('How to use Live Variable Spine', 'كيف تستخدم السبلاين الحي المتغير')}
              </div>
              <ol className="space-y-1 text-[10px] text-[#8E95A2] leading-relaxed list-decimal list-inside">
                <li>
                  {tr(
                    'Click "Draw New Live Spine" below and place points on canvas.',
                    'اضغط «ارسم سبلاين حي جديد» بالأسفل وضع نقاط المسار على اللوحة.',
                  )}
                </li>
                <li>
                  {tr(
                    'Press Enter or Double-click to finish — the spine stays live & open for editing.',
                    'اضغط Enter أو نقر مزدوج للإنهاء — يبقى السبلاين حياً ومفتوحاً للتعديل.',
                  )}
                </li>
                <li>
                  {tr(
                    'Drag width handles with (W) or reshape curve nodes with (N) anytime — no Bake needed.',
                    'اسحب أذرع السماكة بـ (W) أو عدّل العقد بـ (N) في أي وقت بدون Bake.',
                  )}
                </li>
              </ol>
              {onStartDrawLiveSpine && (
                <button
                  type="button"
                  data-testid="inspector-start-draw-spine"
                  onClick={onStartDrawLiveSpine}
                  className="w-full py-1.5 px-2 studio-btn-elevated inline-flex items-center justify-center gap-1.5 text-[10.5px] font-medium cursor-pointer"
                >
                  <PenNib weight="regular" className="w-3.5 h-3.5 text-[#8CC63F]" />
                  <span>{tr('Draw New Live Spine', 'ارسم سبلاين حي جديد')}</span>
                </button>
              )}
            </div>
          )}

          {/* Convert existing open contour to Live Spine */}
          {openManualContours.length > 0 && (
            <button
              type="button"
              data-testid="convert-open-contour-to-spine"
              onClick={() => onConvertOpenContourToLiveSpine(openManualContours[0].id)}
              className="w-full py-1.5 px-2 studio-btn-primary inline-flex items-center justify-center gap-1.5 text-[10.5px] font-semibold cursor-pointer"
            >
              <MagicWand weight="bold" className="w-3.5 h-3.5" />
              <span>
                {tr(
                  'Convert Open Path → Live Spine',
                  'تحويل المسار المفتوح ← سبلاين حي',
                )}
              </span>
            </button>
          )}

          {/* Project-Wide Spine Weight Scaler */}
          {onScaleProjectLiveSpinesWeight && projectSpineStats.spineCount > 0 && (
            <div className="bg-[#14171D] border border-white/[0.07] rounded-[8px] p-2.5 space-y-2">
              <button
                type="button"
                data-testid="project-weight-scaler-toggle"
                onClick={() => setScalerOpen((prev) => !prev)}
                className="w-full flex items-center justify-between gap-1 text-[10.5px] font-medium text-[#ECEFF4] cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <SlidersHorizontal weight="regular" className="w-3.5 h-3.5 text-[#8E95A2]" />
                  <span>{tr('Project Weight Scaler', 'تعديل وزن المشروع بالكامل')}</span>
                </span>
                <span dir="ltr" className="font-mono text-[9.5px] text-[#7C8596] tabular-nums">
                  {projectSpineStats.spineCount}s / {projectSpineStats.glyphCount}g
                </span>
              </button>

              {scalerOpen && (
                <div data-testid="project-weight-scaler-panel" className="space-y-2 pt-2 border-t border-white/[0.06]">
                  <div className="grid grid-cols-4 gap-1" dir="ltr">
                    {['0.75', '0.85', '1.15', '1.25'].map((val) => (
                      <button
                        key={val}
                        type="button"
                        data-testid={`weight-scale-preset-${val}`}
                        onClick={() => setWeightMultiplier(val)}
                        className={`py-0.5 font-mono text-[10px] cursor-pointer ${
                          weightMultiplier === val ? 'studio-btn-active' : 'studio-btn'
                        }`}
                      >
                        {val}×
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <StudioNumberInput
                      size="xs"
                      prefix="×"
                      data-testid="weight-scale-input"
                      aria-label={tr('Weight scale multiplier', 'معامل تكبير السماكة')}
                      min={0.25}
                      max={3}
                      step={0.05}
                      value={weightMultiplier}
                      onChange={(e) => setWeightMultiplier(e.target.value)}
                      className="w-24 shrink-0"
                    />
                    <button
                      type="button"
                      data-testid="apply-project-spine-weight-scale"
                      onClick={handleApplyWeightScale}
                      className="flex-1 h-6 px-2 studio-btn-primary inline-flex items-center justify-center gap-1 text-[10.5px] font-semibold cursor-pointer"
                    >
                      <Check weight="bold" className="w-3 h-3" />
                      <span>{tr('Scale All Spines', 'تطبيق على الجميع')}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
