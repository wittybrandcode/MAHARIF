import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeSlash,
  Lock,
  LockOpen,
  Plus,
  Trash,
} from '@phosphor-icons/react';
import {
  buildGridSubdivisionPreset,
  clampGridSubdivisions,
  getDefaultGridMajorSpacing,
  GRID_SUBDIVISION_PRESETS,
  resolveZoomAdaptiveGrid,
  scaleIntegerGridSpacing,
  snapGridSpacingToIntegerSubdivision,
  type GridScaleAction,
} from '../../../domain/fontUnits';
import type { FontProject, Guide } from '../../../domain/types';
import {
  CALLIGRAPHY_ANGLE_PRESETS,
  DEFAULT_ANGLED_GUIDE_DEG,
  getAngledGuideAngleDeg,
  normalizeGuideAngle,
} from '../../../domain/workspaceEngine';
import { localizeSnapTarget, useUiLocale } from '../../../i18n/uiLocale';
import { StudioTooltip } from '../../StudioTooltip';
import { StudioCheckbox } from '../../ui/StudioCheckbox';
import { StudioNumberInput } from '../../ui/StudioNumberInput';
import { StudioSelect } from '../../ui/StudioSelect';
import { STUDIO_TEXT_INPUT_BASE } from '../../ui/studioFieldClasses';
import type { GuideDraft } from '../workspaceTypes';

interface InspectorGuidesSnapTabProps {
  project: FontProject;
  allGuides: Guide[];
  newGuideDraft: GuideDraft;
  pixelsPerUnit?: number;
  onToggleMasterSnap: () => void;
  onUpdateSnapPreferences: (snapPreferences: FontProject['snapPreferences']) => void;
  onToggleSnapTarget: (target: keyof FontProject['snapPreferences']['targets']) => void;
  onMoveSnapPriority: (idx: number, direction: -1 | 1) => void;
  onSetNewGuideDraft: (updater: (prev: GuideDraft) => GuideDraft) => void;
  onAddGuideManual: () => void;
  onUpdateGuide: (guide: Guide, patch: Partial<Guide>) => void;
  onDeleteGuide: (guide: Guide) => void;
}

export function InspectorGuidesSnapTab({
  project,
  allGuides,
  newGuideDraft,
  pixelsPerUnit = 0.6,
  onToggleMasterSnap,
  onUpdateSnapPreferences,
  onToggleSnapTarget,
  onMoveSnapPriority,
  onSetNewGuideDraft,
  onAddGuideManual,
  onUpdateGuide,
  onDeleteGuide,
}: InspectorGuidesSnapTabProps) {
  const { locale, tr } = useUiLocale();
  const resolvedGrid = resolveZoomAdaptiveGrid(
    project.snapPreferences.gridSpacing,
    project.snapPreferences.gridSubdivisions,
    pixelsPerUnit,
  );
  const defaultMajor = getDefaultGridMajorSpacing(project.metrics.unitsPerEm);
  const maxMajorForSubs = Math.max(
    resolvedGrid.subdivisions,
    Math.floor(512 / resolvedGrid.subdivisions) * resolvedGrid.subdivisions,
  );
  const [majorDraft, setMajorDraft] = useState<string>(String(resolvedGrid.majorStep));

  const applyScaleAction = (action: GridScaleAction) => {
    const next = scaleIntegerGridSpacing(
      resolvedGrid.majorStep,
      resolvedGrid.subdivisions,
      action,
      project.metrics.unitsPerEm,
      512,
    );
    onUpdateSnapPreferences({
      ...project.snapPreferences,
      showGrid: true,
      gridSpacing: next.majorStep,
      gridSubdivisions: next.subdivisions,
    });
  };

  useEffect(() => {
    setMajorDraft(String(resolvedGrid.majorStep));
  }, [resolvedGrid.majorStep]);

  const commitMajorSpacing = (rawValue: string) => {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed) || rawValue.trim() === '') {
      setMajorDraft(String(resolvedGrid.majorStep));
      return;
    }
    const snappedMajor = snapGridSpacingToIntegerSubdivision(
      parsed,
      resolvedGrid.subdivisions,
      512,
    );
    setMajorDraft(String(snappedMajor));
    if (
      snappedMajor !== project.snapPreferences.gridSpacing ||
      resolvedGrid.subdivisions !== project.snapPreferences.gridSubdivisions
    ) {
      onUpdateSnapPreferences({
        ...project.snapPreferences,
        gridSpacing: snappedMajor,
        gridSubdivisions: resolvedGrid.subdivisions,
      });
    }
  };

  return (
    <>
      <div className="space-y-2.5">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary">
          {tr('Grid & Snap Calibration', 'معايرة الشبكة والالتقاط')}
        </h3>

        <label className="flex items-center justify-between gap-2 text-[11px] text-ink-primary cursor-pointer">
          <span>{tr('Master Snapping (S · Alt bypasses)', 'الالتقاط الرئيسي (S · Alt للتجاوز)')}</span>
          <StudioCheckbox
            checked={project.snapPreferences.enabled}
            onChange={onToggleMasterSnap}
          />
        </label>

        <div className="flex items-center justify-between gap-2">
          <label htmlFor="snap-tolerance-px" className="text-[11px] text-ink-muted">
            {tr('Snap Tolerance (px)', 'حساسية الالتقاط (بكسل)')}
          </label>
          <StudioNumberInput
            id="snap-tolerance-px"
            size="xs"
            min={1}
            max={40}
            unit="px"
            className="w-20"
            value={project.snapPreferences.tolerancePx}
            onChange={(e) => {
              const v = Math.min(40, Math.max(1, Math.round(Number(e.target.value) || 8)));
              onUpdateSnapPreferences({ ...project.snapPreferences, tolerancePx: v });
            }}
          />
        </div>

        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] text-ink-muted">
              {tr('Quick Subdivisions', 'تقسيمات سريعة')}
            </span>
            <span className="text-[10px] text-ink-subtle">
              {tr('Exact integer cells', 'وحدات صحيحة')}
            </span>
          </div>
          <div
            role="group"
            aria-label={tr('Grid subdivision presets', 'قوالب تقسيم الشبكة')}
            className="grid grid-cols-4 gap-1"
          >
            {GRID_SUBDIVISION_PRESETS.map((preset) => {
              const metrics = buildGridSubdivisionPreset(
                preset,
                project.metrics.unitsPerEm,
                resolvedGrid.majorStep,
              );
              const isActive = resolvedGrid.subdivisions === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  data-testid={`grid-preset-${preset}`}
                  aria-pressed={isActive}
                  aria-label={tr(
                    `${preset} subdivisions (${metrics.minorStep}u per cell, ${metrics.majorStep}u major)`,
                    `${preset} تقسيمات (${metrics.minorStep}u للمربع، ${metrics.majorStep}u رئيسي)`,
                  )}
                  title={`${metrics.majorStep}u ÷ ${preset} = ${metrics.minorStep}u`}
                  onClick={() => {
                    onUpdateSnapPreferences({
                      ...project.snapPreferences,
                      showGrid: true,
                      gridSpacing: metrics.majorStep,
                      gridSubdivisions: metrics.subdivisions,
                    });
                  }}
                  className={`flex flex-col items-center justify-center py-1 px-1 rounded-none border transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-accent-primary/15 border-accent-primary text-ink-primary'
                      : 'bg-surface-well border-line-default text-ink-secondary hover:border-[#59606F] hover:text-ink-primary'
                  }`}
                >
                  <span dir="ltr" className="text-[11px] font-mono font-bold tabular-nums leading-tight">
                    {preset}
                  </span>
                  <span
                    dir="ltr"
                    className={`text-[9px] font-mono tabular-nums leading-tight ${
                      isActive ? 'text-accent-primary' : 'text-ink-subtle'
                    }`}
                  >
                    {metrics.minorStep}u
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 pt-0.5">
          <div className="space-y-0.5">
            <label htmlFor="grid-spacing-u" className="block text-[10px] text-ink-muted">
              {tr('Grid Major', 'الشبكة الرئيسية')}
            </label>
            <StudioNumberInput
              id="grid-spacing-u"
              size="xs"
              min={resolvedGrid.subdivisions}
              max={maxMajorForSubs}
              step={resolvedGrid.subdivisions}
              stepperStep={resolvedGrid.subdivisions}
              unit="u"
              value={majorDraft}
              onChange={(e) => {
                const raw = e.target.value;
                setMajorDraft(raw);
                const parsed = Number(raw);
                if (
                  raw.trim() !== '' &&
                  Number.isFinite(parsed) &&
                  parsed >= resolvedGrid.subdivisions &&
                  parsed <= maxMajorForSubs &&
                  parsed % resolvedGrid.subdivisions === 0
                ) {
                  onUpdateSnapPreferences({
                    ...project.snapPreferences,
                    gridSpacing: parsed,
                    gridSubdivisions: resolvedGrid.subdivisions,
                  });
                }
              }}
              onBlur={() => commitMajorSpacing(majorDraft)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitMajorSpacing(majorDraft);
                }
              }}
            />
          </div>
          <div className="space-y-0.5">
            <label htmlFor="grid-subdiv" className="block text-[10px] text-ink-muted">
              {tr('Subdivisions', 'التقسيمات الفرعية')}
            </label>
            <StudioNumberInput
              id="grid-subdiv"
              size="xs"
              min={1}
              max={16}
              value={resolvedGrid.subdivisions}
              onChange={(e) => {
                const nextSubs = clampGridSubdivisions(Number(e.target.value) || 1);
                const nextMajor = snapGridSpacingToIntegerSubdivision(
                  resolvedGrid.majorStep,
                  nextSubs,
                  512,
                );
                onUpdateSnapPreferences({
                  ...project.snapPreferences,
                  gridSpacing: nextMajor,
                  gridSubdivisions: nextSubs,
                });
              }}
            />
          </div>
        </div>

        <div
          role="group"
          aria-label={tr('Grid density scale', 'مقياس كثافة الشبكة')}
          className="studio-segmented w-full h-6"
        >
          <button
            type="button"
            data-testid="grid-scale-halve"
            disabled={resolvedGrid.minorStep <= 1}
            onClick={() => applyScaleAction('halve')}
            title={tr('Halve cell size (integer floor >= 1u)', 'تصغير حجم المربع للنصف (حتى 1u)')}
            className="flex-1 h-full px-1 text-[10.5px] font-mono text-ink-secondary hover:bg-surface-elevated hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <span dir="ltr">÷2</span>
          </button>
          <button
            type="button"
            data-testid="grid-scale-double"
            disabled={resolvedGrid.majorStep * 2 > 512}
            onClick={() => applyScaleAction('double')}
            title={tr('Double cell size', 'مضاعفة حجم المربع')}
            className="flex-1 h-full px-1 text-[10.5px] font-mono text-ink-secondary hover:bg-surface-elevated hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <span dir="ltr">×2</span>
          </button>
          <button
            type="button"
            data-testid="grid-scale-unit"
            aria-pressed={resolvedGrid.minorStep === 1}
            onClick={() => applyScaleAction('unit')}
            title={tr('Exact 1u OpenType unit grid', 'شبكة دقة 1u (أصغر وحدة صحيحة)')}
            className={`flex-1 h-full px-1 text-[10.5px] font-mono font-semibold transition-colors cursor-pointer ${
              resolvedGrid.minorStep === 1
                ? 'bg-accent-primary/15 text-accent-primary'
                : 'text-ink-secondary hover:bg-surface-elevated hover:text-white'
            }`}
          >
            <span dir="ltr">1u</span>
          </button>
          <button
            type="button"
            data-testid="grid-scale-reset"
            disabled={resolvedGrid.majorStep === defaultMajor}
            onClick={() => applyScaleAction('reset')}
            title={tr(`Reset major to ${defaultMajor}u`, `استعادة الرئيسي إلى ${defaultMajor}u`)}
            className="flex-1 h-full px-1 text-[10px] text-ink-secondary hover:bg-surface-elevated hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer truncate"
          >
            {tr('Reset', 'افتراضي')}
          </button>
        </div>

        <div
          data-testid="grid-integer-summary"
          className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 px-2 py-1 bg-surface-well border border-surface-hover text-[10px] font-mono tabular-nums"
        >
          <span className="text-ink-muted">
            {tr('Cell', 'المربع')}{' '}
            <strong dir="ltr" className="text-ink-primary font-semibold">
              {resolvedGrid.minorStep}u
            </strong>
          </span>
          {resolvedGrid.hasExactCenter && resolvedGrid.centerOffset !== null ? (
            <span className="text-ink-muted">
              {tr('Mid', 'الوسط')}{' '}
              <strong dir="ltr" className="text-accent-primary font-semibold">
                {resolvedGrid.centerOffset}u
              </strong>
            </span>
          ) : (
            <span className="text-[#D4A24C]">
              {tr('No center line', 'بلا خط وسط')}
            </span>
          )}
          {resolvedGrid.microStep !== null ? (
            <span
              data-testid="grid-micro-active-badge"
              className="text-accent-primary"
              title={tr(
                'Zoom-adaptive micro-grid active (snapping automatically refined)',
                'شبكة تفصيلية تلقائية نشطة مع التكبير (الالتقاط مُعدّل تلقائياً)',
              )}
            >
              {tr('Micro', 'دقيق')}{' '}
              <strong dir="ltr" className="font-bold">
                {resolvedGrid.microStep}u
              </strong>
            </span>
          ) : (
            <span dir="ltr" className="text-ink-subtle">
              {resolvedGrid.majorStep}÷{resolvedGrid.subdivisions}
            </span>
          )}
        </div>
      </div>

      <div className="space-y-2 pt-3 border-t border-line-default">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary">
            {tr('Snap Targets & Priority', 'أهداف الالتقاط والأولوية')}
          </h3>
          <span className="text-[10px] text-ink-muted">{tr('Top = Highest', 'الأعلى = الأهم')}</span>
        </div>

        <div className="divide-y divide-surface-hover border border-line-default rounded-none bg-surface-well">
          {project.snapPreferences.priorityOrder.map((target, idx) => (
            <div
              key={target}
              data-testid={`snap-target-row-${target}`}
              className="px-2 py-1 flex items-center justify-between gap-2"
            >
              <label className="flex items-center gap-2 cursor-pointer min-w-0">
                <StudioCheckbox
                  checked={project.snapPreferences.targets[target]}
                  onChange={() => onToggleSnapTarget(target)}
                />
                <span className="text-[11px] text-ink-primary truncate">
                  {idx + 1}. {localizeSnapTarget(target, locale)}
                </span>
              </label>
              <div className="studio-segmented h-5 shrink-0">
                <StudioTooltip label={tr('Move priority up', 'رفع الأولوية')} side="left">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => onMoveSnapPriority(idx, -1)}
                    aria-label={tr(
                      `Increase priority for ${localizeSnapTarget(target, locale)}`,
                      `رفع أولوية ${localizeSnapTarget(target, locale)}`,
                    )}
                    className="w-5 h-full inline-flex items-center justify-center text-ink-secondary hover:bg-surface-elevated hover:text-white disabled:opacity-25 cursor-pointer disabled:cursor-not-allowed transition-colors"
                  >
                    <ArrowUp weight="bold" className="w-2.5 h-2.5" />
                  </button>
                </StudioTooltip>
                <StudioTooltip label={tr('Move priority down', 'خفض الأولوية')} side="left">
                  <button
                    type="button"
                    disabled={idx === project.snapPreferences.priorityOrder.length - 1}
                    onClick={() => onMoveSnapPriority(idx, 1)}
                    aria-label={tr(
                      `Decrease priority for ${localizeSnapTarget(target, locale)}`,
                      `خفض أولوية ${localizeSnapTarget(target, locale)}`,
                    )}
                    className="w-5 h-full inline-flex items-center justify-center text-ink-secondary hover:bg-surface-elevated hover:text-white disabled:opacity-25 cursor-pointer disabled:cursor-not-allowed transition-colors"
                  >
                    <ArrowDown weight="bold" className="w-2.5 h-2.5" />
                  </button>
                </StudioTooltip>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-2.5 pt-3 border-t border-line-default">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary">
            {tr(`User Guides (${allGuides.length})`, `الأدلة اليدوية (${allGuides.length})`)}
          </h3>
          <span className="text-[10px] text-ink-muted">
            {tr('Or drag from rulers', 'أو اسحب من المساطر')}
          </span>
        </div>

        <div className="bg-surface-well border border-line-default rounded-none p-2 space-y-2">
          <div className="grid grid-cols-3 gap-1.5">
            <StudioSelect
              size="xs"
              data-testid="guide-orientation-select"
              wrapperClassName="w-full"
              aria-label={tr('New guide orientation', 'اتجاه الدليل الجديد')}
              value={newGuideDraft.orientation}
              onChange={(e) =>
                onSetNewGuideDraft((prev) => ({
                  ...prev,
                  orientation: e.target.value as 'horizontal' | 'vertical' | 'angled',
                  angleDeg: prev.angleDeg || String(DEFAULT_ANGLED_GUIDE_DEG),
                  originY: prev.originY ?? '0',
                }))
              }
            >
              <option value="vertical">{tr('Vertical', 'عمودي')}</option>
              <option value="horizontal">{tr('Horizontal', 'أفقي')}</option>
              <option value="angled">{tr('Angled', 'مائل بزاوية')}</option>
            </StudioSelect>

            <StudioNumberInput
              size="xs"
              data-testid="guide-position-input"
              step={10}
              aria-label={
                newGuideDraft.orientation === 'angled'
                  ? tr('New angled guide anchor X in font units', 'إحداثي X لنقطة ارتكاز الدليل المائل')
                  : tr('New guide position in font units', 'موضع الدليل بوحدات الخط')
              }
              value={newGuideDraft.position}
              onChange={(e) =>
                onSetNewGuideDraft((prev) => ({ ...prev, position: e.target.value }))
              }
            />

            <StudioSelect
              size="xs"
              data-testid="guide-scope-select"
              wrapperClassName="w-full"
              aria-label={tr('New guide scope', 'نطاق الدليل الجديد')}
              value={newGuideDraft.scope}
              onChange={(e) =>
                onSetNewGuideDraft((prev) => ({
                  ...prev,
                  scope: e.target.value as 'project' | 'glyph',
                }))
              }
            >
              <option value="project">{tr('Project', 'المشروع')}</option>
              <option value="glyph">{tr('Glyph', 'الحرف')}</option>
            </StudioSelect>
          </div>

          {newGuideDraft.orientation === 'angled' && (
            <div className="space-y-1.5 pt-1 border-t border-surface-hover">
              <div className="grid grid-cols-2 gap-1.5">
                <div className="space-y-0.5">
                  <label htmlFor="new-guide-angle" className="block text-[10px] text-ink-muted">
                    {tr('Angle (°)', 'الزاوية (°)')}
                  </label>
                  <StudioNumberInput
                    id="new-guide-angle"
                    data-testid="guide-angle-input"
                    size="xs"
                    min={0}
                    max={179.9}
                    step={1}
                    unit="°"
                    value={newGuideDraft.angleDeg ?? String(DEFAULT_ANGLED_GUIDE_DEG)}
                    onChange={(e) =>
                      onSetNewGuideDraft((prev) => ({ ...prev, angleDeg: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-0.5">
                  <label htmlFor="new-guide-origin-y" className="block text-[10px] text-ink-muted">
                    {tr('Anchor Y (u)', 'الارتكاز Y')}
                  </label>
                  <StudioNumberInput
                    id="new-guide-origin-y"
                    data-testid="guide-origin-y-input"
                    size="xs"
                    step={10}
                    value={newGuideDraft.originY ?? '0'}
                    onChange={(e) =>
                      onSetNewGuideDraft((prev) => ({ ...prev, originY: e.target.value }))
                    }
                  />
                </div>
              </div>
              <div className="flex items-center flex-wrap gap-1">
                {CALLIGRAPHY_ANGLE_PRESETS.map((preset) => {
                  const active =
                    Math.abs(
                      Number(newGuideDraft.angleDeg ?? DEFAULT_ANGLED_GUIDE_DEG) - preset.angleDeg,
                    ) < 0.05;
                  return (
                    <button
                      key={preset.angleDeg}
                      type="button"
                      data-testid={`guide-angle-preset-${preset.angleDeg}`}
                      title={preset.label}
                      onClick={() =>
                        onSetNewGuideDraft((prev) => ({
                          ...prev,
                          angleDeg: String(preset.angleDeg),
                        }))
                      }
                      className={`px-1.5 py-0.5 text-[10px] font-mono rounded-none cursor-pointer transition-colors ${
                        active
                          ? 'bg-status-info text-[#0E1726] font-bold'
                          : 'studio-btn text-ink-secondary hover:text-white'
                      }`}
                    >
                      {preset.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              dir="auto"
              placeholder={tr('Optional label', 'تسمية اختيارية')}
              value={newGuideDraft.label}
              onChange={(e) =>
                onSetNewGuideDraft((prev) => ({ ...prev, label: e.target.value }))
              }
              className={`flex-1 min-w-0 h-6 px-2 text-[11px] ${STUDIO_TEXT_INPUT_BASE}`}
            />
            <button
              type="button"
              data-testid="guide-add-btn"
              onClick={onAddGuideManual}
              className="studio-btn-primary h-6 inline-flex items-center gap-1 px-2 text-[11px] rounded-none cursor-pointer whitespace-nowrap"
            >
              <Plus weight="bold" className="w-3 h-3" />
              {tr('Add', 'إضافة')}
            </button>
          </div>
        </div>

        {allGuides.length === 0 ? (
          <p className="text-[11px] text-ink-muted">
            {tr('No guides · drag from rulers', 'لا توجد أدلة · اسحب من المساطر')}
          </p>
        ) : (
          <div className="space-y-1">
            {allGuides.map((g) => (
              <div
                key={g.id}
                data-testid={`guide-item-${g.id}`}
                className="bg-surface-well border border-line-default rounded-none px-1.5 py-1 flex items-center justify-between gap-1"
              >
                <div className="min-w-0 flex-1 flex items-center gap-1">
                  <span
                    dir="ltr"
                    className={`w-3 text-center text-[10px] font-mono font-bold uppercase shrink-0 ${
                      g.orientation === 'angled'
                        ? 'text-status-info'
                        : g.scope === 'project'
                          ? 'text-accent-primary'
                          : 'text-ink-primary'
                    }`}
                    title={
                      g.orientation === 'angled'
                        ? `X ${g.position}, Y ${g.originY ?? 0}`
                        : undefined
                    }
                  >
                    {g.orientation === 'angled' ? '∠' : g.orientation === 'vertical' ? 'V' : 'H'}
                  </span>
                  {g.orientation === 'angled' ? (
                    <>
                      <StudioNumberInput
                        size="2xs"
                        prefix="∠"
                        data-testid={`guide-item-angle-${g.id}`}
                        step={1}
                        min={0}
                        max={179.9}
                        unit="°"
                        disabled={g.locked}
                        value={getAngledGuideAngleDeg(g)}
                        className="w-[68px]"
                        aria-label={tr(`Angle for ${g.label}`, `زاوية الدليل ${g.label}`)}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (Number.isFinite(val)) {
                            onUpdateGuide(g, { angleDeg: normalizeGuideAngle(val) });
                          }
                        }}
                      />
                      <StudioNumberInput
                        size="2xs"
                        prefix="X"
                        step={10}
                        disabled={g.locked}
                        value={g.position}
                        className="w-[62px]"
                        aria-label={tr(`Anchor X for ${g.label}`, `موضع X للدليل ${g.label}`)}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (Number.isFinite(val)) {
                            onUpdateGuide(g, { position: Math.round(val) });
                          }
                        }}
                      />
                    </>
                  ) : (
                    <StudioNumberInput
                      size="2xs"
                      step={5}
                      disabled={g.locked}
                      value={g.position}
                      className="w-[74px]"
                      aria-label={tr(`Position for ${g.label}`, `موضع الدليل ${g.label}`)}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) {
                          onUpdateGuide(g, { position: Math.round(val) });
                        }
                      }}
                    />
                  )}
                  <StudioTooltip
                    label={tr('Switch Project / Glyph scope', 'تبديل نطاق المشروع / الحرف')}
                    side="left"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateGuide(g, {
                          scope: g.scope === 'project' ? 'glyph' : 'project',
                        })
                      }
                      className="studio-btn h-[22px] px-1.5 text-[10px] rounded-none cursor-pointer truncate"
                    >
                      {g.scope === 'project' ? tr('Proj', 'مشروع') : tr('Glyph', 'حرف')}
                    </button>
                  </StudioTooltip>
                </div>

                <div className="studio-segmented h-[22px] shrink-0">
                  <StudioTooltip
                    label={g.visible ? tr('Hide guide', 'إخفاء الدليل') : tr('Show guide', 'إظهار الدليل')}
                    side="left"
                  >
                    <button
                      type="button"
                      onClick={() => onUpdateGuide(g, { visible: !g.visible })}
                      aria-label={
                        g.visible ? tr('Hide guide', 'إخفاء الدليل') : tr('Show guide', 'إظهار الدليل')
                      }
                      className="w-[22px] h-full inline-flex items-center justify-center hover:bg-surface-elevated cursor-pointer transition-colors"
                    >
                      {g.visible ? (
                        <Eye weight="regular" className="w-3 h-3 text-accent-primary" />
                      ) : (
                        <EyeSlash weight="regular" className="w-3 h-3 text-ink-dim" />
                      )}
                    </button>
                  </StudioTooltip>
                  <StudioTooltip
                    label={g.locked ? tr('Unlock guide', 'فتح قفل الدليل') : tr('Lock guide', 'قفل الدليل')}
                    side="left"
                  >
                    <button
                      type="button"
                      onClick={() => onUpdateGuide(g, { locked: !g.locked })}
                      aria-label={
                        g.locked ? tr('Unlock guide', 'فتح قفل الدليل') : tr('Lock guide', 'قفل الدليل')
                      }
                      className="w-[22px] h-full inline-flex items-center justify-center hover:bg-surface-elevated cursor-pointer transition-colors"
                    >
                      {g.locked ? (
                        <Lock weight="fill" className="w-3 h-3 text-status-warn-soft" />
                      ) : (
                        <LockOpen weight="regular" className="w-3 h-3 text-ink-muted" />
                      )}
                    </button>
                  </StudioTooltip>
                  <StudioTooltip label={tr('Delete guide', 'حذف الدليل')} side="left">
                    <button
                      type="button"
                      onClick={() => onDeleteGuide(g)}
                      aria-label={tr('Delete guide', 'حذف الدليل')}
                      className="w-[22px] h-full inline-flex items-center justify-center text-ink-muted hover:bg-status-danger-surface hover:text-status-danger-soft cursor-pointer transition-colors"
                    >
                      <Trash weight="regular" className="w-3 h-3" />
                    </button>
                  </StudioTooltip>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
