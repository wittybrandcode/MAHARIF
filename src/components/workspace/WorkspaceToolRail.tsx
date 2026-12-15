import {
  ArrowsClockwise,
  ArrowsLeftRight,
  ArrowsOutSimple,
  Columns,
  Eye,
  EyeSlash,
  GridFour,
  Magnet,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  SidebarSimple,
  Sparkle,
  SquaresFour,
  Stack,
  Target,
  UploadSimple,
  WaveSine,
} from '@phosphor-icons/react';
import {
  buildGridSubdivisionPreset,
  GRID_SUBDIVISION_PRESETS,
  resolveIntegerGridMetrics,
  type GridSubdivisionPreset,
} from '../../domain/fontUnits';
import type { GlyphDefinition, UnitsPerEm } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { StudioTooltip } from '../StudioTooltip';
import type { ActiveTool } from './workspaceTypes';

interface WorkspaceToolRailProps {
  glyph: GlyphDefinition;
  effectiveTool: ActiveTool;
  unitsPerEm?: UnitsPerEm;
  gridSpacing?: number;
  gridSubdivisions?: number;
  showGrid: boolean;
  snapEnabled: boolean;
  altPressed: boolean;
  wireframeMode: boolean;
  showDimensions: boolean;
  showCrosshair: boolean;
  showCurvatureComb: boolean;
  showReferenceGhost: boolean;
  showContextPreview: boolean;
  showMarkCloud?: boolean;
  zoomPercent: number;
  inspectorCollapsed?: boolean;
  inspectorDrawerOpen?: boolean;
  onToggleGrid: () => void;
  onApplyGridPreset?: (preset: GridSubdivisionPreset) => void;
  onToggleSnap: () => void;
  onToggleWireframe: () => void;
  onToggleDimensions: () => void;
  onToggleCrosshair: () => void;
  onToggleCurvatureComb: () => void;
  onToggleReferenceGhost: () => void;
  onToggleContextPreview: () => void;
  onToggleMarkCloud?: () => void;
  onZoomByFactor: (factor: number) => void;
  onFitGlyph: () => void;
  onFitWidth: () => void;
  onZoomHundredPercent: () => void;
  onOpenImportModal: (glyphId: string) => void;
  onToggleInspectorCollapsed?: () => void;
  onToggleInspectorDrawer?: () => void;
  onGoToInventory: () => void;
}

export function WorkspaceToolRail({
  glyph,
  effectiveTool,
  unitsPerEm = 1000,
  gridSpacing = 120,
  gridSubdivisions = 6,
  showGrid,
  snapEnabled,
  altPressed,
  wireframeMode,
  showDimensions,
  showCrosshair,
  showCurvatureComb,
  showReferenceGhost,
  showContextPreview,
  showMarkCloud = false,
  zoomPercent,
  inspectorCollapsed = false,
  inspectorDrawerOpen = false,
  onToggleGrid,
  onApplyGridPreset,
  onToggleSnap,
  onToggleWireframe,
  onToggleDimensions,
  onToggleCrosshair,
  onToggleCurvatureComb,
  onToggleReferenceGhost,
  onToggleContextPreview,
  onToggleMarkCloud,
  onZoomByFactor,
  onFitGlyph,
  onFitWidth,
  onZoomHundredPercent,
  onOpenImportModal,
  onToggleInspectorCollapsed,
  onToggleInspectorDrawer,
  onGoToInventory,
}: WorkspaceToolRailProps) {
  const { locale, tr } = useUiLocale();
  const resolvedGrid = resolveIntegerGridMetrics(gridSpacing, gridSubdivisions);

  const toolLabel = (() => {
    switch (effectiveTool) {
      case 'nodes':
        return tr('Node Editor (N)', 'محرر العقد (N)');
      case 'pen':
        return tr('Pen Bezier (P)', 'أداة القلم (P)');
      case 'calligraphy':
        return tr('Calligraphic Nib (Q)', 'قلم الخط العربي (Q)');
      case 'width':
        return tr('Width Tool (W)', 'أداة السماكة (W)');
      case 'shapes':
        return tr('Shapes & Nuqta (R)', 'الأشكال والنقطة (R)');
      case 'knife':
        return tr('Knife Slice (K)', 'أداة السكين (K)');
      case 'anchor':
        return tr('Anchors (A)', 'نقاط الربط (A)');
      case 'measure':
        return tr('Measure Caliper (M)', 'أداة القياس (M)');
      case 'pan':
        return tr('Pan Canvas (H)', 'تحريك اللوحة (H)');
      case 'select':
      default:
        return tr('Select & Transform (V)', 'التحديد والتحويل (V)');
    }
  })();

  return (
    <div
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      aria-label={tr('Workspace context options bar', 'شريط خيارات مساحة الرسم السياقي')}
      data-testid="workspace-tool-bar"
      className="h-[34px] shrink-0 bg-[#242830] border-b border-[#434853] px-2.5 flex items-center justify-between gap-2 select-none overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {/* Left/Start Cluster: Active Tool Status + Canvas Display Overlays */}
      <div className="flex items-center gap-1 shrink-0">
        <span className="hidden md:inline-flex items-center px-2 h-[24px] bg-[#16181D] border border-[#434853] rounded-none text-[10.5px] font-medium text-[#DCE0E8] me-1">
          {toolLabel}
        </span>

        <StudioTooltip label={tr('Toggle Grid', 'إظهار/إخفاء الشبكة')} shortcut="G" side="bottom">
          <button
            type="button"
            onClick={onToggleGrid}
            aria-label="Toggle Grid"
            aria-pressed={showGrid}
            className={`w-[24px] h-[24px] shrink-0 flex items-center justify-center rounded-none cursor-pointer ${
              showGrid ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            <GridFour weight="fill" className="w-3.5 h-3.5" />
          </button>
        </StudioTooltip>

        {onApplyGridPreset && (
          <div
            dir="ltr"
            role="group"
            data-testid="toolbar-grid-presets"
            aria-label={tr('Grid subdivision presets', 'تقسيمات الشبكة السريعة')}
            className="h-[24px] flex items-stretch bg-[#16181D] border border-[#434853] divide-x divide-[#3A3E47] rounded-none overflow-hidden shrink-0"
          >
            {GRID_SUBDIVISION_PRESETS.map((preset) => {
              const presetMetrics = buildGridSubdivisionPreset(
                preset,
                unitsPerEm,
                resolvedGrid.majorStep,
              );
              const isActive = showGrid && resolvedGrid.subdivisions === preset;
              return (
                <StudioTooltip
                  key={preset}
                  label={tr(
                    `Grid ${preset}×${preset} · ${presetMetrics.minorStep}u cell (${presetMetrics.majorStep}u major)`,
                    `شبكة ${preset}×${preset} · ${presetMetrics.minorStep}u للمربع (${presetMetrics.majorStep}u رئيسي)`,
                  )}
                  side="bottom"
                >
                  <button
                    type="button"
                    data-testid={`toolbar-grid-preset-${preset}`}
                    aria-pressed={isActive}
                    aria-label={tr(
                      `Grid ${preset} subdivisions (${presetMetrics.minorStep}u cell)`,
                      `شبكة ${preset} تقسيمات (${presetMetrics.minorStep}u للمربع)`,
                    )}
                    onClick={() => onApplyGridPreset(preset)}
                    className={`h-full min-w-[22px] px-1.5 text-[10.5px] font-mono tabular-nums transition-colors cursor-pointer flex items-center justify-center ${
                      isActive
                        ? 'bg-[#8CC63F]/20 text-[#8CC63F] font-bold'
                        : 'text-[#B8BEC9] hover:bg-[#2C3038] hover:text-white'
                    }`}
                  >
                    {preset}
                  </button>
                </StudioTooltip>
              );
            })}
          </div>
        )}

        <StudioTooltip label={tr('Toggle Snapping (Alt bypasses)', 'تفعيل الالتقاط (Alt للتجاوز)')} shortcut="S" side="bottom">
          <button
            type="button"
            onClick={onToggleSnap}
            aria-label="Toggle Snapping"
            aria-pressed={snapEnabled}
            className={`w-[24px] h-[24px] shrink-0 flex items-center justify-center rounded-none cursor-pointer ${
              snapEnabled && !altPressed ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            <Magnet weight="fill" className="w-3.5 h-3.5" />
          </button>
        </StudioTooltip>

        <div className="w-px h-3.5 bg-[#434853] mx-0.5 shrink-0" aria-hidden="true" />

        <StudioTooltip label={tr('Wireframe Contour Mode', 'وضع الخطوط الهيكلية Wireframe')} shortcut="Shift+W" side="bottom">
          <button
            type="button"
            data-testid="workspace-toggle-wireframe"
            onClick={onToggleWireframe}
            aria-label="Toggle Wireframe Mode"
            aria-pressed={wireframeMode}
            className={`w-[24px] h-[24px] shrink-0 flex items-center justify-center rounded-none cursor-pointer ${
              wireframeMode ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            <Stack weight="fill" className="w-3.5 h-3.5" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('LSB / Width / RSB Dimension Brackets', 'عرض أبعاد LSB / Width / RSB')} shortcut="D" side="bottom">
          <button
            type="button"
            data-testid="workspace-toggle-dimensions"
            onClick={onToggleDimensions}
            aria-label="Toggle Metric Dimension Brackets"
            aria-pressed={showDimensions}
            className={`w-[24px] h-[24px] shrink-0 flex items-center justify-center rounded-none cursor-pointer ${
              showDimensions ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            <ArrowsLeftRight weight="fill" className="w-3.5 h-3.5" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Canvas Pointer Crosshair', 'مؤشر التقاطع Crosshair')} shortcut="C" side="bottom">
          <button
            type="button"
            data-testid="workspace-toggle-crosshair"
            onClick={onToggleCrosshair}
            aria-label="Toggle Canvas Crosshair"
            aria-pressed={showCrosshair}
            className={`w-[24px] h-[24px] shrink-0 flex items-center justify-center rounded-none cursor-pointer ${
              showCrosshair ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            <Target weight="fill" className="w-3.5 h-3.5" />
          </button>
        </StudioTooltip>

        <StudioTooltip
          label={tr('Curvature Comb & Curve Diagnostics', 'مشط الانحناء وتشخيص المنحنيات')}
          shortcut="Shift+C"
          side="bottom"
        >
          <button
            type="button"
            data-testid="workspace-toggle-curvature"
            onClick={onToggleCurvatureComb}
            aria-label={tr('Toggle Curvature Comb', 'تبديل مشط الانحناء')}
            aria-pressed={showCurvatureComb}
            className={`w-[24px] h-[24px] shrink-0 flex items-center justify-center rounded-none cursor-pointer ${
              showCurvatureComb ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            <WaveSine weight="bold" className="w-3.5 h-3.5" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Arabic Reference Ghost', 'المرجع العربي الشفاف')} side="bottom">
          <button
            type="button"
            onClick={onToggleReferenceGhost}
            aria-label={tr('Toggle Arabic Reference Ghost', 'تبديل المرجع العربي الشفاف')}
            aria-pressed={showReferenceGhost}
            className={`w-[24px] h-[24px] shrink-0 flex items-center justify-center rounded-none cursor-pointer ${
              showReferenceGhost ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            {showReferenceGhost ? (
              <Eye weight="fill" className="w-3.5 h-3.5" />
            ) : (
              <EyeSlash weight="fill" className="w-3.5 h-3.5" />
            )}
          </button>
        </StudioTooltip>

        <StudioTooltip
          label={tr('Arabic Joining Context & Seam Check', 'معاينة سياق الربط وفحص الوصلات')}
          shortcut="J"
          side="bottom"
        >
          <button
            type="button"
            data-testid="workspace-toggle-context"
            onClick={onToggleContextPreview}
            aria-label={tr('Toggle Arabic Joining Context Preview', 'تبديل معاينة سياق الربط العربي')}
            aria-pressed={showContextPreview}
            className={`w-[24px] h-[24px] shrink-0 flex items-center justify-center rounded-none cursor-pointer ${
              showContextPreview ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            <Columns weight="fill" className="w-3.5 h-3.5" />
          </button>
        </StudioTooltip>

        {onToggleMarkCloud && (
          <StudioTooltip
            label={tr('Mark Cloud Overlay & Collision Check', 'معاينة التشكيل الجماعي وفحص التصادم')}
            shortcut="Shift+M"
            side="bottom"
          >
            <button
              type="button"
              data-testid="workspace-toggle-mark-cloud"
              onClick={onToggleMarkCloud}
              aria-label={tr('Toggle Mark Cloud Overlay', 'تبديل معاينة التشكيل الجماعي')}
              aria-pressed={showMarkCloud}
              className={`w-[24px] h-[24px] shrink-0 flex items-center justify-center rounded-none cursor-pointer ${
                showMarkCloud ? 'studio-btn-active' : 'studio-btn'
              }`}
            >
              <Sparkle weight="fill" className="w-3.5 h-3.5" />
            </button>
          </StudioTooltip>
        )}
      </div>

      {/* Right/End Cluster: Zoom, Fit, Import/Replace SVG, Inspector & Inventory */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div
          dir="ltr"
          className="h-[24px] flex items-center bg-[#16181D] border border-[#434853] rounded-none overflow-hidden shrink-0"
        >
          <StudioTooltip label={tr('Zoom Out', 'تصغير')} shortcut="-" side="bottom">
            <button
              type="button"
              onClick={() => onZoomByFactor(0.8)}
              aria-label={tr('Zoom out', 'تصغير')}
              className="h-full px-1.5 studio-btn border-0 border-r border-[#434853] cursor-pointer"
            >
              <MagnifyingGlassMinus weight="fill" className="w-3 h-3" />
            </button>
          </StudioTooltip>
          <span
            data-testid="workspace-zoom-readout"
            className="px-1.5 text-[10.5px] font-mono tabular-nums text-[#DCE0E8] min-w-[40px] text-center"
          >
            {zoomPercent}%
          </span>
          <StudioTooltip label={tr('Zoom In', 'تكبير')} shortcut="+" side="bottom">
            <button
              type="button"
              onClick={() => onZoomByFactor(1.25)}
              aria-label={tr('Zoom in', 'تكبير')}
              className="h-full px-1.5 studio-btn border-0 border-l border-[#434853] cursor-pointer"
            >
              <MagnifyingGlassPlus weight="fill" className="w-3 h-3" />
            </button>
          </StudioTooltip>
        </div>

        <StudioTooltip label={tr('Fit Glyph', 'ملاءمة الحرف')} shortcut="0" side="bottom">
          <button
            type="button"
            onClick={onFitGlyph}
            aria-label={tr('Fit glyph', 'ملاءمة الحرف')}
            className="w-[24px] h-[24px] flex items-center justify-center studio-btn rounded-none cursor-pointer shrink-0"
          >
            <ArrowsOutSimple weight="fill" className="w-3 h-3" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Fit Advance Width', 'ملاءمة عرض التقدم')} side="bottom">
          <button
            type="button"
            onClick={onFitWidth}
            dir="ltr"
            className="h-[24px] px-1.5 text-[10.5px] font-mono studio-btn rounded-none cursor-pointer whitespace-nowrap shrink-0 hidden xl:inline-flex items-center"
          >
            AW
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('100% Scale', 'مقياس 100%')} shortcut="1" side="bottom">
          <button
            type="button"
            onClick={onZoomHundredPercent}
            dir="ltr"
            className="h-[24px] px-1.5 text-[10.5px] font-mono studio-btn rounded-none cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center"
          >
            1:1
          </button>
        </StudioTooltip>

        <div className="w-px h-3.5 bg-[#434853] mx-0.5 shrink-0" aria-hidden="true" />

        <StudioTooltip
          label={glyph.asset ? tr('Replace SVG Outline', 'استبدال رسم SVG') : tr('Import SVG Outline', 'استيراد رسم SVG')}
          side="bottom"
        >
          <button
            type="button"
            onClick={() => onOpenImportModal(glyph.id)}
            aria-label={glyph.asset ? tr('Replace SVG', 'استبدال SVG') : tr('Import SVG', 'استيراد SVG')}
            className="h-[24px] inline-flex items-center gap-1.5 px-2 text-[11px] studio-btn-primary rounded-none cursor-pointer whitespace-nowrap shrink-0"
          >
            {glyph.asset ? (
              <ArrowsClockwise weight="fill" className="w-3 h-3" />
            ) : (
              <UploadSimple weight="fill" className="w-3 h-3" />
            )}
            <span>{glyph.asset ? tr('Replace', 'استبدال') : tr('Import', 'استيراد')}</span>
          </button>
        </StudioTooltip>

        {onToggleInspectorCollapsed && (
          <StudioTooltip label={tr('Toggle Inspector Panel', 'إظهار/إخفاء لوحة المفتش')} shortcut="Ctrl+\" side="bottom">
            <button
              type="button"
              data-testid="workspace-inspector-collapse-toggle"
              aria-pressed={!inspectorCollapsed}
              aria-label={tr('Toggle inspector panel', 'تبديل لوحة المفتش')}
              onClick={onToggleInspectorCollapsed}
              className={`hidden lg:flex w-[24px] h-[24px] items-center justify-center rounded-none cursor-pointer shrink-0 ${
                !inspectorCollapsed ? 'studio-btn-active' : 'studio-btn'
              }`}
            >
              <SidebarSimple weight="fill" className="w-3.5 h-3.5" />
            </button>
          </StudioTooltip>
        )}

        {onToggleInspectorDrawer && (
          <StudioTooltip label={tr('Toggle Inspector Drawer', 'فتح/إغلاق لوحة المفتش')} side="bottom">
            <button
              type="button"
              data-testid="workspace-inspector-drawer-toggle"
              aria-expanded={inspectorDrawerOpen}
              aria-label={tr('Inspector', 'المفتش')}
              onClick={onToggleInspectorDrawer}
              className={`lg:hidden w-[24px] h-[24px] flex items-center justify-center rounded-none cursor-pointer shrink-0 ${
                inspectorDrawerOpen ? 'studio-btn-active' : 'studio-btn'
              }`}
            >
              <SidebarSimple weight="fill" className="w-3.5 h-3.5" />
            </button>
          </StudioTooltip>
        )}

        <StudioTooltip label={tr('Back to Glyph Inventory', 'العودة إلى مخزون الحروف')} side="bottom">
          <button
            type="button"
            onClick={onGoToInventory}
            aria-label={tr('Inventory', 'المخزون')}
            className="w-[24px] h-[24px] flex items-center justify-center studio-btn-elevated rounded-none cursor-pointer shrink-0"
          >
            <SquaresFour weight="fill" className="w-3.5 h-3.5" />
          </button>
        </StudioTooltip>
      </div>
    </div>
  );
}
