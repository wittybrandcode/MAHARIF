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

  const toolBtnClass = (active: boolean) =>
    `w-[30px] h-[30px] flex items-center justify-center rounded-none cursor-pointer transition-colors ${
      active
        ? 'bg-accent-primary/[0.15] border border-accent-primary/35 text-accent-soft'
        : 'bg-transparent border border-transparent text-ink-muted hover:bg-white/[0.06] hover:text-ink-bright'
    }`;

  return (
    <aside
      aria-label={tr('CAD drawing tools dock', 'شريط أدوات الرسم الجانبي')}
      data-testid="workspace-tool-dock"
      className="w-[40px] shrink-0 bg-surface-well border-e border-white/[0.07] py-2 flex flex-col items-center justify-between gap-2 select-none"
    >
      <div className="flex flex-col items-center gap-1">
        <StudioTooltip label={tr('Select & Transform', 'تحديد وتحويل')} shortcut="V" side={tooltipSide}>
          <button
            type="button"
            onClick={() => onSelectTool('select')}
            aria-label="Select tool"
            aria-pressed={effectiveTool === 'select'}
            className={toolBtnClass(effectiveTool === 'select')}
          >
            <Cursor weight={effectiveTool === 'select' ? 'fill' : 'regular'} className="w-4 h-4" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Direct Node & Bezier Editor', 'محرر العقد والمنحنيات')} shortcut="N" side={tooltipSide}>
          <button
            type="button"
            data-testid="workspace-toggle-nodes"
            onClick={onToggleNodes}
            aria-label="Node editing tool"
            aria-pressed={effectiveTool === 'nodes' || showNodes}
            className={`w-[30px] h-[30px] flex items-center justify-center rounded-none cursor-pointer transition-colors ${
              effectiveTool === 'nodes'
                ? 'bg-accent-primary/[0.15] border border-accent-primary/35 text-accent-soft'
                : showNodes
                  ? 'bg-accent-primary/[0.09] border border-accent-primary/25 text-accent-primary'
                  : 'bg-transparent border border-transparent text-ink-muted hover:bg-white/[0.06] hover:text-ink-bright'
            }`}
          >
            <BezierCurve weight={effectiveTool === 'nodes' || showNodes ? 'fill' : 'regular'} className="w-4 h-4" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Pen Bezier Drawing Tool', 'أداة القلم لرسم المنحنيات')} shortcut="P" side={tooltipSide}>
          <button
            type="button"
            data-testid="workspace-tool-pen"
            onClick={() => onSelectTool('pen')}
            aria-label="Pen drawing tool"
            aria-pressed={effectiveTool === 'pen'}
            className={toolBtnClass(effectiveTool === 'pen')}
          >
            <PenNib weight={effectiveTool === 'pen' ? 'fill' : 'regular'} className="w-4 h-4" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Calligraphic Nib (Arabic Qalam)', 'قلم الخط العربي (القصبة)')} shortcut="Q" side={tooltipSide}>
          <button
            type="button"
            data-testid="workspace-tool-calligraphy"
            onClick={() => onSelectTool('calligraphy')}
            aria-label={tr('Calligraphic nib tool', 'أداة قلم الخط العربي')}
            aria-pressed={effectiveTool === 'calligraphy'}
            className={toolBtnClass(effectiveTool === 'calligraphy')}
          >
            <Feather weight={effectiveTool === 'calligraphy' ? 'fill' : 'regular'} className="w-4 h-4" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Variable Width Tool (Live Spine)', 'أداة السماكة المتغيرة (السبلاين الحي)')} shortcut="W" side={tooltipSide}>
          <button
            type="button"
            data-testid="workspace-tool-width"
            onClick={() => onSelectTool('width')}
            aria-label={tr('Variable width tool', 'أداة السماكة المتغيرة')}
            aria-pressed={effectiveTool === 'width'}
            className={toolBtnClass(effectiveTool === 'width')}
          >
            <ArrowsOutLineHorizontal weight={effectiveTool === 'width' ? 'bold' : 'regular'} className="w-4 h-4" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Shapes & Nuqta Primitives', 'أشكال هندسية ونقطة عربية')} shortcut="R" side={tooltipSide}>
          <button
            type="button"
            data-testid="workspace-tool-shapes"
            onClick={() => onSelectTool('shapes')}
            aria-label="Shape primitives tool"
            aria-pressed={effectiveTool === 'shapes'}
            className={toolBtnClass(effectiveTool === 'shapes')}
          >
            <Shapes weight={effectiveTool === 'shapes' ? 'fill' : 'regular'} className="w-4 h-4" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Knife Slice Contours', 'أداة السكين لقص المسارات')} shortcut="K" side={tooltipSide}>
          <button
            type="button"
            data-testid="workspace-tool-knife"
            onClick={() => onSelectTool('knife')}
            aria-label="Knife slice tool"
            aria-pressed={effectiveTool === 'knife'}
            className={toolBtnClass(effectiveTool === 'knife')}
          >
            <Scissors weight={effectiveTool === 'knife' ? 'fill' : 'regular'} className="w-4 h-4" />
          </button>
        </StudioTooltip>

        <div className="w-5 h-px bg-white/[0.08] my-1" aria-hidden="true" />

        <StudioTooltip label={tr('Place & Edit Anchors', 'تحديد وتعديل نقاط الربط Anchors')} shortcut="A" side={tooltipSide}>
          <button
            type="button"
            data-testid="workspace-tool-anchor"
            onClick={onSelectAnchorTool}
            aria-label="Anchor tool"
            aria-pressed={effectiveTool === 'anchor'}
            className={toolBtnClass(effectiveTool === 'anchor')}
          >
            <Crosshair weight={effectiveTool === 'anchor' ? 'fill' : 'regular'} className="w-4 h-4" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Caliper Measure Distance', 'أداة قياس المسافات')} shortcut="M" side={tooltipSide}>
          <button
            type="button"
            data-testid="workspace-tool-measure"
            onClick={() => onSelectTool('measure')}
            aria-label="Measure caliper tool"
            aria-pressed={effectiveTool === 'measure'}
            className={toolBtnClass(effectiveTool === 'measure')}
          >
            <Ruler weight={effectiveTool === 'measure' ? 'fill' : 'regular'} className="w-4 h-4" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Pan Canvas (Space)', 'تحريك لوحة الرسم (Space)')} shortcut="H" side={tooltipSide}>
          <button
            type="button"
            onClick={() => onSelectTool('pan')}
            aria-label="Pan tool"
            aria-pressed={effectiveTool === 'pan'}
            className={toolBtnClass(effectiveTool === 'pan')}
          >
            <Hand weight={effectiveTool === 'pan' ? 'fill' : 'regular'} className="w-4 h-4" />
          </button>
        </StudioTooltip>
      </div>

      {/* Bottom History Stack */}
      <div className="flex flex-col items-center gap-1 pt-2 border-t border-white/[0.07]">
        <StudioTooltip label={tr('Undo', 'تراجع')} shortcut="Ctrl+Z" side={tooltipSide}>
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo workspace edit"
            className="w-[30px] h-[26px] flex items-center justify-center studio-icon-btn rounded-none disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
          >
            <ArrowUUpLeft weight="bold" className="w-3.5 h-3.5" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Redo', 'إعادة')} shortcut="Ctrl+Shift+Z" side={tooltipSide}>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo workspace edit"
            className="w-[30px] h-[26px] flex items-center justify-center studio-icon-btn rounded-none disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
          >
            <ArrowUUpRight weight="bold" className="w-3.5 h-3.5" />
          </button>
        </StudioTooltip>
      </div>
    </aside>
  );
}
