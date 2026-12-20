import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle,
  CurrencyDollar,
  FlowerLotus,
  Plus,
  SealCheck,
  X,
} from '@phosphor-icons/react';
import {
  ORNAMENT_TEMPLATE_PACKS,
  getTemplateInsertionStatusMap,
  type InsertTemplatePackResult,
  type OrnamentPackId,
  type OrnamentTemplateSpec,
  type TemplateInsertMode,
} from '../../domain/arabicOrnamentTemplates';
import type { FontProject, GlyphCategory } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { GlyphVectorPreview } from '../preview/primitives';
import { StudioModal } from '../ui/StudioModal';
import { StudioSegmentedControl } from '../ui/StudioSegmentedControl';
import { StudioTabStrip } from '../ui/StudioTabStrip';

interface TemplatePacksModalProps {
  open: boolean;
  project: FontProject;
  onClose: () => void;
  onInsertTemplates: (
    templateIds: readonly string[],
    mode: TemplateInsertMode,
  ) => InsertTemplatePackResult | null;
  onJumpToCategory?: (cat: GlyphCategory) => void;
}

function TemplateVectorPreview({ tpl }: { tpl: OrnamentTemplateSpec }) {
  const paths = tpl.starterPaths1000 ?? [];
  if (paths.length === 0) {
    return (
      <div className="h-[68px] w-full bg-surface-input rounded-none border border-white/[0.06] flex items-center justify-center">
        <span dir="rtl" className="text-[28px] font-arabic-specimen text-[#EEF2F8]">
          {tpl.referenceDisplay}
        </span>
      </div>
    );
  }

  return (
    <div className="h-[68px] w-full bg-surface-input rounded-none border border-white/[0.06] flex items-center justify-center px-2 overflow-hidden">
      <GlyphVectorPreview
        source={{ kind: 'paths', paths, fillRule: 'nonzero' }}
        framing="tight"
        showBaseline={false}
        padRatio={0.16}
        minPad={70}
        minWidth={160}
        minHeight={160}
        fillColor="#E6E9EF"
        ariaLabel={tpl.transliteration}
      />
    </div>
  );
}

function packIcon(packId: OrnamentPackId) {
  switch (packId) {
    case 'quranic_borders':
      return FlowerLotus;
    case 'honorifics_ligatures':
      return SealCheck;
    case 'typography_symbols':
    default:
      return CurrencyDollar;
  }
}

export function TemplatePacksModal({
  open,
  project,
  onClose,
  onInsertTemplates,
  onJumpToCategory,
}: TemplatePacksModalProps) {
  const { locale, tr, t } = useUiLocale();
  const [activePackId, setActivePackId] = useState<OrnamentPackId>('quranic_borders');
  const [insertMode, setInsertMode] = useState<TemplateInsertMode>('starter_vector');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  const statusMap = useMemo(() => getTemplateInsertionStatusMap(project), [project]);

  const activePack = useMemo(
    () => ORNAMENT_TEMPLATE_PACKS.find((p) => p.id === activePackId) ?? ORNAMENT_TEMPLATE_PACKS[0],
    [activePackId],
  );

  // Pre-select all not-yet-inserted templates in the active pack when opening or switching packs
  useEffect(() => {
    if (!open) return;
    const missingInPack = activePack.templates
      .filter((t) => !statusMap[t.id]?.inserted)
      .map((t) => t.id);
    setSelectedIds(new Set(missingInPack));
  }, [activePack, open, statusMap]);

  if (!open) return null;

  const packMissingIds = activePack.templates
    .filter((t) => !statusMap[t.id]?.inserted)
    .map((t) => t.id);
  const packInsertedCount = activePack.templates.length - packMissingIds.length;
  const selectedMissingCount = Array.from(selectedIds).filter(
    (id) => !statusMap[id]?.inserted,
  ).length;

  const toggleItem = (id: string) => {
    if (statusMap[id]?.inserted) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleInsert = (ids: readonly string[]) => {
    if (ids.length === 0) return;
    const res = onInsertTemplates(ids, insertMode);
    if (res && res.insertedGlyphIds.length > 0) {
      onJumpToCategory?.(activePack.category);
      onClose();
    }
  };

  return (
    <StudioModal
      open={open}
      onClose={onClose}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      ariaLabelledBy="template-packs-modal-title"
      testId="template-packs-modal"
      overlayClassName="bg-black/70 backdrop-blur-[2px]"
      panelClassName="max-w-[980px] max-h-[86vh] bg-surface-well border-white/[0.1] rounded-none shadow-2xl"
      header={
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-white/[0.08] shrink-0">
          <div>
            <h2
              id="template-packs-modal-title"
              className="text-[15px] font-semibold text-ink-bright"
            >
              {tr('Arabic Ornament, Honorific & Symbol Packs', 'حزم قوالب الزخارف والتشريفات والرموز العربية')}
            </h2>
            <p className="mt-0.5 text-[12px] text-ink-muted">
              {tr(
                'Add curated Unicode ornaments, calligraphic honorifics, and editorial symbols without affecting existing glyphs.',
                'أضف قوالب جاهزة للزخارف القرآنية والتشريفات والرموز الطباعية دون التأثير على أي محرف مرسوم مسبقاً.',
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Close modal', 'إغلاق النافذة')}
            className="w-7 h-7 rounded-none inline-flex items-center justify-center text-ink-muted hover:text-ink-bright hover:bg-white/[0.06] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      }
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-3">
          <div className="text-[12px] text-ink-secondary tabular-nums">
            {selectedMissingCount > 0
              ? tr(
                  `${selectedMissingCount} glyph template${selectedMissingCount === 1 ? '' : 's'} selected`,
                  `تم تحديد ${selectedMissingCount} قالب محرف للإضافة`,
                )
              : tr(
                  'All glyphs in this pack are already added, or none selected.',
                  'تمت إضافة جميع محارف هذه الحزمة أو لم يتم تحديد عناصر جديدة.',
                )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="studio-btn px-3 py-1.5 text-[12px] rounded-none cursor-pointer whitespace-nowrap"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              data-testid="template-pack-add-pack-btn"
              disabled={packMissingIds.length === 0}
              onClick={() => handleInsert(packMissingIds)}
              className="studio-btn-elevated inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {tr(`Add Entire Pack (${packMissingIds.length})`, `إضافة الحزمة كاملة (${packMissingIds.length})`)}
              </span>
            </button>
            <button
              type="button"
              data-testid="template-pack-add-selected-btn"
              disabled={selectedMissingCount === 0}
              onClick={() => handleInsert(Array.from(selectedIds))}
              className="px-3.5 py-1.5 text-[12px] font-semibold rounded-none bg-accent-soft hover:bg-[#B8E67A] text-surface-input cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap transition-colors"
            >
              {tr(`Add Selected (${selectedMissingCount})`, `إضافة المحدد (${selectedMissingCount})`)}
            </button>
          </div>
        </div>
      }
      footerClassName="bg-surface-well border-white/[0.08] py-3.5"
    >
      {/* Pack Selector Tabs + Insertion Mode */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 bg-surface-base border-b border-white/[0.07] shrink-0">
        <StudioTabStrip
          value={activePack.id}
          onChange={setActivePackId}
          ariaLabel={tr('Template packs', 'حزم القوالب')}
          variant="bordered"
          size="xs"
          className="flex-wrap"
          items={ORNAMENT_TEMPLATE_PACKS.map((pack) => {
            const Icon = packIcon(pack.id);
            const addedInPack = pack.templates.filter((t) => statusMap[t.id]?.inserted).length;
            return {
              value: pack.id,
              label: locale === 'ar' ? pack.titleAr : pack.titleEn,
              icon: <Icon className="w-3.5 h-3.5" />,
              badge: `${addedInPack}/${pack.templates.length}`,
              testId: `template-pack-tab-${pack.id}`,
            };
          })}
        />

        <div className="flex items-center gap-2">
          <span className="text-[11px] text-ink-muted whitespace-nowrap">
            {tr('Insert as', 'نمط الإدراج')}
          </span>
          <StudioSegmentedControl
            value={insertMode}
            onChange={setInsertMode}
            size="sm"
            ariaLabel={tr('Template insertion mode', 'نمط إدراج القوالب')}
            options={[
              {
                value: 'starter_vector',
                label: tr('Starter Vector', 'قالب مبدئي قابل للتعديل'),
                testId: 'template-mode-vector',
              },
              {
                value: 'empty',
                label: tr('Empty Slots', 'خانات فارغة للرسم'),
                testId: 'template-mode-empty',
              },
            ]}
          />
        </div>
      </div>

        {/* Active Pack Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-3.5 bg-surface-base">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <p className="text-[12.5px] text-ink-primary">
                {locale === 'ar' ? activePack.descriptionAr : activePack.descriptionEn}
              </p>
              <div className="text-[11.5px] text-ink-muted tabular-nums">
                <span>
                  {packInsertedCount} / {activePack.templates.length}{' '}
                  {tr('already in project', 'موجودة بالفعل في المشروع')}
                </span>
                <span aria-hidden="true" className="mx-1.5 text-line-strong">·</span>
                <span>
                  {packMissingIds.length} {tr('available to add', 'متاحة للإضافة')}
                </span>
              </div>
            </div>

            {packMissingIds.length > 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set(packMissingIds))}
                  className="studio-btn px-2.5 py-1 text-[11px] rounded-none cursor-pointer whitespace-nowrap"
                >
                  {tr('Select All Missing', 'تحديد المتاح')}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="studio-btn px-2.5 py-1 text-[11px] rounded-none cursor-pointer whitespace-nowrap"
                >
                  {tr('Clear', 'إلغاء التحديد')}
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
            {activePack.templates.map((tpl) => {
              const st = statusMap[tpl.id];
              const inserted = Boolean(st?.inserted);
              const selected = !inserted && selectedIds.has(tpl.id);

              return (
                <button
                  key={tpl.id}
                  type="button"
                  data-testid={`template-pack-item-${tpl.id}`}
                  disabled={inserted}
                  aria-pressed={selected}
                  onClick={() => toggleItem(tpl.id)}
                  className={`text-start p-2.5 rounded-none border flex flex-col gap-2 transition-colors ${
                    inserted
                      ? 'bg-surface-well border-white/[0.06] opacity-75 cursor-default'
                      : selected
                        ? 'bg-[#1D232D] border-accent-soft/60 cursor-pointer'
                        : 'bg-surface-panel border-white/[0.08] hover:border-white/[0.2] cursor-pointer'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 w-full">
                    <span
                      dir="rtl"
                      className="text-[16px] font-arabic-specimen text-ink-bright leading-none"
                    >
                      {tpl.referenceDisplay}
                    </span>

                    {inserted ? (
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-accent-soft whitespace-nowrap">
                        <CheckCircle weight="fill" className="w-3.5 h-3.5" />
                        <span>{tr('Added', 'مضاف')}</span>
                      </span>
                    ) : (
                      <span
                        className={`w-4 h-4 rounded-none border inline-flex items-center justify-center shrink-0 ${
                          selected
                            ? 'bg-accent-soft border-accent-soft text-surface-input'
                            : 'border-white/[0.2] bg-surface-input'
                        }`}
                      >
                        {selected && <Check weight="bold" className="w-3 h-3" />}
                      </span>
                    )}
                  </div>

                  <TemplateVectorPreview tpl={tpl} />

                  <div className="min-w-0 w-full space-y-0.5">
                    <div className="text-[11.5px] font-medium text-ink-primary truncate">
                      {locale === 'ar' ? tpl.arabicName : tpl.transliteration}
                    </div>
                    <div
                      dir="ltr"
                      className="text-[10px] font-mono text-ink-subtle truncate tabular-nums"
                    >
                      {tpl.unicode ?? `GSUB ${tpl.openTypeFeature ?? 'dlig'}`} · {tpl.productionName}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
    </StudioModal>
  );
}
