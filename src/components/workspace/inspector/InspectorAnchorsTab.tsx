import { Sparkle, Trash, Warning } from '@phosphor-icons/react';
import {
  ALL_ANCHOR_CLASSES,
  ANCHOR_CLASS_META,
  buildMissingRecommendedAnchors,
  createRecommendedAnchor,
  ensureUniqueAnchorName,
  type MarkAttachmentPreview,
} from '../../../domain/anchorEngine';
import type { MarkCloudResult } from '../../../domain/arabicSmartTools';
import type { AnchorClass, FontProject, GlyphDefinition } from '../../../domain/types';
import { localizeAnchorClassLabel, useUiLocale } from '../../../i18n/uiLocale';
import { StudioTooltip } from '../../StudioTooltip';
import { StudioNumberInput } from '../../ui/StudioNumberInput';
import { StudioSelect } from '../../ui/StudioSelect';
import { STUDIO_TEXT_INPUT_BASE } from '../../ui/studioFieldClasses';

interface InspectorAnchorsTabProps {
  project: FontProject;
  glyph: GlyphDefinition;
  selectedAnchorId: string | null;
  placementAnchorClass: AnchorClass;
  previewPartnerGlyphId: string;
  previewPartnerGlyph: GlyphDefinition | null;
  previewPartnerCandidates: GlyphDefinition[];
  markAttachmentPreview: MarkAttachmentPreview | null;
  showMarkCloud?: boolean;
  markCloudOverlay?: MarkCloudResult | null;
  onToggleMarkCloud?: () => void;
  isMarkGlyph: boolean;
  onUpdateGlyph: (glyphId: string, patch: Partial<GlyphDefinition>) => void;
  onRecordHistoryPoint: () => void;
  onSelectAnchorId: (id: string | null) => void;
  onSetPlacementAnchorClass: (cls: AnchorClass) => void;
  onSetPreviewPartnerGlyphId: (id: string) => void;
}

export function InspectorAnchorsTab({
  project,
  glyph,
  selectedAnchorId,
  placementAnchorClass,
  previewPartnerGlyphId,
  previewPartnerGlyph,
  previewPartnerCandidates,
  markAttachmentPreview,
  showMarkCloud = false,
  markCloudOverlay = null,
  onToggleMarkCloud,
  isMarkGlyph,
  onUpdateGlyph,
  onRecordHistoryPoint,
  onSelectAnchorId,
  onSetPlacementAnchorClass,
  onSetPreviewPartnerGlyphId,
}: InspectorAnchorsTabProps) {
  const { locale, tr } = useUiLocale();

  return (
    <>
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#B8BEC9]">
            {tr('Anchors', 'الأنكورز')} ({glyph.anchors.length})
          </h3>
          <button
            type="button"
            data-testid="workspace-auto-place-anchors"
            onClick={() => {
              const nextAnchors = buildMissingRecommendedAnchors(glyph, project.metrics);
              if (nextAnchors.length === glyph.anchors.length) return;
              onRecordHistoryPoint();
              onUpdateGlyph(glyph.id, { anchors: nextAnchors });
              onSelectAnchorId(nextAnchors[nextAnchors.length - 1]?.id ?? null);
            }}
            className="studio-btn-primary inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded-none cursor-pointer"
          >
            <Sparkle weight="fill" className="w-3 h-3" />
            {tr('Auto-Place', 'وضع تلقائي')}
          </button>
        </div>

        <div className="flex flex-wrap gap-1">
          {(['top', 'bottom', 'mark_top', 'mark_bottom', 'entry', 'exit'] as AnchorClass[]).map(
            (cls) => {
              const meta = ANCHOR_CLASS_META[cls];
              return (
                <button
                  key={cls}
                  type="button"
                  data-testid={`workspace-add-anchor-${cls}`}
                  onClick={() => {
                    onRecordHistoryPoint();
                    const anc = createRecommendedAnchor(
                      glyph,
                      cls,
                      project.metrics,
                      glyph.anchors,
                    );
                    onUpdateGlyph(glyph.id, { anchors: [...glyph.anchors, anc] });
                    onSelectAnchorId(anc.id);
                  }}
                  dir="ltr"
                  className="studio-btn inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-mono rounded-none cursor-pointer"
                >
                  <span className="w-1.5 h-1.5 rounded-none shrink-0 bg-[#8CC63F]" />
                  + {meta.defaultName}
                </button>
              );
            },
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <label htmlFor="ws-anchor-tool-class" className="text-[11px] text-[#8E95A2]">
            {tr('Tool Class (A)', 'نوع الأداة (A)')}
          </label>
          <StudioSelect
            id="ws-anchor-tool-class"
            size="xs"
            value={placementAnchorClass}
            onChange={(e) => onSetPlacementAnchorClass(e.target.value as AnchorClass)}
          >
            {ALL_ANCHOR_CLASSES.map((cls) => (
              <option key={cls} value={cls}>
                {localizeAnchorClassLabel(cls, locale)}
              </option>
            ))}
          </StudioSelect>
        </div>
      </div>

      <div className="space-y-2 pt-3 border-t border-[#3A3E47]">
        {glyph.anchors.length === 0 ? (
          <div className="bg-[#16181D] border border-[#3A3E47] rounded-none p-2.5 text-[11px] text-[#8E95A2] text-center">
            {tr('No anchors on', 'لا توجد نقاط أنكور على')}{' '}
            <span dir="ltr" className="font-mono text-[#DCE0E8]">
              {glyph.productionName}
            </span>
          </div>
        ) : (
          <div className="space-y-2">
            {glyph.anchors.map((anc) => {
              const isSelected = selectedAnchorId === anc.id;
              return (
                <div
                  key={anc.id}
                  data-testid={`anchor-inspector-row-${anc.name}`}
                  onClick={() => onSelectAnchorId(anc.id)}
                  className={`rounded-none border p-2.5 space-y-2 transition-colors ${
                    isSelected
                      ? 'bg-[#1D2817] border-[#8CC63F]'
                      : 'bg-[#16181D] border-[#3A3E47] hover:border-[#4F5665]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <span
                        className={`w-2 h-2 rounded-none shrink-0 ${
                          isSelected ? 'bg-[#8CC63F]' : 'bg-[#8E95A2]'
                        }`}
                      />
                      <input
                        type="text"
                        dir="ltr"
                        aria-label={tr(`Anchor name for ${anc.name}`, `اسم نقطة ${anc.name}`)}
                        value={anc.name}
                        onChange={(e) => {
                          const nextName = e.target.value;
                          onUpdateGlyph(glyph.id, {
                            anchors: glyph.anchors.map((a) =>
                              a.id === anc.id ? { ...a, name: nextName } : a,
                            ),
                          });
                        }}
                        onBlur={(e) => {
                          const unique = ensureUniqueAnchorName(
                            e.target.value,
                            glyph.anchors,
                            anc.id,
                          );
                          if (unique !== anc.name) {
                            onRecordHistoryPoint();
                            onUpdateGlyph(glyph.id, {
                              anchors: glyph.anchors.map((a) =>
                                a.id === anc.id ? { ...a, name: unique } : a,
                              ),
                            });
                          }
                        }}
                        className={`min-w-0 flex-1 px-1.5 py-0.5 text-[11px] font-mono ${STUDIO_TEXT_INPUT_BASE}`}
                      />
                    </div>

                    <StudioSelect
                      size="xs"
                      aria-label={tr(`Anchor class for ${anc.name}`, `نوع نقطة ${anc.name}`)}
                      value={anc.anchorClass}
                      onChange={(e) => {
                        onRecordHistoryPoint();
                        const nextClass = e.target.value as AnchorClass;
                        onUpdateGlyph(glyph.id, {
                          anchors: glyph.anchors.map((a) =>
                            a.id === anc.id ? { ...a, anchorClass: nextClass } : a,
                          ),
                        });
                      }}
                      className="text-[#DCE0E8]"
                    >
                      {ALL_ANCHOR_CLASSES.map((cls) => (
                        <option key={cls} value={cls}>
                          {localizeAnchorClassLabel(cls, locale)}
                        </option>
                      ))}
                    </StudioSelect>

                    <StudioTooltip label={tr(`Delete ${anc.name}`, `حذف ${anc.name}`)} side="left">
                      <button
                        type="button"
                        aria-label={tr(`Delete anchor ${anc.name}`, `حذف نقطة ${anc.name}`)}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRecordHistoryPoint();
                          const remaining = glyph.anchors.filter((a) => a.id !== anc.id);
                          onUpdateGlyph(glyph.id, { anchors: remaining });
                          if (selectedAnchorId === anc.id) {
                            onSelectAnchorId(remaining[0]?.id ?? null);
                          }
                        }}
                        className="studio-btn p-1 hover:bg-[#522026] hover:text-[#FECACA] rounded-none cursor-pointer shrink-0"
                      >
                        <Trash weight="fill" className="w-3.5 h-3.5" />
                      </button>
                    </StudioTooltip>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10px] font-mono text-[#8E95A2]">X</span>
                      <StudioNumberInput
                        size="xs"
                        step={5}
                        aria-label={tr(
                          `Anchor X coordinate for ${anc.name}`,
                          `إحداثي X للنقطة ${anc.name}`,
                        )}
                        value={anc.x}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (!Number.isFinite(val)) return;
                          onRecordHistoryPoint();
                          onUpdateGlyph(glyph.id, {
                            anchors: glyph.anchors.map((a) =>
                              a.id === anc.id ? { ...a, x: Math.round(val) } : a,
                            ),
                          });
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10px] font-mono text-[#8E95A2]">Y</span>
                      <StudioNumberInput
                        size="xs"
                        step={5}
                        aria-label={tr(
                          `Anchor Y coordinate for ${anc.name}`,
                          `إحداثي Y للنقطة ${anc.name}`,
                        )}
                        value={anc.y}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (!Number.isFinite(val)) return;
                          onRecordHistoryPoint();
                          onUpdateGlyph(glyph.id, {
                            anchors: glyph.anchors.map((a) =>
                              a.id === anc.id ? { ...a, y: Math.round(val) } : a,
                            ),
                          });
                        }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="space-y-2 pt-3 border-t border-[#3A3E47]">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#B8BEC9]">
            {tr('Mark Preview', 'معاينة التشكيل')}
          </h3>
          {previewPartnerGlyphId && (
            <button
              type="button"
              onClick={() => onSetPreviewPartnerGlyphId('')}
              className="studio-btn px-1.5 py-0.5 text-[10px] rounded-none cursor-pointer"
            >
              {tr('Clear', 'مسح')}
            </button>
          )}
        </div>

        <StudioSelect
          id="workspace-mark-preview-select"
          size="sm"
          wrapperClassName="w-full"
          aria-label={tr('Live mark attachment preview glyph', 'اختيار حرف لمعاينة التشكيل')}
          value={previewPartnerGlyphId}
          onChange={(e) => onSetPreviewPartnerGlyphId(e.target.value)}
          className="font-mono text-[11px]"
        >
          <option value="">
            {isMarkGlyph
              ? tr('Base glyph (Off)', 'حرف أساس (معطّل)')
              : tr('Mark (Off)', 'حركة (معطّل)')}
          </option>
          {previewPartnerCandidates.map((cand) => (
            <option key={cand.id} value={cand.id}>
              {cand.productionName} — {cand.transliteration}
            </option>
          ))}
        </StudioSelect>

        {previewPartnerGlyph &&
          (markAttachmentPreview ? (
            <div
              dir="ltr"
              className="p-2 bg-[#1D2817] border border-[#4A6B29] text-[11px] font-mono text-[#8CC63F] space-y-0.5 rounded-none"
            >
              <div>
                {markAttachmentPreview.baseAnchor.name} ↔ {markAttachmentPreview.markAnchor.name}
              </div>
              <div className="text-[10px] text-[#DCE0E8] tabular-nums">
                ΔX {markAttachmentPreview.deltaX}u · ΔY {markAttachmentPreview.deltaY}u
              </div>
            </div>
          ) : (
            <div className="p-2 bg-[#2C2618] border border-[#6B5A2E] text-[11px] text-[#E6C47A] rounded-none">
              {tr('Missing matching anchors', 'تحتاج أنكورز متطابقة')}
            </div>
          ))}
      </div>

      {!isMarkGlyph && onToggleMarkCloud && (
        <div
          data-testid="inspector-mark-cloud-panel"
          className="space-y-2 pt-3 border-t border-[#3A3E47]"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#B8BEC9]">
              {tr('Mark Cloud', 'سحابة التشكيل')}
            </h3>
            <button
              type="button"
              data-testid="inspector-toggle-mark-cloud"
              aria-pressed={showMarkCloud}
              onClick={onToggleMarkCloud}
              className={`px-2 py-0.5 text-[10.5px] font-semibold rounded-none cursor-pointer inline-flex items-center gap-1 ${
                showMarkCloud ? 'studio-btn-active' : 'studio-btn'
              }`}
            >
              <Sparkle weight="fill" className="w-3 h-3" />
              <span>{showMarkCloud ? tr('Active', 'مفعّل') : tr('Show', 'عرض')}</span>
            </button>
          </div>

          {showMarkCloud && markCloudOverlay?.applicable ? (
            <div className="space-y-1.5">
              <div
                className={`px-2 py-1.5 border rounded-none text-[10.5px] flex items-center justify-between gap-2 ${
                  markCloudOverlay.collisionCount > 0
                    ? 'bg-[#3B1519] border-[#F87171]/80 text-[#FECACA]'
                    : markCloudOverlay.tightCount > 0
                      ? 'bg-[#332512] border-[#FBBF24]/70 text-[#FDE68A]'
                      : 'bg-[#17232B] border-[#38BDF8]/60 text-[#BAE6FD]'
                }`}
              >
                <span className="inline-flex items-center gap-1 font-medium">
                  {markCloudOverlay.collisionCount > 0 && (
                    <Warning weight="fill" className="w-3.5 h-3.5 text-[#F87171]" />
                  )}
                  {markCloudOverlay.collisionCount > 0
                    ? tr(
                        `${markCloudOverlay.collisionCount} mark collision(s)`,
                        `${markCloudOverlay.collisionCount} تصادم مع الحرف`,
                      )
                    : tr('All diacritics clear', 'جميع الحركات سليمة')}
                </span>
                {markCloudOverlay.minClearance !== null && (
                  <span dir="ltr" className="font-mono tabular-nums text-[10px]">
                    min {markCloudOverlay.minClearance >= 0 ? `+${markCloudOverlay.minClearance}` : markCloudOverlay.minClearance}u
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1">
                {markCloudOverlay.items.map((item) => (
                  <div
                    key={item.key}
                    data-testid={`inspector-mark-cloud-row-${item.key}`}
                    className={`px-1.5 py-1 border rounded-none flex items-center justify-between gap-1 text-[10px] ${
                      item.colliding
                        ? 'bg-[#2E1418] border-[#F87171]/60 text-[#FECACA]'
                        : item.tight
                          ? 'bg-[#292013] border-[#FBBF24]/50 text-[#FDE68A]'
                          : 'bg-[#16181D] border-[#343942] text-[#B8BEC9]'
                    }`}
                  >
                    <span className="truncate">
                      {locale === 'ar' ? item.labelAr : item.labelEn}
                    </span>
                    <span dir="ltr" className="font-mono tabular-nums shrink-0">
                      {item.clearanceUnits >= 999
                        ? '—'
                        : item.clearanceUnits >= 0
                          ? `+${item.clearanceUnits}u`
                          : `${item.clearanceUnits}u`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-[10.5px] text-[#8E95A2] leading-relaxed">
              {tr(
                'Preview all Arabic diacritics simultaneously around top/bottom anchors with live collision alerts (Shift+M).',
                'اعرض جميع الحركات العربية معاً حول أنكورز الأعلى والأسفل مع تنبيهات فورية للتصادم (Shift+M).',
              )}
            </p>
          )}
        </div>
      )}
    </>
  );
}
