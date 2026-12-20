import {
  ArrowsOutLineHorizontal,
  Feather,
  PenNib,
  Plus,
  Scissors,
} from '@phosphor-icons/react';
import {
  CALLIGRAPHIC_NIB_PRESETS,
  type CalligraphicNibSettings,
  type CalligraphicPresetId,
} from '../../../../domain/proVectorTools';
import type { SpineCapStyle } from '../../../../domain/types';
import { useUiLocale } from '../../../../i18n/uiLocale';
import { StudioNumberInput } from '../../../ui/StudioNumberInput';
import { StudioSelect } from '../../../ui/StudioSelect';
import type { DragInteraction } from '../../workspaceTypes';

export interface CalligraphyHudBarProps {
  calligraphySettings: CalligraphicNibSettings;
  onSetCalligraphySettings: (patch: Partial<CalligraphicNibSettings>) => void;
  onApplyCalligraphyPreset: (presetId: CalligraphicPresetId) => void;
}

export function CalligraphyHudBar({
  calligraphySettings,
  onSetCalligraphySettings,
  onApplyCalligraphyPreset,
}: CalligraphyHudBarProps) {
  const { locale, tr } = useUiLocale();

  return (
    <>
      <span className="inline-flex items-center gap-1 px-1 text-status-warn font-semibold shrink-0">
        <Feather weight="fill" className="w-3.5 h-3.5" />
        <span>{tr('Freehand Qalam', 'ريشة حرة')}</span>
      </span>

      <div className="studio-segmented h-[22px] shrink-0">
        {CALLIGRAPHIC_NIB_PRESETS.map((preset) => {
          const isActive =
            Math.abs(calligraphySettings.width - preset.settings.width) < 1 &&
            Math.abs(calligraphySettings.angleDeg - preset.settings.angleDeg) < 1 &&
            Math.abs(calligraphySettings.contrast - preset.settings.contrast) < 0.02;
          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`calligraphy-preset-${preset.id}`}
              onClick={() => onApplyCalligraphyPreset(preset.id)}
              className={`h-full px-1.5 text-[10px] cursor-pointer shrink-0 transition-colors ${
                isActive
                  ? 'bg-accent-primary/20 text-accent-primary font-semibold'
                  : 'bg-transparent text-ink-secondary hover:bg-surface-elevated hover:text-white'
              }`}
            >
              {locale === 'ar' ? preset.labelAr : preset.labelEn}
            </button>
          );
        })}
      </div>

      <span className="w-px h-3.5 bg-line-default mx-0.5 shrink-0" aria-hidden="true" />

      <StudioNumberInput
        size="2xs"
        prefix="W"
        prefixTitle={tr('Nib width (drag horizontally)', 'عرض سن القلم (اسحب أفقياً)')}
        data-testid="calligraphy-width-input"
        aria-label={tr('Nib width in font units', 'عرض سن القلم بوحدات الخط')}
        min={6}
        max={400}
        step={2}
        value={Math.round(calligraphySettings.width)}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) onSetCalligraphySettings({ width: v });
        }}
        className="w-[70px] shrink-0"
      />

      <StudioNumberInput
        size="2xs"
        prefix="∠"
        unit="°"
        prefixTitle={tr('Nib angle in degrees (drag horizontally)', 'زاوية القلم بالدرجات (اسحب أفقياً)')}
        data-testid="calligraphy-angle-input"
        aria-label={tr('Nib angle in degrees', 'زاوية القلم بالدرجات')}
        min={0}
        max={180}
        step={1}
        value={Math.round(calligraphySettings.angleDeg)}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) onSetCalligraphySettings({ angleDeg: v });
        }}
        className="w-[72px] shrink-0"
      />

      <StudioNumberInput
        size="2xs"
        prefix="C"
        unit="%"
        prefixTitle={tr('Nib contrast ratio (drag horizontally)', 'نسبة التباين (اسحب أفقياً)')}
        data-testid="calligraphy-contrast-input"
        aria-label={tr('Nib contrast ratio', 'نسبة التباين بين السميك والدقيق')}
        min={5}
        max={100}
        step={5}
        value={Math.round(calligraphySettings.contrast * 100)}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) onSetCalligraphySettings({ contrast: v / 100 });
        }}
        className="w-[72px] shrink-0"
      />

      <StudioNumberInput
        size="2xs"
        prefix="~"
        unit="%"
        prefixTitle={tr('Freehand stroke smoothing 0–100% (drag horizontally)', 'درجة تنعيم الخط الحر 0–100% (اسحب أفقياً)')}
        data-testid="calligraphy-smoothness-input"
        aria-label={tr('Freehand smoothing percent', 'نسبة التنعيم')}
        min={0}
        max={100}
        step={5}
        value={Math.round((calligraphySettings.smoothness ?? 0.55) * 100)}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) {
            onSetCalligraphySettings({ smoothness: Math.max(0, Math.min(100, v)) / 100 });
          }
        }}
        className="w-[72px] shrink-0"
      />

      <span className="w-px h-3.5 bg-line-default mx-0.5 shrink-0" aria-hidden="true" />

      <div className="inline-flex items-center gap-1 shrink-0">
        <span className="text-[10px] text-ink-muted">{tr('Start', 'بداية')}</span>
        <StudioSelect
          size="2xs"
          wrapperClassName="w-[78px]"
          data-testid="calligraphy-start-cap-select"
          aria-label={tr('Qalam start terminal style', 'نهاية البداية للريشة')}
          value={calligraphySettings.startCap ?? 'chisel'}
          onChange={(e) => onSetCalligraphySettings({ startCap: e.target.value as SpineCapStyle })}
        >
          <option value="chisel">{tr('Chisel', 'قطّة قلم')}</option>
          <option value="tarwis">{tr('Tarwis', 'ترويس')}</option>
          <option value="taper">{tr('Taper', 'سحبة')}</option>
          <option value="teardrop">{tr('Teardrop', 'دمعة')}</option>
          <option value="round">{tr('Round', 'دائري')}</option>
          <option value="flat">{tr('Flat', 'مسطح')}</option>
        </StudioSelect>
      </div>

      <div className="inline-flex items-center gap-1 shrink-0">
        <span className="text-[10px] text-ink-muted">{tr('End', 'نهاية')}</span>
        <StudioSelect
          size="2xs"
          wrapperClassName="w-[78px]"
          data-testid="calligraphy-end-cap-select"
          aria-label={tr('Qalam end terminal style', 'نهاية الطرف للريشة')}
          value={calligraphySettings.endCap ?? 'taper'}
          onChange={(e) => onSetCalligraphySettings({ endCap: e.target.value as SpineCapStyle })}
        >
          <option value="taper">{tr('Taper', 'سحبة')}</option>
          <option value="chisel">{tr('Chisel', 'قطّة قلم')}</option>
          <option value="tarwis">{tr('Tarwis', 'ترويس')}</option>
          <option value="teardrop">{tr('Teardrop', 'دمعة')}</option>
          <option value="round">{tr('Round', 'دائري')}</option>
          <option value="flat">{tr('Flat', 'مسطح')}</option>
        </StudioSelect>
      </div>

      <span className="h-[22px] inline-flex items-center px-1.5 bg-status-info-surface border border-status-info/60 font-mono text-[9.5px] text-status-info-soft whitespace-nowrap shrink-0">
        {tr('Live Spine', 'سبلاين حي')}
      </span>
    </>
  );
}

export interface WidthHudBarProps {
  liveSpinesCount: number;
  selectedSpineMode: 'perpendicular' | 'calligraphic' | null;
  selectedSpineClosed: boolean;
  onStartDrawLiveSpine?: () => void;
  onContinueSelectedSpine?: () => void;
  firstOpenContourId: string | null;
  onConvertOpenContourToLiveSpine?: (contourId: string) => void;
}

export function WidthHudBar({
  liveSpinesCount,
  selectedSpineMode,
  selectedSpineClosed,
  onStartDrawLiveSpine,
  onContinueSelectedSpine,
  firstOpenContourId,
  onConvertOpenContourToLiveSpine,
}: WidthHudBarProps) {
  const { tr } = useUiLocale();

  return (
    <div className="inline-flex items-center gap-2 px-1 py-0.5 text-ink-primary whitespace-nowrap">
      <span className="inline-flex items-center gap-1 text-status-info font-semibold shrink-0">
        <ArrowsOutLineHorizontal weight="bold" className="w-3.5 h-3.5" />
        <span>{tr('Width & Terminals', 'السماكة والنهايات')}</span>
      </span>
      {liveSpinesCount > 0 ? (
        <>
          <span className="text-[10px] text-ink-secondary">
            {tr(
              'Click spine: +stop · Drag amber ends: cut angle / taper · Shift: snap',
              'انقر السبلاين: +سماكة · اسحب مقابض النهايات البرتقالية: زاوية القطّة / السحبة · Shift: تثبيت',
            )}
          </span>
          {selectedSpineMode && (
            <span className="px-1.5 py-0.5 bg-surface-well border border-line-default font-mono text-[9.5px] text-accent-primary">
              {selectedSpineMode === 'calligraphic' ? tr('Qalam', 'قلم') : tr('Geometric', 'هندسي')}
            </span>
          )}
          {!selectedSpineClosed && onContinueSelectedSpine && (
            <button
              type="button"
              data-testid="width-hud-continue-spine"
              onClick={onContinueSelectedSpine}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-none studio-btn-elevated text-[10px] font-semibold text-status-info-soft cursor-pointer shrink-0"
            >
              <PenNib weight="fill" className="w-3 h-3 text-status-info" />
              <span>{tr('Continue', 'متابعة الرسم')}</span>
            </button>
          )}
          {onStartDrawLiveSpine && (
            <button
              type="button"
              data-testid="width-hud-start-draw-spine"
              onClick={onStartDrawLiveSpine}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-none bg-status-info-surface border border-status-info text-status-info-soft hover:bg-status-info-surface text-[10px] font-semibold cursor-pointer shrink-0"
            >
              <Plus weight="bold" className="w-3 h-3 text-status-info" />
              <span>{tr('New Spine', 'سبلاين جديد')}</span>
            </button>
          )}
        </>
      ) : (
        <>
          <span className="text-[10px] text-ink-secondary">
            {tr('No live spine in this glyph yet', 'لا يوجد سبلاين حي في هذا الحرف بعد')}
          </span>
          {onStartDrawLiveSpine && (
            <button
              type="button"
              data-testid="width-hud-start-draw-spine"
              onClick={onStartDrawLiveSpine}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-none bg-status-info-surface border border-status-info text-status-info-soft hover:bg-status-info-surface text-[10.5px] font-semibold cursor-pointer shrink-0"
            >
              <PenNib weight="fill" className="w-3 h-3 text-status-info" />
              <span>{tr('Draw Live Spine', 'ارسم سبلاين حي')}</span>
            </button>
          )}
          {firstOpenContourId && onConvertOpenContourToLiveSpine && (
            <button
              type="button"
              data-testid="width-hud-convert-open"
              onClick={() => onConvertOpenContourToLiveSpine(firstOpenContourId)}
              className="px-2 py-0.5 rounded-none studio-btn-primary text-[10px] font-semibold cursor-pointer shrink-0"
            >
              {tr('Convert Open Path', 'تحويل المسار المفتوح')}
            </button>
          )}
        </>
      )}
    </div>
  );
}

export function KnifeHudBar({
  dragState,
  knifeIntersectionsCount,
}: {
  dragState: DragInteraction | null;
  knifeIntersectionsCount: number;
}) {
  const { tr } = useUiLocale();

  return (
    <div className="inline-flex items-center gap-1.5 px-1.5 py-0.5 text-ink-primary whitespace-nowrap">
      <Scissors weight="fill" className="w-3 h-3 text-accent-primary" />
      <span>{tr('Drag across outline to slice', 'اسحب عبر المسار للقص')}</span>
      {dragState?.kind === 'knife_cut' && knifeIntersectionsCount > 0 && (
        <span data-testid="knife-cut-count" className="font-mono tabular-nums text-accent-primary">
          · {knifeIntersectionsCount} {tr('cuts', 'تقاطع')}
        </span>
      )}
    </div>
  );
}
