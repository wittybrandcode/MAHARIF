import { useMemo, useState, type DragEvent } from 'react';
import {
  ArrowsClockwise,
  PenNib,
  Stack,
  Trash,
  UploadSimple,
  Warning,
  X,
} from '@phosphor-icons/react';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../../domain/componentResolver';
import type { FontProject, GlyphDefinition, GlyphStatus } from '../../domain/types';
import {
  localizeGlyphCategory,
  localizeGlyphForm,
  localizeJoiningType,
  useUiLocale,
} from '../../i18n/uiLocale';
import { GlyphOutlineThumb } from '../GlyphOutlineThumb';
import { StudioTooltip } from '../StudioTooltip';
import { NumericScrubberInput } from '../ui/NumericScrubberInput';
import { StudioCheckbox } from '../ui/StudioCheckbox';
import { STUDIO_TEXTAREA_CLASS } from '../ui/studioFieldClasses';
import { InventoryStatusIndicator } from './InventoryStatusIndicator';

interface InventorySlotInspectorProps {
  dockedInSplitPane?: boolean;
  project: FontProject;
  selectedGlyph: GlyphDefinition;
  confirmRemoveId: string | null;
  inspectorDrawerOpen: boolean;
  onSetConfirmRemoveId: (id: string | null) => void;
  onCloseDrawer: () => void;
  onOpenWorkspace: (glyphId: string) => void;
  onOpenImportModal: (glyphId: string, initialFile?: File | null) => void;
  onOpenBatchImportModal: (initialFiles?: File[]) => void;
  onRemoveArtwork: (glyphId: string) => void;
  onSetGlyphStatus: (glyphId: string, status: GlyphStatus) => void;
  onUpdateGlyph: (glyphId: string, patch: Partial<GlyphDefinition>) => void;
  onNumericMetricChange: (
    glyph: GlyphDefinition,
    field: 'advanceWidth' | 'leftSideBearing' | 'rightSideBearing',
    rawValue: string,
  ) => void;
}

export function InventorySlotInspector({
  dockedInSplitPane = false,
  project,
  selectedGlyph,
  confirmRemoveId,
  inspectorDrawerOpen,
  onSetConfirmRemoveId,
  onCloseDrawer,
  onOpenWorkspace,
  onOpenImportModal,
  onOpenBatchImportModal,
  onRemoveArtwork,
  onSetGlyphStatus,
  onUpdateGlyph,
  onNumericMetricChange,
}: InventorySlotInspectorProps) {
  const { locale, tr } = useUiLocale();
  const [inspectorDragOver, setInspectorDragOver] = useState(false);

  const glyphsById = useMemo(
    () => buildGlyphLookupMap(project.glyphs),
    [project.glyphs],
  );
  const hasResolvedArtwork = glyphHasResolvedArtwork(selectedGlyph, glyphsById);
  const compCount = selectedGlyph.components?.length ?? 0;

  const renderInspectorBody = (isDrawer: boolean) => (
    <>
      <div className="p-3.5 border-b border-white/[0.07] bg-[#181C24] flex items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[10.5px] text-[#8E95A2]">
              {localizeGlyphCategory(selectedGlyph.category, locale)} ·{' '}
              {localizeGlyphForm(selectedGlyph.form, locale)}
            </div>
            {isDrawer && (
              <button
                type="button"
                data-testid="inventory-inspector-drawer-close"
                aria-label={tr('Close inspector drawer', 'إغلاق لوحة المفتش')}
                onClick={onCloseDrawer}
                className="w-6 h-6 inline-flex items-center justify-center studio-btn rounded-[5px] cursor-pointer"
              >
                <X weight="bold" className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <h2 className="text-[13.5px] font-semibold text-[#F1F5F9] truncate mt-0.5">
            {selectedGlyph.transliteration}{' '}
            <span className="font-normal text-[#B8BEC9]" dir="rtl">
              {selectedGlyph.arabicName}
            </span>
          </h2>
          <div dir="ltr" className="text-[11px] font-mono text-[#A8DC63] mt-0.5 text-start">
            {selectedGlyph.productionName}
          </div>
        </div>
        <div className="w-12 h-12 bg-[#0F1115] border border-white/[0.08] rounded-[6px] flex items-center justify-center shrink-0 overflow-hidden">
          {hasResolvedArtwork ? (
            <GlyphOutlineThumb
              glyph={selectedGlyph}
              fontMetrics={project.metrics}
              glyphsById={glyphsById}
              className="w-full h-full p-1"
            />
          ) : (
            <span dir="rtl" className="font-arabic-specimen text-2xl text-[#E5E9F0] leading-none">
              {selectedGlyph.referenceDisplay}
            </span>
          )}
        </div>
      </div>

      <div className="p-3.5 space-y-3.5 text-xs flex-1">
        <button
          type="button"
          onClick={() => onOpenWorkspace(selectedGlyph.id)}
          className="w-full h-8 inline-flex items-center justify-center gap-1.5 px-3 text-[11.5px] studio-btn-primary rounded-[5px] cursor-pointer"
        >
          <PenNib weight="fill" className="w-3.5 h-3.5" />
          {tr('Open in Workspace', 'فتح في مساحة الرسم')}
        </button>

        <div
          onDragOver={(e: DragEvent<HTMLDivElement>) => {
            if (!e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            setInspectorDragOver(true);
          }}
          onDragLeave={() => setInspectorDragOver(false)}
          onDrop={(e: DragEvent<HTMLDivElement>) => {
            e.preventDefault();
            e.stopPropagation();
            setInspectorDragOver(false);
            const files = e.dataTransfer.files;
            if (!files || files.length === 0) return;
            if (files.length > 1) {
              onOpenBatchImportModal(Array.from(files));
            } else {
              onOpenImportModal(selectedGlyph.id, files[0]);
            }
          }}
          className={`pt-3.5 border-t space-y-3 transition-colors ${
            inspectorDragOver ? 'border-[#8CC63F] bg-[#8CC63F]/[0.08] rounded-[6px] p-2' : 'border-white/[0.06]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-[#E5E9F0]">{tr('Outline', 'المسار')}</span>
            <InventoryStatusIndicator status={selectedGlyph.status} locale={locale} />
          </div>

          {selectedGlyph.asset ? (
            <>
              <div className="h-24 bg-[#0F1115] border border-white/[0.08] rounded-[8px] flex items-center justify-center overflow-hidden">
                <GlyphOutlineThumb
                  glyph={selectedGlyph}
                  fontMetrics={project.metrics}
                  glyphsById={glyphsById}
                  className="w-full h-full px-3 py-1.5"
                />
              </div>

              <dl className="space-y-1.5 text-[11px]">
                <div className="flex justify-between gap-2">
                  <dt className="text-[#8E95A2]">{tr('File', 'الملف')}</dt>
                  <dd
                    dir="ltr"
                    className="font-mono text-[#E5E9F0] truncate max-w-[175px]"
                    title={selectedGlyph.asset.originalFilename}
                  >
                    {selectedGlyph.asset.originalFilename}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#8E95A2]">{tr('Paths', 'المسارات')}</dt>
                  <dd dir="ltr" className="font-mono text-[#E5E9F0] tabular-nums">
                    {selectedGlyph.asset.normalizedPathData.length} · {selectedGlyph.asset.fillRule}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#8E95A2]">{tr('Size', 'الأبعاد')}</dt>
                  <dd dir="ltr" className="font-mono text-[#E5E9F0] tabular-nums">
                    {Math.round(selectedGlyph.asset.boundsInFontUnits.width)} ×{' '}
                    {Math.round(selectedGlyph.asset.boundsInFontUnits.height)} u
                  </dd>
                </div>
                {compCount > 0 && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#8E95A2]">{tr('Components', 'المكونات')}</dt>
                    <dd dir="ltr" className="font-mono text-[#A8DC63] tabular-nums">
                      {compCount}
                    </dd>
                  </div>
                )}
              </dl>

              {selectedGlyph.asset.warnings.length > 0 && (
                <div className="bg-[#1A1E26] border border-white/[0.08] rounded-[6px] p-2.5 space-y-1 text-[11px] text-[#DCE0E8]">
                  <div className="flex items-center gap-1.5 font-medium text-[#F1F5F9]">
                    <Warning weight="fill" className="w-3.5 h-3.5 text-[#B8BEC9] shrink-0" />
                    <span>
                      {selectedGlyph.asset.warnings.length} {tr('warnings', 'تنبيهات')}
                    </span>
                  </div>
                  <ul className="list-disc ps-4 space-y-0.5 text-[10px] text-[#9AA2B1]">
                    {selectedGlyph.asset.warnings.slice(0, 2).map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex items-center p-0.5 bg-[#111419] border border-white/[0.07] rounded-[6px] w-full h-7 gap-0.5">
                {(
                  [
                    ['imported', tr('Imported', 'مستورد')],
                    ['needs_review', tr('Review', 'مراجعة')],
                    ['ready', tr('Ready', 'جاهز')],
                  ] as const
                ).map(([st, lbl]) => {
                  const isActive = selectedGlyph.status === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => onSetGlyphStatus(selectedGlyph.id, st)}
                      className={`flex-1 h-full rounded-[4px] text-[10.5px] transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#232833] text-[#F5F7FA] font-semibold'
                          : 'text-[#9AA2B1] hover:text-[#E5E9F0]'
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>

              {confirmRemoveId === selectedGlyph.id ? (
                <div className="bg-[#522026]/80 border border-[#7F2D36] rounded-[6px] p-2.5 space-y-2 text-[11px]">
                  <p className="text-[#FECACA]">
                    {tr('Remove outline from', 'إزالة المسار من')}{' '}
                    <span dir="ltr" className="font-mono">
                      {selectedGlyph.productionName}
                    </span>
                    {tr('?', '؟')}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSetConfirmRemoveId(null)}
                      className="flex-1 py-1 text-[11px] studio-btn rounded-[5px] cursor-pointer"
                    >
                      {tr('Cancel', 'إلغاء')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onRemoveArtwork(selectedGlyph.id);
                        onSetConfirmRemoveId(null);
                      }}
                      className="flex-1 py-1 text-[11px] font-medium studio-btn-danger rounded-[5px] cursor-pointer"
                    >
                      {tr('Confirm Remove', 'تأكيد الحذف')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onOpenImportModal(selectedGlyph.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium studio-btn-elevated rounded-[5px] cursor-pointer"
                  >
                    <ArrowsClockwise weight="regular" className="w-3.5 h-3.5 text-[#9AA2B1]" />
                    {tr('Replace', 'استبدال')}
                  </button>
                  <StudioTooltip label={tr('Remove SVG', 'حذف الرسم')} side="top">
                    <button
                      type="button"
                      onClick={() => onSetConfirmRemoveId(selectedGlyph.id)}
                      aria-label={tr(
                        `Remove artwork from ${selectedGlyph.productionName}`,
                        `حذف الرسم من ${selectedGlyph.productionName}`,
                      )}
                      className="p-1.5 studio-btn-danger rounded-[5px] cursor-pointer"
                    >
                      <Trash weight="regular" className="w-3.5 h-3.5" />
                    </button>
                  </StudioTooltip>
                </div>
              )}
            </>
          ) : hasResolvedArtwork || compCount > 0 ? (
            <div className="space-y-3">
              {hasResolvedArtwork && (
                <div className="h-24 bg-[#0F1115] border border-white/[0.08] rounded-[8px] flex items-center justify-center overflow-hidden">
                  <GlyphOutlineThumb
                    glyph={selectedGlyph}
                    fontMetrics={project.metrics}
                    glyphsById={glyphsById}
                    className="w-full h-full px-3 py-1.5"
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-2 text-[11px] bg-[#14171D] border border-white/[0.07] rounded-[6px] px-2.5 py-2">
                <span className="inline-flex items-center gap-1.5 text-[#DCE0E8]">
                  <Stack weight="fill" className="w-3.5 h-3.5 text-[#A8DC63]" />
                  <span>{tr('Linked components', 'مكونات مرتبطة')}</span>
                </span>
                <span dir="ltr" className="font-mono text-[#A8DC63] tabular-nums">
                  {compCount}
                </span>
              </div>

              {hasResolvedArtwork && (
                <div className="flex items-center p-0.5 bg-[#111419] border border-white/[0.07] rounded-[6px] w-full h-7 gap-0.5">
                  {(
                    [
                      ['imported', tr('Imported', 'مستورد')],
                      ['needs_review', tr('Review', 'مراجعة')],
                      ['ready', tr('Ready', 'جاهز')],
                    ] as const
                  ).map(([st, lbl]) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => onSetGlyphStatus(selectedGlyph.id, st)}
                      className={`flex-1 h-full rounded-[4px] text-[10.5px] transition-colors cursor-pointer ${
                        selectedGlyph.status === st
                          ? 'bg-[#232833] text-[#F5F7FA] font-semibold'
                          : 'text-[#9AA2B1] hover:text-[#E5E9F0]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => onOpenImportModal(selectedGlyph.id)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11.5px] font-medium studio-btn-elevated rounded-[5px] cursor-pointer whitespace-nowrap"
              >
                <UploadSimple weight="regular" className="w-3.5 h-3.5 text-[#9AA2B1]" />
                {tr('Import Own SVG', 'استيراد SVG خاص')}
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#8E95A2]">{tr('Empty slot', 'خانة فارغة')}</span>
              <button
                type="button"
                onClick={() => onOpenImportModal(selectedGlyph.id)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11.5px] font-medium studio-btn-elevated rounded-[5px] cursor-pointer whitespace-nowrap"
              >
                <UploadSimple weight="regular" className="w-3.5 h-3.5 text-[#9AA2B1]" />
                {tr('Import SVG', 'استيراد SVG')}
              </button>
            </div>
          )}
        </div>

        <div className="space-y-2 pt-3.5 border-t border-white/[0.06]">
          <h3 className="text-[11px] font-semibold text-[#C7CDD8]">{tr('Encoding', 'الترميز')}</h3>
          <dl className="divide-y divide-white/[0.05] text-[11px]">
            <div className="py-1.5 flex justify-between gap-2">
              <dt className="text-[#8E95A2]">{tr('Joining', 'الربط')}</dt>
              <dd className="text-[#E5E9F0] text-end">
                {localizeJoiningType(selectedGlyph.joiningType, locale)}
              </dd>
            </div>
            <div className="py-1.5 flex justify-between gap-2">
              <dt className="text-[#8E95A2]">cmap</dt>
              <dd dir="ltr" className="font-mono text-[#E5E9F0]">
                {selectedGlyph.unicode ?? 'GSUB'}
              </dd>
            </div>
            {selectedGlyph.baseUnicode && !selectedGlyph.unicode && (
              <div className="py-1.5 flex justify-between gap-2">
                <dt className="text-[#8E95A2]">{tr('Base', 'الأساس')}</dt>
                <dd dir="ltr" className="font-mono text-[#E5E9F0]">
                  {selectedGlyph.baseUnicode} ({selectedGlyph.baseChar})
                </dd>
              </div>
            )}
            {selectedGlyph.ligatureComponents && (
              <div className="py-1.5 flex justify-between gap-2">
                <dt className="text-[#8E95A2]">{tr('Parts', 'الأجزاء')}</dt>
                <dd dir="ltr" className="font-mono text-[#E5E9F0]">
                  {selectedGlyph.ligatureComponents.join(' + ')}
                </dd>
              </div>
            )}
            <div className="py-1.5 flex justify-between gap-2">
              <dt className="text-[#8E95A2]">OpenType</dt>
              <dd dir="ltr" className="font-mono text-[#E5E9F0]">
                {selectedGlyph.openTypeFeature ?? 'cmap'}
              </dd>
            </div>
          </dl>
        </div>

        <div className="space-y-2 pt-3.5 border-t border-white/[0.06]">
          <h3 className="text-[11px] font-semibold text-[#C7CDD8]">
            {tr('Metrics', 'المقاييس')}{' '}
            <span className="font-mono text-[#8E95A2]">({project.metrics.unitsPerEm})</span>
          </h3>
          <div className="grid grid-cols-3 gap-1.5">
            <NumericScrubberInput
              id="inspector-aw"
              label={tr('Advance', 'العرض')}
              layout="stacked"
              size="xs"
              min={0}
              step={10}
              value={selectedGlyph.metrics.advanceWidth}
              onValueChange={(raw) => onNumericMetricChange(selectedGlyph, 'advanceWidth', raw)}
            />
            <NumericScrubberInput
              id="inspector-lsb"
              label="LSB"
              layout="stacked"
              size="xs"
              step={5}
              value={selectedGlyph.metrics.leftSideBearing}
              onValueChange={(raw) => onNumericMetricChange(selectedGlyph, 'leftSideBearing', raw)}
            />
            <NumericScrubberInput
              id="inspector-rsb"
              label="RSB"
              layout="stacked"
              size="xs"
              step={5}
              value={selectedGlyph.metrics.rightSideBearing}
              onValueChange={(raw) => onNumericMetricChange(selectedGlyph, 'rightSideBearing', raw)}
            />
          </div>
        </div>

        <div className="space-y-3 pt-3.5 border-t border-white/[0.06]">
          <label className="flex items-center justify-between gap-2 text-xs text-[#DCE0E8] cursor-pointer">
            <span>{tr('Required slot', 'خانة مطلوبة')}</span>
            <StudioCheckbox
              checked={selectedGlyph.required}
              onChange={(e) => onUpdateGlyph(selectedGlyph.id, { required: e.target.checked })}
            />
          </label>

          <div>
            <label
              htmlFor="inspector-glyph-notes"
              className="block text-[11px] font-medium text-[#B8BEC9] mb-1"
            >
              {tr('Notes', 'ملاحظات')}
            </label>
            <textarea
              id="inspector-glyph-notes"
              rows={2}
              dir="auto"
              value={selectedGlyph.notes}
              onChange={(e) => onUpdateGlyph(selectedGlyph.id, { notes: e.target.value })}
              className={STUDIO_TEXTAREA_CLASS}
            />
          </div>
        </div>
      </div>
    </>
  );

  if (dockedInSplitPane) {
    return (
      <aside
        aria-label={tr('Selected glyph slot inspector', 'مفتش خانة الحرف المحددة')}
        className="flex-1 min-h-0 bg-[#171B22] overflow-y-auto flex flex-col"
      >
        {renderInspectorBody(false)}
      </aside>
    );
  }

  return (
    <>
      <aside
        aria-label={tr('Selected glyph slot inspector', 'مفتش خانة الحرف المحددة')}
        className={`w-[332px] shrink-0 border-white/[0.07] bg-[#171B22] overflow-y-auto hidden lg:flex flex-col ${
          locale === 'ar' ? 'border-r' : 'border-l'
        }`}
      >
        {renderInspectorBody(false)}
      </aside>

      {inspectorDrawerOpen && (
        <div
          data-testid="inventory-inspector-drawer"
          className="lg:hidden fixed inset-0 z-40 flex justify-end"
        >
          <button
            type="button"
            aria-label={tr('Dismiss inspector drawer', 'إغلاق لوحة المفتش')}
            onClick={onCloseDrawer}
            className="flex-1 bg-black/65 backdrop-blur-[2px]"
          />
          <aside
            dir={locale === 'ar' ? 'rtl' : 'ltr'}
            aria-label={tr('Selected glyph slot inspector drawer', 'درج مفتش خانة الحرف المحددة')}
            className={`w-[332px] max-w-[90vw] h-full border-white/[0.08] bg-[#171B22] overflow-y-auto flex flex-col shadow-[0_24px_64px_rgba(0,0,0,0.6)] ${
              locale === 'ar' ? 'border-r' : 'border-l'
            }`}
          >
            {renderInspectorBody(true)}
          </aside>
        </div>
      )}
    </>
  );
}
