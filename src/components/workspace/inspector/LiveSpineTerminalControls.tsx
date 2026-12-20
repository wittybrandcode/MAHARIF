import { useState } from 'react';
import { CaretRight } from '@phosphor-icons/react';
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
import { StudioNumberInput } from '../../ui/StudioNumberInput';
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
  const [tuneOpen, setTuneOpen] = useState(false);

  const isStart = activeTerminalTab === 'start';
  const capStyle = isStart ? activeSpine.startCap : activeSpine.endCap;
  const rawCfg = isStart ? activeSpine.startCapConfig : activeSpine.endCapConfig;
  const cfg = resolveTerminalConfig(capStyle, rawCfg, activeSpine.baseAngleDeg);
  const startCapLabel =
    SPINE_CAP_OPTIONS.find((opt) => opt.value === activeSpine.startCap)?.[
      locale === 'ar' ? 'labelAr' : 'labelEn'
    ] ?? activeSpine.startCap;
  const endCapLabel =
    SPINE_CAP_OPTIONS.find((opt) => opt.value === activeSpine.endCap)?.[
      locale === 'ar' ? 'labelAr' : 'labelEn'
    ] ?? activeSpine.endCap;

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
        <div className="space-y-0.5">
          <span className="block text-[9.5px] text-ink-muted">
            {tr('Start Cap', 'نهاية البداية')}
          </span>
          <StudioSelect
            size="xs"
            wrapperClassName="w-full"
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
        </div>
        <div className="space-y-0.5">
          <span className="block text-[9.5px] text-ink-muted">
            {tr('End Cap', 'نهاية الطرف')}
          </span>
          <StudioSelect
            size="xs"
            wrapperClassName="w-full"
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
        </div>
      </div>

      {/* Arabic Terminal Presets */}
      <div className="space-y-1.5">
        <div className="text-[10px] font-medium text-ink-muted">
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
              className="h-[22px] px-2 text-[10px] studio-chip cursor-pointer hover:text-white"
            >
              {locale === 'ar' ? preset.labelAr : preset.labelEn}
            </button>
          ))}
        </div>
      </div>

      {/* Per-End Parametric Terminal Fine-Tuning (Progressive Disclosure) */}
      <div className="rounded-none bg-surface-input border border-white/[0.07] overflow-hidden">
        <button
          type="button"
          data-testid="live-spine-terminal-tuning-toggle"
          aria-expanded={tuneOpen}
          onClick={() => setTuneOpen((prev) => !prev)}
          className="w-full px-2 py-1.5 flex items-center justify-between gap-2 text-[10px] font-medium text-ink-secondary hover:text-white hover:bg-white/[0.03] transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <CaretRight
              weight="bold"
              className={`w-2.5 h-2.5 text-ink-subtle transition-transform ${
                tuneOpen ? 'rotate-90' : locale === 'ar' ? 'rotate-180' : ''
              }`}
            />
            <span className="truncate">{tr('Fine-Tune Terminals', 'ضبط دقيق للنهايات')}</span>
          </span>
          <span className="text-[9.5px] font-mono text-ink-subtle truncate max-w-[116px]">
            {startCapLabel} · {endCapLabel}
          </span>
        </button>

        {tuneOpen && (
          <div
            data-testid="live-spine-terminal-tuning"
            className="px-2 pb-2 pt-1.5 border-t border-white/[0.06] space-y-2"
          >
            <div className="studio-segmented flex w-full h-[22px] p-[2px] gap-[2px]">
              <button
                type="button"
                data-testid="live-spine-terminal-tab-start"
                onClick={() => onSelectTerminalTab('start')}
                className={`flex-1 h-full rounded-none text-[9.5px] font-medium cursor-pointer transition-colors ${
                  isStart
                    ? 'bg-surface-raised text-ink-bright font-semibold'
                    : 'bg-transparent text-ink-muted hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                {tr('Start Tune', 'ضبط البداية')}
              </button>
              <button
                type="button"
                data-testid="live-spine-terminal-tab-end"
                onClick={() => onSelectTerminalTab('end')}
                className={`flex-1 h-full rounded-none text-[9.5px] font-medium cursor-pointer transition-colors ${
                  !isStart
                    ? 'bg-surface-raised text-ink-bright font-semibold'
                    : 'bg-transparent text-ink-muted hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                {tr('End Tune', 'ضبط النهاية')}
              </button>
            </div>

        {(capStyle === 'chisel' || capStyle === 'flat') && (
          <div className="grid grid-cols-3 gap-1">
            <div className="space-y-0.5">
              <span className="block text-[8.5px] text-ink-muted">
                {tr('Cut ∠°', 'زاوية القص°')}
              </span>
              <StudioNumberInput
                size="2xs"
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
              />
            </div>
            <div className="space-y-0.5">
              <span className="block text-[8.5px] text-ink-muted">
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
                className="w-full h-[22px] px-1 studio-btn font-mono text-[9.5px] text-ink-primary cursor-pointer"
              >
                {cfg.angleMode === 'absolute' ? tr('Abs', 'ثابت') : tr('Rel', 'نسبي')}
              </button>
            </div>
            <div className="space-y-0.5">
              <span className="block text-[8.5px] text-ink-muted">
                {tr('Ink %', 'نعومة %')}
              </span>
              <StudioNumberInput
                size="2xs"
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
              />
            </div>
          </div>
        )}

        {capStyle === 'taper' && (
          <div className="grid grid-cols-2 gap-1">
            <div className="space-y-0.5">
              <span className="block text-[8.5px] text-ink-muted">
                {tr('Length %', 'الطول %')}
              </span>
              <StudioNumberInput
                size="2xs"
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
              />
            </div>
            <div className="space-y-0.5">
              <span className="block text-[8.5px] text-ink-muted">
                {tr('Tip %', 'السن %')}
              </span>
              <StudioNumberInput
                size="2xs"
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
              />
            </div>
            <div className="space-y-0.5">
              <span className="block text-[8.5px] text-ink-muted">
                {tr('Curve', 'الانحناء')}
              </span>
              <StudioNumberInput
                size="2xs"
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
              />
            </div>
            <div className="space-y-0.5">
              <span className="block text-[8.5px] text-ink-muted">
                {tr('Bias', 'الميل')}
              </span>
              <StudioNumberInput
                size="2xs"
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
              />
            </div>
          </div>
        )}

        {capStyle === 'tarwis' && (
          <div className="grid grid-cols-3 gap-1">
            <div className="space-y-0.5">
              <span className="block text-[8.5px] text-ink-muted">
                {tr('Beak %', 'الترويس %')}
              </span>
              <StudioNumberInput
                size="2xs"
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
              />
            </div>
            <div className="space-y-0.5">
              <span className="block text-[8.5px] text-ink-muted">
                {tr('Side', 'الاتجاه')}
              </span>
              <StudioNumberInput
                size="2xs"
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
              />
            </div>
            <div className="space-y-0.5">
              <span className="block text-[8.5px] text-ink-muted">
                {tr('Cut ∠°', 'الزاوية°')}
              </span>
              <StudioNumberInput
                size="2xs"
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
              />
            </div>
          </div>
        )}

        {capStyle === 'teardrop' && (
          <div className="grid grid-cols-3 gap-1">
            <div className="space-y-0.5">
              <span className="block text-[8.5px] text-ink-muted">
                {tr('Bulb %', 'الانتفاخ %')}
              </span>
              <StudioNumberInput
                size="2xs"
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
              />
            </div>
            <div className="space-y-0.5">
              <span className="block text-[8.5px] text-ink-muted">
                {tr('Swell', 'التضخم')}
              </span>
              <StudioNumberInput
                size="2xs"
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
              />
            </div>
            <div className="space-y-0.5">
              <span className="block text-[8.5px] text-ink-muted">
                {tr('Bias', 'الميل')}
              </span>
              <StudioNumberInput
                size="2xs"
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
              />
            </div>
          </div>
        )}

        {capStyle === 'round' && (
          <div className="space-y-0.5">
            <span className="block text-[8.5px] text-ink-muted">
              {tr('Round Elongation %', 'استطالة القوس %')}
            </span>
            <StudioNumberInput
              size="2xs"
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
            />
          </div>
        )}
          </div>
        )}
      </div>
    </div>
  );
}
