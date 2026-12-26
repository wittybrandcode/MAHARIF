import {
  CANVAS_HANDLE_SIZE_OPTIONS,
  DEFAULT_GRID_SPACING_OPTIONS,
  DEFAULT_SNAP_TOLERANCE_OPTIONS,
  type CanvasHandleSize,
  type DefaultGridSpacingOption,
  type DefaultSnapToleranceOption,
  type StudioPreferences,
  type StudioPreferencesPatch,
} from '../../../domain/studioPreferences';
import { useUiLocale } from '../../../i18n/uiLocale';
import { StudioCheckbox } from '../../ui/StudioCheckbox';
import { StudioSegmentedControl } from '../../ui/StudioSegmentedControl';

interface PreferencesCanvasSectionProps {
  preferences: StudioPreferences;
  onUpdate: (patch: StudioPreferencesPatch) => void;
}

export function PreferencesCanvasSection({
  preferences,
  onUpdate,
}: PreferencesCanvasSectionProps) {
  const { tr } = useUiLocale();

  const handleNumericNudge = (
    field: 'nudgeSmall' | 'nudgeMedium' | 'nudgeLarge',
    rawValue: string,
  ) => {
    const parsed = Number.parseInt(rawValue, 10);
    if (!Number.isFinite(parsed)) return;
    onUpdate({ canvas: { [field]: parsed } });
  };

  return (
    <div className="space-y-4">
      {/* 3-Tier Nudge */}
      <section className="bg-surface-base border border-line-subtle p-3.5 space-y-3">
        <div>
          <div className="text-xs font-semibold text-ink-bright">
            {tr('3-Tier Keyboard Nudge (Font Units)', 'مسافات التحريك بالأسهم (وحدات الخط)')}
          </div>
          <div className="text-[11px] text-ink-muted mt-0.5">
            {tr(
              'Controls how far selected nodes, handles, or components move on Arrow keys.',
              'يحدد مقدار حركة النقاط أو المقابض أو المكوّنات عند الضغط على مفاتيح الأسهم.',
            )}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block space-y-1">
            <span className="text-[11px] text-ink-secondary flex items-center justify-between">
              <span>{tr('Fine (Arrow)', 'دقيق (الأسهم)')}</span>
              <span dir="ltr" className="font-mono text-[10px] text-ink-dim">1–50</span>
            </span>
            <input
              type="number"
              dir="ltr"
              min={1}
              max={50}
              data-testid="prefs-nudge-small"
              value={preferences.canvas.nudgeSmall}
              onChange={(e) => handleNumericNudge('nudgeSmall', e.target.value)}
              className="w-full h-8 px-2.5 bg-surface-well border border-line-default focus:border-accent-primary focus:outline-none text-xs font-mono tabular-nums text-ink-bright rounded-none"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] text-ink-secondary flex items-center justify-between">
              <span>{tr('Medium (Shift+Arrow)', 'متوسط (Shift+أسهم)')}</span>
              <span dir="ltr" className="font-mono text-[10px] text-ink-dim">1–200</span>
            </span>
            <input
              type="number"
              dir="ltr"
              min={1}
              max={200}
              data-testid="prefs-nudge-medium"
              value={preferences.canvas.nudgeMedium}
              onChange={(e) => handleNumericNudge('nudgeMedium', e.target.value)}
              className="w-full h-8 px-2.5 bg-surface-well border border-line-default focus:border-accent-primary focus:outline-none text-xs font-mono tabular-nums text-ink-bright rounded-none"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] text-ink-secondary flex items-center justify-between">
              <span>{tr('Large (Alt+Arrow)', 'كبير (Alt+أسهم)')}</span>
              <span dir="ltr" className="font-mono text-[10px] text-ink-dim">5–500</span>
            </span>
            <input
              type="number"
              dir="ltr"
              min={5}
              max={500}
              data-testid="prefs-nudge-large"
              value={preferences.canvas.nudgeLarge}
              onChange={(e) => handleNumericNudge('nudgeLarge', e.target.value)}
              className="w-full h-8 px-2.5 bg-surface-well border border-line-default focus:border-accent-primary focus:outline-none text-xs font-mono tabular-nums text-ink-bright rounded-none"
            />
          </label>
        </div>
      </section>

      {/* Handle Size, Grid Spacing & Snap Tolerance */}
      <div className="bg-surface-base border border-line-subtle divide-y divide-line-subtle/60">
        <div className="p-3.5 flex items-center justify-between gap-4 flex-wrap">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink-bright">
              {tr('Bezier Node & Handle Size', 'حجم نقاط ومقابض بيزييه')}
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5">
              {tr(
                'Scales on-curve nodes and off-curve control handles in real time.',
                'يكبّر أو يصغّر نقاط المسار ومقابض التحكم على لوحة الرسم مباشرة.',
              )}
            </div>
          </div>
          <StudioSegmentedControl<CanvasHandleSize>
            ariaLabel={tr('Bezier Node & Handle Size', 'حجم نقاط ومقابض بيزييه')}
            size="sm"
            value={preferences.canvas.handleSize}
            onChange={(handleSize) => onUpdate({ canvas: { handleSize } })}
            options={CANVAS_HANDLE_SIZE_OPTIONS.map((size) => ({
              value: size,
              label:
                size === 'compact'
                  ? tr('Compact', 'صغير')
                  : size === 'large'
                    ? tr('Large', 'كبير')
                    : tr('Standard', 'قياسي'),
              testId: `prefs-handle-size-${size}`,
            }))}
          />
        </div>

        <div className="p-3.5 flex items-center justify-between gap-4 flex-wrap">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink-bright">
              {tr('Default Grid Spacing (New Projects)', 'تباعد الشبكة الافتراضي (للمشاريع الجديدة)')}
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5">
              {tr(
                'Initial font-unit grid step applied when creating a new typeface project.',
                'خطوة الشبكة الأولية بوحدات الخط عند إنشاء مشروع خط جديد.',
              )}
            </div>
          </div>
          <StudioSegmentedControl<string>
            ariaLabel={tr('Default Grid Spacing', 'تباعد الشبكة الافتراضي')}
            size="sm"
            dir="ltr"
            value={String(preferences.canvas.defaultGridSpacing)}
            onChange={(val) =>
              onUpdate({
                canvas: { defaultGridSpacing: Number(val) as DefaultGridSpacingOption },
              })
            }
            options={DEFAULT_GRID_SPACING_OPTIONS.map((step) => ({
              value: String(step),
              label: `${step}u`,
              testId: `prefs-grid-spacing-${step}`,
            }))}
          />
        </div>

        <div className="p-3.5 flex items-center justify-between gap-4 flex-wrap">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink-bright">
              {tr('Default Magnetic Snap Tolerance', 'حساسية الالتقاط المغناطيسي الافتراضية')}
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5">
              {tr(
                'Screen-pixel capture radius for snapping nodes, anchors, and metrics in new projects.',
                'نطاق الالتقاط بالبكسل للنقاط والمرتكزات وخطوط المقاييس في المشاريع الجديدة.',
              )}
            </div>
          </div>
          <StudioSegmentedControl<string>
            ariaLabel={tr('Default Magnetic Snap Tolerance', 'حساسية الالتقاط المغناطيسي الافتراضية')}
            size="sm"
            dir="ltr"
            value={String(preferences.canvas.defaultSnapTolerancePx)}
            onChange={(val) =>
              onUpdate({
                canvas: { defaultSnapTolerancePx: Number(val) as DefaultSnapToleranceOption },
              })
            }
            options={DEFAULT_SNAP_TOLERANCE_OPTIONS.map((px) => ({
              value: String(px),
              label: `${px}px`,
              testId: `prefs-snap-tolerance-${px}`,
            }))}
          />
        </div>
      </div>

      {/* Geometry & Arabic Drawing Toggles */}
      <div className="bg-surface-base border border-line-subtle divide-y divide-line-subtle/60">
        <label className="p-3.5 flex items-start justify-between gap-4 cursor-pointer">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink-bright">
              {tr('Round Coordinates to Integers', 'تقريب الإحداثيات تلقائياً إلى أعداد صحيحة')}
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5">
              {tr(
                'Keeps Bezier nodes and anchors on integer font units for crisp OTF/TTF hinting.',
                'يحافظ على إحداثيات نقاط بيزييه والمرتكزات كأعداد صحيحة لتحسين جودة التصدير والتلميح.',
              )}
            </div>
          </div>
          <StudioCheckbox
            data-testid="prefs-toggle-round-integers"
            checked={preferences.canvas.roundCoordinatesToIntegers}
            onChange={(e) =>
              onUpdate({ canvas: { roundCoordinatesToIntegers: e.target.checked } })
            }
          />
        </label>

        <label className="p-3.5 flex items-start justify-between gap-4 cursor-pointer">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink-bright">
              {tr('Show Contextual Arabic Neighbors by Default', 'إظهار الحروف العربية المجاورة تلقائياً')}
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5">
              {tr(
                'Displays connected right/left Arabic neighbors around the active glyph when opening the workspace.',
                'يعرض الحروف المتصلة يمين ويسار الحرف النشط افتراضياً عند فتح مساحة الرسم.',
              )}
            </div>
          </div>
          <StudioCheckbox
            data-testid="prefs-toggle-default-neighbors"
            checked={preferences.canvas.defaultShowContextualNeighbors}
            onChange={(e) =>
              onUpdate({ canvas: { defaultShowContextualNeighbors: e.target.checked } })
            }
          />
        </label>

        <label className="p-3.5 flex items-start justify-between gap-4 cursor-pointer">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink-bright">
              {tr('Show Path Direction Arrows & Open Contour Warnings', 'إظهار أسهم اتجاه المسار وتحذيرات المسارات المفتوحة')}
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5">
              {tr(
                'Highlights contour winding direction and flags unclosed contours while drawing.',
                'يوضح اتجاه التفاف المسارات وينبّه للمسارات المفتوحة مباشرة أثناء الرسم.',
              )}
            </div>
          </div>
          <StudioCheckbox
            data-testid="prefs-toggle-direction-warnings"
            checked={
              preferences.canvas.defaultShowDirectionArrows &&
              preferences.canvas.defaultShowOpenContourWarnings
            }
            onChange={(e) =>
              onUpdate({
                canvas: {
                  defaultShowDirectionArrows: e.target.checked,
                  defaultShowOpenContourWarnings: e.target.checked,
                },
              })
            }
          />
        </label>

        <label className="p-3.5 flex items-start justify-between gap-4 cursor-pointer">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink-bright">
              {tr('Show Live Node Coordinates on Drag', 'إظهار إحداثيات النقطة أثناء السحب')}
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5">
              {tr(
                'Displays a floating (X, Y) font-unit readout badge next to active nodes while dragging.',
                'يعرض شارة إحداثيات (X, Y) مباشرة بجانب النقطة أو المقبض أثناء التحريك.',
              )}
            </div>
          </div>
          <StudioCheckbox
            data-testid="prefs-toggle-drag-coords"
            checked={preferences.canvas.showNodeCoordinatesOnDrag}
            onChange={(e) =>
              onUpdate({ canvas: { showNodeCoordinatesOnDrag: e.target.checked } })
            }
          />
        </label>

        <label className="p-3.5 flex items-start justify-between gap-4 cursor-pointer">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink-bright">
              {tr('Invert Mouse Wheel Zoom Direction', 'عكس اتجاه التكبير بعجلة الفأرة')}
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5">
              {tr(
                'Reverses zoom-in/zoom-out direction when scrolling with Ctrl/Cmd + Wheel.',
                'يعكس اتجاه التقريب والتبعيد عند استخدام عجلة الفأرة في مساحة الرسم.',
              )}
            </div>
          </div>
          <StudioCheckbox
            data-testid="prefs-toggle-invert-wheel"
            checked={preferences.canvas.invertWheelZoom}
            onChange={(e) => onUpdate({ canvas: { invertWheelZoom: e.target.checked } })}
          />
        </label>

        <label className="p-3.5 flex items-start justify-between gap-4 cursor-pointer">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink-bright">
              {tr('Enable Grid by Default in New Projects', 'تفعيل الشبكة افتراضياً في المشاريع الجديدة')}
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5">
              {tr(
                'Starts newly created font projects with the coordinate grid visible.',
                'يبدأ كل مشروع جديد مع إظهار شبكة الإحداثيات تلقائياً.',
              )}
            </div>
          </div>
          <StudioCheckbox
            data-testid="prefs-toggle-default-grid"
            checked={preferences.canvas.defaultShowGrid}
            onChange={(e) => onUpdate({ canvas: { defaultShowGrid: e.target.checked } })}
          />
        </label>
      </div>
    </div>
  );
}
