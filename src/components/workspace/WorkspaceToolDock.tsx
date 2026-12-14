import {
  ArrowUUpLeft,
  ArrowUUpRight,
  ArrowsOutLineHorizontal,
  BezierCurve,
  Crosshair,
  Cursor,
  Feather,
  Hand,
  PenNib,
  Ruler,
  Scissors,
  Shapes,
} from '@phosphor-icons/react';
import { useUiLocale } from '../../i18n/uiLocale';
import { StudioTooltip } from '../StudioTooltip';
import type { ActiveTool } from './workspaceTypes';

interface WorkspaceToolDockProps {
  effectiveTool: ActiveTool;
  showNodes: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onSelectTool: (tool: ActiveTool) => void;
  onToggleNodes: () => void;
  onSelectAnchorTool: () => void;
  onUndo: () => void;
  onRedo: () => void;
}

export function WorkspaceToolDock({
  effectiveTool,
  showNodes,
  canUndo,
  canRedo,
  onSelectTool,
  onToggleNodes,
  onSelectAnchorTool,
  onUndo,
  onRedo,
}: WorkspaceToolDockProps) {
  const { locale, tr } = useUiLocale();
  const tooltipSide = locale === 'ar' ? 'left' : 'right';

  return (
    <aside
      aria-label={tr('CAD drawing tools dock', 'شريط أدوات الرسم الجانبي')}
      data-testid="workspace-tool-dock"
      className="w-[48px] shrink-0 bg-[#242830] border-e border-[#434853] py-2 flex flex-col items-center justify-between gap-2 select-none"
    >
      <div className="flex flex-col items-center gap-1.5">
        <StudioTooltip label={tr('Select & Transform', 'تحديد وتحويل')} shortcut="V" side={tooltipSide}>
          <button
            type="button"
            onClick={() => onSelectTool('select')}
            aria-label="Select tool"
            aria-pressed={effectiveTool === 'select'}
            className={`w-[36px] h-[36px] flex items-center justify-center rounded-none cursor-pointer ${
              effectiveTool === 'select' ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            <Cursor weight="fill" className="w-5 h-5" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Direct Node & Bezier Editor', 'محرر العقد والمنحنيات')} shortcut="N" side={tooltipSide}>
          <button
            type="button"
            data-testid="workspace-toggle-nodes"
            onClick={onToggleNodes}
            aria-label="Node editing tool"
            aria-pressed={effectiveTool === 'nodes' || showNodes}
            className={`w-[36px] h-[36px] flex items-center justify-center rounded-none cursor-pointer ${
              effectiveTool === 'nodes'
                ? 'studio-btn-active'
                : showNodes
                  ? 'bg-[#1D2817] border border-[#4A6B29] text-[#8CC63F]'
                  : 'studio-btn'
            }`}
          >
            <BezierCurve weight="fill" className="w-5 h-5" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Pen Bezier Drawing Tool', 'أداة القلم لرسم المنحنيات')} shortcut="P" side={tooltipSide}>
          <button
            type="button"
            data-testid="workspace-tool-pen"
            onClick={() => onSelectTool('pen')}
            aria-label="Pen drawing tool"
            aria-pressed={effectiveTool === 'pen'}
            className={`w-[36px] h-[36px] flex items-center justify-center rounded-none cursor-pointer ${
              effectiveTool === 'pen' ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            <PenNib weight="fill" className="w-5 h-5" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Calligraphic Nib (Arabic Qalam)', 'قلم الخط العربي (القصبة)')} shortcut="Q" side={tooltipSide}>
          <button
            type="button"
            data-testid="workspace-tool-calligraphy"
            onClick={() => onSelectTool('calligraphy')}
            aria-label={tr('Calligraphic nib tool', 'أداة قلم الخط العربي')}
            aria-pressed={effectiveTool === 'calligraphy'}
            className={`w-[36px] h-[36px] flex items-center justify-center rounded-none cursor-pointer ${
              effectiveTool === 'calligraphy' ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            <Feather weight="fill" className="w-5 h-5" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Variable Width Tool (Live Spine)', 'أداة السماكة المتغيرة (السبلاين الحي)')} shortcut="W" side={tooltipSide}>
          <button
            type="button"
            data-testid="workspace-tool-width"
            onClick={() => onSelectTool('width')}
            aria-label={tr('Variable width tool', 'أداة السماكة المتغيرة')}
            aria-pressed={effectiveTool === 'width'}
            className={`w-[36px] h-[36px] flex items-center justify-center rounded-none cursor-pointer ${
              effectiveTool === 'width' ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            <ArrowsOutLineHorizontal weight="bold" className="w-5 h-5" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Shapes & Nuqta Primitives', 'أشكال هندسية ونقطة عربية')} shortcut="R" side={tooltipSide}>
          <button
            type="button"
            data-testid="workspace-tool-shapes"
            onClick={() => onSelectTool('shapes')}
            aria-label="Shape primitives tool"
            aria-pressed={effectiveTool === 'shapes'}
            className={`w-[36px] h-[36px] flex items-center justify-center rounded-none cursor-pointer ${
              effectiveTool === 'shapes' ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            <Shapes weight="fill" className="w-5 h-5" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Knife Slice Contours', 'أداة السكين لقص المسارات')} shortcut="K" side={tooltipSide}>
          <button
            type="button"
            data-testid="workspace-tool-knife"
            onClick={() => onSelectTool('knife')}
            aria-label="Knife slice tool"
            aria-pressed={effectiveTool === 'knife'}
            className={`w-[36px] h-[36px] flex items-center justify-center rounded-none cursor-pointer ${
              effectiveTool === 'knife' ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            <Scissors weight="fill" className="w-5 h-5" />
          </button>
        </StudioTooltip>

        <div className="w-6 h-px bg-[#434853] my-0.5" aria-hidden="true" />

        <StudioTooltip label={tr('Place & Edit Anchors', 'تحديد وتعديل نقاط الربط Anchors')} shortcut="A" side={tooltipSide}>
          <button
            type="button"
            data-testid="workspace-tool-anchor"
            onClick={onSelectAnchorTool}
            aria-label="Anchor tool"
            aria-pressed={effectiveTool === 'anchor'}
            className={`w-[36px] h-[36px] flex items-center justify-center rounded-none cursor-pointer ${
              effectiveTool === 'anchor' ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            <Crosshair weight="fill" className="w-5 h-5" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Caliper Measure Distance', 'أداة قياس المسافات')} shortcut="M" side={tooltipSide}>
          <button
            type="button"
            data-testid="workspace-tool-measure"
            onClick={() => onSelectTool('measure')}
            aria-label="Measure caliper tool"
            aria-pressed={effectiveTool === 'measure'}
            className={`w-[36px] h-[36px] flex items-center justify-center rounded-none cursor-pointer ${
              effectiveTool === 'measure' ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            <Ruler weight="fill" className="w-5 h-5" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Pan Canvas (Space)', 'تحريك لوحة الرسم (Space)')} shortcut="H" side={tooltipSide}>
          <button
            type="button"
            onClick={() => onSelectTool('pan')}
            aria-label="Pan tool"
            aria-pressed={effectiveTool === 'pan'}
            className={`w-[36px] h-[36px] flex items-center justify-center rounded-none cursor-pointer ${
              effectiveTool === 'pan' ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            <Hand weight="fill" className="w-5 h-5" />
          </button>
        </StudioTooltip>
      </div>

      {/* Bottom History Stack */}
      <div className="flex flex-col items-center gap-1.5 pt-2 border-t border-[#434853]">
        <StudioTooltip label={tr('Undo', 'تراجع')} shortcut="Ctrl+Z" side={tooltipSide}>
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo workspace edit"
            className="w-[36px] h-[32px] flex items-center justify-center studio-btn rounded-none disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            <ArrowUUpLeft weight="fill" className="w-[18px] h-[18px]" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Redo', 'إعادة')} shortcut="Ctrl+Shift+Z" side={tooltipSide}>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo workspace edit"
            className="w-[36px] h-[32px] flex items-center justify-center studio-btn rounded-none disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            <ArrowUUpRight weight="fill" className="w-[18px] h-[18px]" />
          </button>
        </StudioTooltip>
      </div>
    </aside>
  );
}
