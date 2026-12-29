import { Sparkle, Stack, Trash, Warning } from '@phosphor-icons/react';
import {
  ALL_ANCHOR_CLASSES,
  ANCHOR_CLASS_META,
  createRecommendedAnchor,
  ensureUniqueAnchorName,
  type MarkAttachmentPreview,
} from '../../../domain/anchorEngine';
import { suggestMissingAnchorsForGlyph } from '../../../domain/anchorSuggestionEngine';
import type { MarkCloudResult } from '../../../domain/arabicSmartTools';
import {
  STACKED_DIACRITIC_PRESETS,
  type StackedDiacriticPresetId,
  type StackedDiacriticPreviewResult,
} from '../../../domain/stackedDiacriticPreview';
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
  stackedDiacritic?: {
    presetId: StackedDiacriticPresetId;
    onSelectPreset: (id: StackedDiacriticPresetId) => void;
    preview: StackedDiacriticPreviewResult | null;
    isAutoDrag: boolean;
  };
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
  stackedDiacritic,
  isMarkGlyph,
  onUpdateGlyph,
  onRecordHistoryPoint,
  onSelectAnchorId,
  onSetPlacementAnchorClass,
  onSetPreviewPartnerGlyphId,
}: InspectorAnchorsTabProps) {
  const { locale, tr } = useUiLocale();
  const autoSuggestion = suggestMissingAnchorsForGlyph(glyph, project.metrics, undefined, false);
  const cursiveSuggestion = suggestMissingAnchorsForGlyph(glyph, project.metrics, undefined, true);
  const missingBasicCount = autoSuggestion.newAnchors.length;
  const missingWithCursiveCount = cursiveSuggestion.newAnchors.length;

  return (
    <>
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary">
            {tr('Anchors', 'المرتكزات')} ({glyph.anchors.length})
          </h3>
          <button
            type="button"
            data-testid="workspace-auto-place-anchors"
            disabled={missingWithCursiveCount === 0}
            onClick={() => {
              const target =
                missingBasicCount > 0 ? autoSuggestion.mergedAnchors : cursiveSuggestion.mergedAnchors;
              if (target.length === glyph.anchors.length) return;
              onRecordHistoryPoint();
              onUpdateGlyph(glyph.id, { anchors: target });
              onSelectAnchorId(target[target.length - 1]?.id ?? null);
            }}
            className="studio-btn-primary inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Sparkle weight="fill" className="w-3 h-3" />
            {missingBasicCount > 0
              ? tr(`Suggest (+${missingBasicCount})`, `اقتراح (+${missingBasicCount})`)
              : missingWithCursiveCount > 0
                ? tr(`+ Cursive (${missingWithCursiveCount})`, `+ وصل (${missingWithCursiveCount})`)
                : tr('All Placed', 'مكتملة')}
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
                  <span className="w-1.5 h-1.5 rounded-none shrink-0 bg-accent-primary" />
                  + {meta.defaultName}
                </button>
              );
            },
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <label htmlFor="ws-anchor-tool-class" className="text-[11px] text-ink-muted">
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

      <div className="space-y-2 pt-3 border-t border-line-default">
        {glyph.anchors.length === 0 ? (
          <div className="bg-surface-well border border-line-default rounded-none p-2.5 text-[11px] text-ink-muted text-center">
            {tr('No anchors on', 'لا توجد مرتكزات على')}{' '}
            <span dir="ltr" className="font-mono text-ink-primary">
              {glyph.productionName}
            </span>
          </div>
        ) : (
          <div className="space-y-1.5">
            {glyph.anchors.map((anc) => {
              const isSelected = selectedAnchorId === anc.id;
              return (
                <div
                  key={anc.id}
                  data-testid={`anchor-inspector-row-${anc.name}`}
                  onClick={() => onSelectAnchorId(anc.id)}
                  className={`rounded-none border p-2 space-y-1.5 transition-colors ${
                    isSelected
                      ? 'bg-accent-surface border-accent-primary'
                      : 'bg-surface-well border-line-default hover:border-[#4F5665]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <span
                        className={`w-1.5 h-1.5 rounded-none shrink-0 ${
                          isSelected ? 'bg-accent-primary' : 'bg-ink-muted'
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
                        className={`min-w-0 flex-1 h-[22px] px-1.5 text-[11px] font-mono ${STUDIO_TEXT_INPUT_BASE}`}
                      />
                    </div>

                    <StudioSelect
                      size="2xs"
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
                      className="text-ink-primary"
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
                        className="studio-btn w-[22px] h-[22px] flex items-center justify-center hover:bg-status-danger-surface hover:text-status-danger-soft rounded-none cursor-pointer shrink-0"
                      >
                        <Trash weight="regular" className="w-3 h-3" />
                      </button>
                    </StudioTooltip>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <StudioNumberInput
                      size="2xs"
                      prefix="X"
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
                    <StudioNumberInput
                      size="2xs"
                      prefix="Y"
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
              );
            })}
          </div>
        )}
      </div>

      {!isMarkGlyph && stackedDiacritic && (
        <div
          data-testid="inspector-stacked-diacritics-panel"
          className="space-y-2 pt-3 border-t border-line-default"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary inline-flex items-center gap-1.5">
              <Stack weight="bold" className="w-3.5 h-3.5 text-accent-primary" />
              <span>{tr('Stacked Diacritics', 'معاينة الحركات المركّبة')}</span>
            </h3>
            {stackedDiacritic.presetId !== 'off' && (
              <button
                type="button"
                data-testid="stacked-diacritic-clear"
                onClick={() => stackedDiacritic.onSelectPreset('off')}
                className="studio-btn px-1.5 py-0.5 text-[10px] rounded-none cursor-pointer"
              >
                {tr('Off', 'إيقاف')}
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1">
            {STACKED_DIACRITIC_PRESETS.map((preset) => {
              const active = stackedDiacritic.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`stacked-diacritic-preset-${preset.id}`}
                  aria-pressed={active}
                  onClick={() =>
                    stackedDiacritic.onSelectPreset(active ? 'off' : preset.id)
                  }
                  className={`px-2 py-1 border rounded-none text-start flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
                    active
                      ? 'bg-accent-surface border-accent-primary text-ink-bright font-semibold'
                      : 'bg-surface-well border-line-default text-ink-secondary hover:bg-surface-hover hover:text-ink-primary'
                  }`}
                >
                  <span className="text-[10.5px] truncate">
                    {locale === 'ar' ? preset.labelAr : preset.labelEn}
                  </span>
                  <span
                    dir="rtl"
                    className="font-arabic-specimen text-sm leading-none text-accent-primary shrink-0"
                  >
                    {preset.sampleMarks}
                  </span>
                </button>
              );
            })}
          </div>

          {stackedDiacritic.preview && stackedDiacritic.preview.applicable ? (
            <div
              data-testid="stacked-diacritic-telemetry"
              className="p-2 bg-surface-well border border-line-default rounded-none space-y-1 text-[10.5px]"
            >
              {stackedDiacritic.preview.layers.map((layer) => (
                <div
                  key={layer.key}
                  dir="ltr"
                  className="flex items-center justify-between gap-2 font-mono tabular-nums"
                >
                  <span className="text-ink-primary truncate">
                    <span
                      className={
                        layer.gposLookup === 'mkmk'
                          ? 'text-accent-primary'
                          : 'text-status-info'
                      }
                    >
                      {layer.gposLookup}
                    </span>{' '}
                    {layer.productionName}
                  </span>
                  <span className="text-ink-muted shrink-0">
                    {layer.baseAnchorName}↔{layer.markAnchorName} ({layer.deltaX},{layer.deltaY})
                  </span>
                </div>
              ))}
              {stackedDiacritic.preview.markToMarkCollision && (
                <div
                  className={`pt-1 border-t border-white/[0.06] flex items-center justify-between gap-2 font-mono text-[10px] ${
                    stackedDiacritic.preview.markToMarkCollision.collides
                      ? 'text-status-danger-soft'
                      : 'text-accent-primary'
                  }`}
                >
                  <span>
                    {stackedDiacritic.preview.markToMarkCollision.collides
                      ? tr('Mark overlap detected', 'تداخل بين الحركات المركّبة')
                      : tr('mkmk clearance OK', 'تباعد الحركات المركّبة سليم')}
                  </span>
                  <span dir="ltr" className="tabular-nums">
                    {stackedDiacritic.preview.markToMarkCollision.collides
                      ? `-${stackedDiacritic.preview.markToMarkCollision.overlapY}u`
                      : `+${stackedDiacritic.preview.markToMarkCollision.verticalGap}u`}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <p className="text-[10.5px] text-ink-muted leading-relaxed">
              {tr(
                'Pick a compound mark preset or drag any top/bottom anchor to preview live HarfBuzz mark + mkmk stacking.',
                'اختر تركيبة تشكيل أو اسحب أي مرتكز أعلى/أسفل لمعاينة تراكب الحركات المركّبة مباشرة فوق الحرف.',
              )}
            </p>
          )}
        </div>
      )}

      <div className="space-y-2 pt-3 border-t border-line-default">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary">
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
              className="p-2 bg-accent-surface border border-accent-border text-[11px] font-mono text-accent-primary space-y-0.5 rounded-none"
            >
              <div>
                {markAttachmentPreview.baseAnchor.name} ↔ {markAttachmentPreview.markAnchor.name}
              </div>
              <div className="text-[10px] text-ink-primary tabular-nums">
                ΔX {markAttachmentPreview.deltaX}u · ΔY {markAttachmentPreview.deltaY}u
              </div>
            </div>
          ) : (
            <div className="p-2 bg-status-warn-surface border border-status-warn-border text-[11px] text-status-warn-soft rounded-none">
              {tr('Missing matching anchors', 'تحتاج مرتكزات متطابقة')}
            </div>
          ))}
      </div>

      {!isMarkGlyph && onToggleMarkCloud && (
        <div
          data-testid="inspector-mark-cloud-panel"
          className="space-y-2 pt-3 border-t border-line-default"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary">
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
                    ? 'bg-status-danger-surface border-status-danger/80 text-status-danger-soft'
                    : markCloudOverlay.tightCount > 0
                      ? 'bg-status-warn-surface border-status-warn/70 text-status-warn-soft'
                      : 'bg-[#17232B] border-status-info/60 text-status-info-soft'
                }`}
              >
                <span className="inline-flex items-center gap-1 font-medium">
                  {markCloudOverlay.collisionCount > 0 && (
                    <Warning weight="fill" className="w-3.5 h-3.5 text-status-danger" />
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
                        ? 'bg-[#2E1418] border-status-danger/60 text-status-danger-soft'
                        : item.tight
                          ? 'bg-[#292013] border-status-warn/50 text-status-warn-soft'
                          : 'bg-surface-well border-[#343942] text-ink-secondary'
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
            <p className="text-[10.5px] text-ink-muted leading-relaxed">
              {tr(
                'Preview all Arabic diacritics simultaneously around top/bottom anchors with live collision alerts (Shift+M).',
                'اعرض جميع الحركات العربية معاً حول مرتكزات الأعلى والأسفل مع تنبيهات فورية للتصادم (Shift+M).',
              )}
            </p>
          )}
        </div>
      )}
    </>
  );
}
