import type {
  LiveSpineStroke,
  SpineCapAngleMode,
  SpineCapStyle,
  SpineTerminalConfig,
} from '../../../domain/types';
import {
  ARABIC_TERMINAL_PRESETS,
  resolveTerminalConfig,
} from '../../../domain/vector/spineTerminals';
import { useUiLocale } from '../../../i18n/uiLocale';
import { StudioSelect } from '../../ui/StudioSelect';

export const SPINE_CAP_OPTIONS: Array<{ value: SpineCapStyle; labelEn: string; labelAr: string }> = [
  { value: 'chisel', labelEn: 'Chisel', labelAr: 'مشطوف' },
  { value: 'taper', labelEn: 'Curved Taper', labelAr: 'مدبب منحني' },
  { value: 'tarwis', labelEn: 'Tarwis (Serif)', labelAr: 'ترويس' },
  { value: 'teardrop', labelEn: 'Teardrop', labelAr: 'دمعة' },
  { value: 'round', labelEn: 'Round', labelAr: 'دائري' },
  { value: 'flat', labelEn: 'Flat', labelAr: 'مسطح' },
];

interface LiveSpineTerminalControlsProps {
  activeSpine: LiveSpineStroke;
  activeTerminalTab: 'start' | 'end';
  onSelectTerminalTab: (tab: 'start' | 'end') => void;
  onPatchActiveSpine: (mutator: (draft: LiveSpineStroke) => void) => void;
}

export function LiveSpineTerminalControls({
  activeSpine,
  activeTerminalTab,
  onSelectTerminalTab,
  onPatchActiveSpine,
}: LiveSpineTerminalControlsProps) {
  const { locale, tr } = useUiLocale();

  const isStart = activeTerminalTab === 'start';
  const capStyle = isStart ? activeSpine.startCap : activeSpine.endCap;
  const rawCfg = isStart ? activeSpine.startCapConfig : activeSpine.endCapConfig;
  const cfg = resolveTerminalConfig(capStyle, rawCfg, activeSpine.baseAngleDeg);

  const patchTerminalCfg = (patch: Partial<SpineTerminalConfig>) => {
    onPatchActiveSpine((draft) => {
      if (isStart) {
        draft.startCapConfig = { ...(draft.startCapConfig ?? {}), ...patch };
      } else {
        draft.endCapConfig = { ...(draft.endCapConfig ?? {}), ...patch };
      }
    });
  };

  return (
    <div className="space-y-2 pt-0.5">
      <div className="grid grid-cols-2 gap-1.5">
        <label className="space-y-0.5">
          <span className="block text-[9.5px] text-[#8E95A2]">
            {tr('Start Cap', 'نهاية البداية')}
          </span>
          <StudioSelect
            aria-label={tr('Start cap style', 'شكل نهاية البداية')}
            data-testid="live-spine-start-cap"
            value={activeSpine.startCap}
            onChange={(e) => {
              const nextCap = e.target.value as SpineCapStyle;
              onSelectTerminalTab('start');
              onPatchActiveSpine((draft) => {
                draft.startCap = nextCap;
              });
            }}
            className="w-full text-[10.5px]"
          >
            {SPINE_CAP_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {locale === 'ar' ? opt.labelAr : opt.labelEn}
              </option>
            ))}
          </StudioSelect>
        </label>
        <label className="space-y-0.5">
          <span className="block text-[9.5px] text-[#8E95A2]">
            {tr('End Cap', 'نهاية الطرف')}
          </span>
          <StudioSelect
            aria-label={tr('End cap style', 'شكل نهاية الطرف')}
            data-testid="live-spine-end-cap"
            value={activeSpine.endCap}
            onChange={(e) => {
              const nextCap = e.target.value as SpineCapStyle;
              onSelectTerminalTab('end');
              onPatchActiveSpine((draft) => {
                draft.endCap = nextCap;
              });
            }}
            className="w-full text-[10.5px]"
          >
            {SPINE_CAP_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {locale === 'ar' ? opt.labelAr : opt.labelEn}
              </option>
            ))}
          </StudioSelect>
        </label>
      </div>

      {/* Arabic Terminal Presets */}
      <div className="space-y-1">
        <div className="text-[9px] font-semibold uppercase tracking-wider text-[#F59E0B]">
          {tr('Arabic Terminal Presets', 'قوالب النهايات العربية')}
        </div>
        <div className="flex flex-wrap gap-1">
          {ARABIC_TERMINAL_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              data-testid={`spine-terminal-preset-${preset.id}`}
              onClick={() =>
                onPatchActiveSpine((draft) => {
                  draft.startCap = preset.startCap;
                  draft.endCap = preset.endCap;
                  draft.startCapConfig = { ...preset.startCapConfig };
                  draft.endCapConfig = { ...preset.endCapConfig };
                })
              }
              className="px-1.5 py-0.5 text-[9.5px] studio-btn rounded-none cursor-pointer hover:text-[#FBBF24] hover:border-[#F59E0B]/70"
            >
              {locale === 'ar' ? preset.labelAr : preset.labelEn}
            </button>
          ))}
        </div>
      </div>

      {/* Per-End Parametric Terminal Fine-Tuning */}
      <div
        data-testid="live-spine-terminal-tuning"
        className="p-1.5 bg-[#121419] border border-[#343842] space-y-1.5"
      >
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            data-testid="live-spine-terminal-tab-start"
            onClick={() => onSelectTerminalTab('start')}
            className={`py-0.5 text-[9.5px] font-semibold rounded-none cursor-pointer ${
              isStart
                ? 'bg-[#2C2415] border border-[#F59E0B] text-[#FDE68A]'
                : 'studio-btn text-[#9BA2B0]'
            }`}
          >
            {tr('Start Tune', 'ضبط البداية')}
          </button>
          <button
            type="button"
            data-testid="live-spine-terminal-tab-end"
            onClick={() => onSelectTerminalTab('end')}
            className={`py-0.5 text-[9.5px] font-semibold rounded-none cursor-pointer ${
              !isStart
                ? 'bg-[#2C2415] border border-[#F59E0B] text-[#FDE68A]'
                : 'studio-btn text-[#9BA2B0]'
            }`}
          >
            {tr('End Tune', 'ضبط النهاية')}
          </button>
        </div>

        {(capStyle === 'chisel' || capStyle === 'flat') && (
          <div className="grid grid-cols-3 gap-1">
            <label className="space-y-0.5">
              <span className="block text-[8.5px] text-[#8E95A2]">
                {tr('Cut ∠°', 'زاوية القص°')}
              </span>
              <input
                type="number"
                dir="ltr"
                data-testid="terminal-angle-input"
                min={0}
                max={180}
                step={2}
                value={Math.round(cfg.angleDeg)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isFinite(v)) return;
                  patchTerminalCfg({ angleDeg: ((v % 180) + 180) % 180 });
                }}
                className="w-full px-1 py-0.5 bg-[#14171C] border border-[#434853] font-mono text-[10px] text-[#DCE0E8]"
              />
            </label>
            <div className="space-y-0.5">
              <span className="block text-[8.5px] text-[#8E95A2]">
                {tr('Ref', 'المرجع')}
              </span>
              <button
                type="button"
                data-testid="terminal-angle-mode-toggle"
                onClick={() => {
                  const nextMode: SpineCapAngleMode =
                    cfg.angleMode === 'absolute' ? 'relative' : 'absolute';
                  patchTerminalCfg({ angleMode: nextMode });
                }}
                className="w-full py-0.5 px-1 studio-btn rounded-none font-mono text-[9.5px] text-[#FDE68A] cursor-pointer"
              >
                {cfg.angleMode === 'absolute' ? tr('Abs', 'ثابت') : tr('Rel', 'نسبي')}
              </button>
            </div>
            <label className="space-y-0.5">
              <span className="block text-[8.5px] text-[#8E95A2]">
                {tr('Ink %', 'نعومة %')}
              </span>
              <input
                type="number"
                dir="ltr"
                data-testid="terminal-softness-input"
                min={0}
                max={45}
                step={5}
                value={Math.round(cfg.cornerSoftness * 100)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isFinite(v)) return;
                  patchTerminalCfg({
                    cornerSoftness: Math.max(0, Math.min(0.45, v / 100)),
                  });
                }}
                className="w-full px-1 py-0.5 bg-[#14171C] border border-[#434853] font-mono text-[10px] text-[#DCE0E8]"
              />
            </label>
          </div>
        )}

        {capStyle === 'taper' && (
          <div className="grid grid-cols-2 gap-1">
            <label className="space-y-0.5">
              <span className="block text-[8.5px] text-[#8E95A2]">
                {tr('Length %', 'الطول %')}
              </span>
              <input
                type="number"
                dir="ltr"
                data-testid="terminal-length-input"
                min={30}
                max={350}
                step={10}
                value={Math.round(cfg.length * 100)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isFinite(v)) return;
                  patchTerminalCfg({ length: Math.max(0.3, Math.min(3.5, v / 100)) });
                }}
                className="w-full px-1 py-0.5 bg-[#14171C] border border-[#434853] font-mono text-[10px] text-[#DCE0E8]"
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[8.5px] text-[#8E95A2]">
                {tr('Tip %', 'السن %')}
              </span>
              <input
                type="number"
                dir="ltr"
                data-testid="terminal-tip-input"
                min={0}
                max={60}
                step={2}
                value={Math.round(cfg.tipWidth * 100)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isFinite(v)) return;
                  patchTerminalCfg({
                    tipWidth: Math.max(0, Math.min(0.6, v / 100)),
                  });
                }}
                className="w-full px-1 py-0.5 bg-[#14171C] border border-[#434853] font-mono text-[10px] text-[#DCE0E8]"
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[8.5px] text-[#8E95A2]">
                {tr('Curve', 'الانحناء')}
              </span>
              <input
                type="number"
                dir="ltr"
                data-testid="terminal-curve-input"
                min={-100}
                max={100}
                step={10}
                value={Math.round(cfg.curve * 100)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isFinite(v)) return;
                  patchTerminalCfg({ curve: Math.max(-1, Math.min(1, v / 100)) });
                }}
                className="w-full px-1 py-0.5 bg-[#14171C] border border-[#434853] font-mono text-[10px] text-[#DCE0E8]"
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[8.5px] text-[#8E95A2]">
                {tr('Bias', 'الميل')}
              </span>
              <input
                type="number"
                dir="ltr"
                data-testid="terminal-bias-input"
                min={-100}
                max={100}
                step={10}
                value={Math.round(cfg.bias * 100)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isFinite(v)) return;
                  patchTerminalCfg({ bias: Math.max(-1, Math.min(1, v / 100)) });
                }}
                className="w-full px-1 py-0.5 bg-[#14171C] border border-[#434853] font-mono text-[10px] text-[#DCE0E8]"
              />
            </label>
          </div>
        )}

        {capStyle === 'tarwis' && (
          <div className="grid grid-cols-3 gap-1">
            <label className="space-y-0.5">
              <span className="block text-[8.5px] text-[#8E95A2]">
                {tr('Beak %', 'الترويس %')}
              </span>
              <input
                type="number"
                dir="ltr"
                data-testid="terminal-length-input"
                min={30}
                max={250}
                step={10}
                value={Math.round(cfg.length * 100)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isFinite(v)) return;
                  patchTerminalCfg({ length: Math.max(0.3, Math.min(2.5, v / 100)) });
                }}
                className="w-full px-1 py-0.5 bg-[#14171C] border border-[#434853] font-mono text-[10px] text-[#DCE0E8]"
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[8.5px] text-[#8E95A2]">
                {tr('Side', 'الاتجاه')}
              </span>
              <input
                type="number"
                dir="ltr"
                data-testid="terminal-bias-input"
                min={-100}
                max={100}
                step={15}
                value={Math.round(cfg.bias * 100)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isFinite(v)) return;
                  patchTerminalCfg({ bias: Math.max(-1, Math.min(1, v / 100)) });
                }}
                className="w-full px-1 py-0.5 bg-[#14171C] border border-[#434853] font-mono text-[10px] text-[#DCE0E8]"
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[8.5px] text-[#8E95A2]">
                {tr('Cut ∠°', 'الزاوية°')}
              </span>
              <input
                type="number"
                dir="ltr"
                data-testid="terminal-angle-input"
                min={0}
                max={180}
                step={2}
                value={Math.round(cfg.angleDeg)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isFinite(v)) return;
                  patchTerminalCfg({ angleDeg: ((v % 180) + 180) % 180 });
                }}
                className="w-full px-1 py-0.5 bg-[#14171C] border border-[#434853] font-mono text-[10px] text-[#DCE0E8]"
              />
            </label>
          </div>
        )}

        {capStyle === 'teardrop' && (
          <div className="grid grid-cols-3 gap-1">
            <label className="space-y-0.5">
              <span className="block text-[8.5px] text-[#8E95A2]">
                {tr('Bulb %', 'الانتفاخ %')}
              </span>
              <input
                type="number"
                dir="ltr"
                data-testid="terminal-length-input"
                min={35}
                max={240}
                step={10}
                value={Math.round(cfg.length * 100)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isFinite(v)) return;
                  patchTerminalCfg({ length: Math.max(0.35, Math.min(2.4, v / 100)) });
                }}
                className="w-full px-1 py-0.5 bg-[#14171C] border border-[#434853] font-mono text-[10px] text-[#DCE0E8]"
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[8.5px] text-[#8E95A2]">
                {tr('Swell', 'التضخم')}
              </span>
              <input
                type="number"
                dir="ltr"
                data-testid="terminal-curve-input"
                min={-100}
                max={100}
                step={10}
                value={Math.round(cfg.curve * 100)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isFinite(v)) return;
                  patchTerminalCfg({ curve: Math.max(-1, Math.min(1, v / 100)) });
                }}
                className="w-full px-1 py-0.5 bg-[#14171C] border border-[#434853] font-mono text-[10px] text-[#DCE0E8]"
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[8.5px] text-[#8E95A2]">
                {tr('Bias', 'الميل')}
              </span>
              <input
                type="number"
                dir="ltr"
                data-testid="terminal-bias-input"
                min={-100}
                max={100}
                step={10}
                value={Math.round(cfg.bias * 100)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isFinite(v)) return;
                  patchTerminalCfg({ bias: Math.max(-1, Math.min(1, v / 100)) });
                }}
                className="w-full px-1 py-0.5 bg-[#14171C] border border-[#434853] font-mono text-[10px] text-[#DCE0E8]"
              />
            </label>
          </div>
        )}

        {capStyle === 'round' && (
          <label className="block space-y-0.5">
            <span className="block text-[8.5px] text-[#8E95A2]">
              {tr('Round Elongation %', 'استطالة القوس %')}
            </span>
            <input
              type="number"
              dir="ltr"
              data-testid="terminal-length-input"
              min={35}
              max={240}
              step={10}
              value={Math.round(cfg.length * 100)}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (!Number.isFinite(v)) return;
                patchTerminalCfg({ length: Math.max(0.35, Math.min(2.4, v / 100)) });
              }}
              className="w-full px-1 py-0.5 bg-[#14171C] border border-[#434853] font-mono text-[10px] text-[#DCE0E8]"
            />
          </label>
        )}
      </div>
    </div>
  );
}
