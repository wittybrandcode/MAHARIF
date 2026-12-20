import {
  ArrowSquareOut,
  CaretDown,
  CaretRight,
  Eye,
  EyeSlash,
  Lock,
  LockOpen,
  Target,
  Trash,
} from '@phosphor-icons/react';
import { ANCHOR_CLASS_META } from '../../../../domain/anchorEngine';
import type {
  Anchor,
  FontProject,
  GlyphComponentRef,
} from '../../../../domain/types';
import { useUiLocale } from '../../../../i18n/uiLocale';

interface LayerAnchorsAndComponentsSectionProps {
  project: FontProject;
  anchors: Anchor[];
  components: GlyphComponentRef[];
  selectedAnchorId: string | null;
  selectedComponentId: string | null;
  openAnchors: boolean;
  openComponents: boolean;
  onToggleOpenAnchors: () => void;
  onToggleOpenComponents: () => void;
  onSelectAnchorId: (id: string | null) => void;
  onUpdateAnchor: (anchorId: string, patch: Partial<Anchor>) => void;
  onDeleteAnchor: (anchorId: string) => void;
  onToggleAllAnchorsVisible: () => void;
  onSelectComponentId: (id: string | null) => void;
  onUpdateComponent: (compId: string, patch: Partial<GlyphComponentRef>) => void;
  onSelectGlyph: (glyphId: string) => void;
}

export function LayerAnchorsAndComponentsSection({
  project,
  anchors,
  components,
  selectedAnchorId,
  selectedComponentId,
  openAnchors,
  openComponents,
  onToggleOpenAnchors,
  onToggleOpenComponents,
  onSelectAnchorId,
  onUpdateAnchor,
  onDeleteAnchor,
  onToggleAllAnchorsVisible,
  onSelectComponentId,
  onUpdateComponent,
  onSelectGlyph,
}: LayerAnchorsAndComponentsSectionProps) {
  const { tr } = useUiLocale();
  const allAnchorsVisible = anchors.length > 0 && anchors.every((a) => a.visible !== false);

  return (
    <>
      <section
        data-testid="layers-section-anchors"
        className="border border-line-default bg-surface-panel"
      >
        <div className="px-2 py-1.5 bg-surface-raised flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={onToggleOpenAnchors}
            className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-primary cursor-pointer min-w-0"
          >
            {openAnchors ? (
              <CaretDown weight="bold" className="w-3 h-3 text-ink-muted shrink-0" />
            ) : (
              <CaretRight weight="bold" className="w-3 h-3 text-ink-muted shrink-0" />
            )}
            <Target weight="fill" className="w-3.5 h-3.5 text-status-warn shrink-0" />
            <span className="truncate">{tr('Anchors', 'نقاط الارتكاز')}</span>
            <span className="font-mono text-[10px] text-ink-muted">({anchors.length})</span>
          </button>
          {anchors.length > 0 && (
            <button
              type="button"
              title={
                allAnchorsVisible
                  ? tr('Hide all anchors', 'إخفاء كل النقاط')
                  : tr('Show all anchors', 'إظهار كل النقاط')
              }
              onClick={onToggleAllAnchorsVisible}
              className="p-1 text-ink-muted hover:text-ink-primary cursor-pointer"
            >
              {allAnchorsVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeSlash className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>

        {openAnchors && anchors.length > 0 && (
          <div className="divide-y divide-line-subtle">
            {anchors.map((anc) => {
              const meta = ANCHOR_CLASS_META[anc.anchorClass];
              const isVisible = anc.visible !== false;
              const isLocked = Boolean(anc.locked);
              const isSelected = selectedAnchorId === anc.id;

              return (
                <div
                  key={anc.id}
                  data-testid={`layer-anchor-row-${anc.name}`}
                  className={`px-2 py-1.5 flex items-center justify-between gap-1.5 ${
                    isSelected ? 'bg-accent-primary/12' : 'hover:bg-surface-raised'
                  } ${!isVisible ? 'opacity-50' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectAnchorId(anc.id)}
                    className="flex items-center gap-1.5 min-w-0 flex-1 text-start cursor-pointer"
                  >
                    <span
                      className="w-2 h-2 rotate-45 shrink-0"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span dir="ltr" className="font-mono text-[11px] text-ink-primary truncate">
                      {anc.name}
                    </span>
                    <span dir="ltr" className="text-[10px] font-mono text-ink-subtle shrink-0">
                      {anc.x}, {anc.y}
                    </span>
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      data-testid={`layer-anchor-visible-${anc.name}`}
                      onClick={() => onUpdateAnchor(anc.id, { visible: !isVisible })}
                      className={`p-1 cursor-pointer ${
                        isVisible ? 'text-ink-secondary hover:text-white' : 'text-ink-dim'
                      }`}
                    >
                      {isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeSlash className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      data-testid={`layer-anchor-lock-${anc.name}`}
                      onClick={() => onUpdateAnchor(anc.id, { locked: !isLocked })}
                      className={`p-1 cursor-pointer ${
                        isLocked ? 'text-status-warn' : 'text-ink-dim hover:text-ink-primary'
                      }`}
                    >
                      {isLocked ? (
                        <Lock weight="fill" className="w-3.5 h-3.5" />
                      ) : (
                        <LockOpen className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      data-testid={`layer-anchor-delete-${anc.name}`}
                      title={tr('Delete anchor', 'حذف النقطة')}
                      onClick={() => onDeleteAnchor(anc.id)}
                      className="p-1 text-ink-muted hover:text-status-danger cursor-pointer"
                    >
                      <Trash className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section
        data-testid="layers-section-components"
        className="border border-line-default bg-surface-panel"
      >
        <button
          type="button"
          onClick={onToggleOpenComponents}
          className="w-full px-2 py-1.5 bg-surface-raised flex items-center justify-between text-[11px] font-semibold text-ink-primary cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            {openComponents ? (
              <CaretDown weight="bold" className="w-3 h-3 text-ink-muted" />
            ) : (
              <CaretRight weight="bold" className="w-3 h-3 text-ink-muted" />
            )}
            <span className="truncate">{tr('Components', 'المكونات')}</span>
            <span className="font-mono text-[10px] text-ink-muted">({components.length})</span>
          </span>
        </button>

        {openComponents && (
          <div className="divide-y divide-line-subtle">
            {components.length === 0 ? (
              <div className="px-2.5 py-2 text-[11px] text-ink-muted">
                {tr('No linked components.', 'لا توجد مكونات مرتبطة.')}
              </div>
            ) : (
              components.map((comp) => {
                const source = project.glyphs.find((g) => g.id === comp.sourceGlyphId);
                const isVisible = comp.visible !== false;
                const isLocked = Boolean(comp.locked);
                const isSelected = selectedComponentId === comp.id;

                return (
                  <div
                    key={comp.id}
                    data-testid={`layer-component-row-${comp.id}`}
                    className={`px-2 py-1.5 flex items-center justify-between gap-1.5 ${
                      isSelected ? 'bg-accent-primary/12' : 'hover:bg-surface-raised'
                    } ${!isVisible ? 'opacity-50' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectComponentId(comp.id)}
                      className="flex items-center gap-1.5 min-w-0 flex-1 text-start cursor-pointer"
                    >
                      <span dir="ltr" className="font-mono text-[11px] text-ink-primary truncate">
                        {source?.productionName ?? comp.sourceGlyphId}
                      </span>
                    </button>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onUpdateComponent(comp.id, { visible: !isVisible })}
                        className={`p-1 cursor-pointer ${
                          isVisible ? 'text-ink-secondary hover:text-white' : 'text-ink-dim'
                        }`}
                      >
                        {isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeSlash className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateComponent(comp.id, { locked: !isLocked })}
                        className={`p-1 cursor-pointer ${
                          isLocked ? 'text-status-warn' : 'text-ink-dim hover:text-ink-primary'
                        }`}
                      >
                        {isLocked ? (
                          <Lock weight="fill" className="w-3.5 h-3.5" />
                        ) : (
                          <LockOpen className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {source && (
                        <button
                          type="button"
                          title={tr('Open source glyph', 'فتح الحرف المصدر')}
                          onClick={() => onSelectGlyph(source.id)}
                          className="p-1 text-ink-muted hover:text-accent-primary cursor-pointer"
                        >
                          <ArrowSquareOut className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </section>
    </>
  );
}
