import { useMemo, useState } from 'react';
import { CaretRight, Plus } from '@phosphor-icons/react';
import type { LiveSpineStroke, SpineWidthStop } from '../../../../domain/types';
import {
  evaluateSpineProfileAt,
  SPINE_WIDTH_PROFILE_PRESETS,
  type SpinePresetId,
} from '../../../../domain/vector/liveSpineEngine';
import { useUiLocale } from '../../../../i18n/uiLocale';
import { StudioNumberInput } from '../../../ui/StudioNumberInput';

interface SpineWidthProfileEditorProps {
  activeSpine: LiveSpineStroke;
  activeStop: SpineWidthStop | null;
  onSelectWidthStopId: (id: string | null) => void;
  onAddMidStop: () => void;
  onPatchActiveStop: (stopId: string, patch: Partial<SpineWidthStop>) => void;
  onApplySpinePreset: (spineId: string, presetId: SpinePresetId) => void;
}

export function SpineWidthProfileEditor({
  activeSpine,
  activeStop,
  onSelectWidthStopId,
  onAddMidStop,
  onPatchActiveStop,
  onApplySpinePreset,
}: SpineWidthProfileEditorProps) {
  const { locale, tr } = useUiLocale();
  const [presetsOpen, setPresetsOpen] = useState(false);

  const profileChart = useMemo(() => {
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

  return (
    <>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[9.5px] text-ink-muted">
          <span>
            {tr('Width Profile', 'منحنى السماكة')} ({activeSpine.widthStops.length}{' '}
            {tr('stops', 'نقطة')})
          </span>
          <button
            type="button"
            data-testid="live-spine-add-stop"
            onClick={onAddMidStop}
            className="inline-flex items-center gap-0.5 text-accent-primary hover:text-white cursor-pointer"
          >
            <Plus weight="bold" className="w-2.5 h-2.5" />
            <span>{tr('Add Stop', 'إضافة نقطة')}</span>
          </button>
        </div>

        <svg
          data-testid="live-spine-profile-chart"
          viewBox={`0 0 ${profileChart.W} ${profileChart.H}`}
          className="w-full h-[60px] bg-surface-canvas border border-white/[0.07] rounded-none block"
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

        {activeStop && (
          <div className="grid grid-cols-3 gap-1 pt-0.5">
            <div className="space-y-0.5">
              <span className="block text-[9px] text-ink-muted">{tr('Stop %', 'الموضع %')}</span>
              <StudioNumberInput
                size="2xs"
                min={0}
                max={100}
                step={1}
                value={Math.round(activeStop.position * 100)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) {
                    onPatchActiveStop(activeStop.id, {
                      position: Math.max(0, Math.min(1, v / 100)),
                    });
                  }
                }}
              />
            </div>
            <div className="space-y-0.5">
              <span className="block text-[9px] text-ink-muted">{tr('Left u', 'يسار u')}</span>
              <StudioNumberInput
                size="2xs"
                min={0}
                max={400}
                step={1}
                value={Math.round(activeStop.widthLeft * 10) / 10}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) {
                    onPatchActiveStop(activeStop.id, {
                      widthLeft: Math.max(0, Math.min(400, v)),
                    });
                  }
                }}
              />
            </div>
            <div className="space-y-0.5">
              <span className="block text-[9px] text-ink-muted">{tr('Right u', 'يمين u')}</span>
              <StudioNumberInput
                size="2xs"
                min={0}
                max={400}
                step={1}
                value={Math.round(activeStop.widthRight * 10) / 10}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) {
                    onPatchActiveStop(activeStop.id, {
                      widthRight: Math.max(0, Math.min(400, v)),
                    });
                  }
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Built-in Presets (Progressive Disclosure) */}
      <div className="rounded-none bg-surface-input border border-white/[0.07] overflow-hidden">
        <button
          type="button"
          data-testid="live-spine-presets-toggle"
          aria-expanded={presetsOpen}
          onClick={() => setPresetsOpen((prev) => !prev)}
          className="w-full px-2 py-1.5 flex items-center justify-between gap-2 text-[10px] font-medium text-ink-secondary hover:text-white hover:bg-white/[0.03] transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <CaretRight
              weight="bold"
              className={`w-2.5 h-2.5 text-ink-subtle transition-transform ${
                presetsOpen ? 'rotate-90' : locale === 'ar' ? 'rotate-180' : ''
              }`}
            />
            <span>{tr('Profile Presets', 'قوالب السماكة')}</span>
          </span>
          <span dir="ltr" className="text-[9.5px] font-mono text-ink-subtle tabular-nums">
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
    </>
  );
}
