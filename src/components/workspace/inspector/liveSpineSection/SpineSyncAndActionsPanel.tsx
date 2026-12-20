import { useEffect, useState } from 'react';
import {
  ArrowsLeftRight,
  CaretRight,
  Check,
  Flame,
  PenNib,
  Trash,
} from '@phosphor-icons/react';
import type { LiveSpineStroke } from '../../../../domain/types';
import type { ProjectLiveSpineStylePatch } from '../../../../domain/vector/liveSpineSync';
import { useUiLocale } from '../../../../i18n/uiLocale';

interface SpineSyncAndActionsPanelProps {
  activeSpine: LiveSpineStroke;
  projectSpineStats: { glyphCount: number; spineCount: number };
  onFlipSpineProfile: (spineId: string) => void;
  onBakeLiveSpine: (spineId: string) => void;
  onDeleteLiveSpine: (spineId: string) => void;
  onSyncProjectQalamStyle?: (
    stylePatch: ProjectLiveSpineStylePatch,
  ) => { updatedGlyphCount: number; updatedSpineCount: number } | null;
}

export function SpineSyncAndActionsPanel({
  activeSpine,
  projectSpineStats,
  onFlipSpineProfile,
  onBakeLiveSpine,
  onDeleteLiveSpine,
  onSyncProjectQalamStyle,
}: SpineSyncAndActionsPanelProps) {
  const { locale, tr } = useUiLocale();
  const [confirmBakeSpineId, setConfirmBakeSpineId] = useState<string | null>(null);
  const [qalamSyncOpen, setQalamSyncOpen] = useState(false);
  const [syncAngle, setSyncAngle] = useState(true);
  const [syncContrast, setSyncContrast] = useState(true);
  const [syncCaps, setSyncCaps] = useState(true);
  const [syncWidthScale, setSyncWidthScale] = useState<number>(1);

  useEffect(() => {
    setConfirmBakeSpineId(null);
  }, [activeSpine.id]);

  return (
    <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          data-testid="live-spine-flip"
          onClick={() => onFlipSpineProfile(activeSpine.id)}
          className="py-1 px-2 studio-btn inline-flex items-center justify-center gap-1 text-[10px] cursor-pointer"
        >
          <ArrowsLeftRight weight="bold" className="w-3 h-3" />
          <span>{tr('Flip Profile', 'عكس البروفايل')}</span>
        </button>
        <button
          type="button"
          data-testid="live-spine-delete"
          onClick={() => onDeleteLiveSpine(activeSpine.id)}
          className="py-1 px-2 studio-btn-danger inline-flex items-center justify-center gap-1 text-[10px] cursor-pointer"
        >
          <Trash weight="regular" className="w-3 h-3" />
          <span>{tr('Delete', 'حذف')}</span>
        </button>
      </div>

      {onSyncProjectQalamStyle && projectSpineStats.spineCount > 0 && (
        <div className="space-y-1.5">
          <button
            type="button"
            data-testid="live-spine-sync-qalam-global"
            aria-expanded={qalamSyncOpen}
            onClick={() => setQalamSyncOpen((prev) => !prev)}
            title={tr(
              'Selectively sync Qalam angle, contrast, caps, or relative width across every live spine in the font',
              'توحيد انتقائي لزاوية القلم أو التباين أو النهايات أو السماكة النسبية عبر جميع حروف السبلاين الحي',
            )}
            className={`w-full py-1 px-2 inline-flex items-center justify-between gap-1.5 text-[10px] cursor-pointer ${
              qalamSyncOpen
                ? 'studio-btn-active'
                : 'studio-btn-elevated text-ink-primary hover:text-white'
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <PenNib weight="regular" className="w-3 h-3 text-ink-secondary" />
              <span>
                {tr(
                  `Sync Qalam to All (${projectSpineStats.glyphCount}g)`,
                  `توحيد القلم لكل الحروف (${projectSpineStats.glyphCount})`,
                )}
              </span>
            </span>
            <CaretRight
              weight="bold"
              className={`w-2.5 h-2.5 text-ink-subtle transition-transform ${
                qalamSyncOpen ? 'rotate-90' : locale === 'ar' ? 'rotate-180' : ''
              }`}
            />
          </button>

          {qalamSyncOpen && (
            <div
              data-testid="live-spine-sync-qalam-panel"
              className="p-2.5 bg-surface-input border border-white/[0.07] rounded-none space-y-2 text-[10px]"
            >
              <div className="grid grid-cols-3 gap-1">
                <label className="inline-flex items-center gap-1 text-ink-primary cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="qalam-sync-angle-check"
                    checked={syncAngle}
                    onChange={(e) => setSyncAngle(e.target.checked)}
                    className="accent-accent-primary"
                  />
                  <span>{tr('Angle', 'الزاوية')}</span>
                </label>
                <label className="inline-flex items-center gap-1 text-ink-primary cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="qalam-sync-contrast-check"
                    checked={syncContrast}
                    onChange={(e) => setSyncContrast(e.target.checked)}
                    className="accent-accent-primary"
                  />
                  <span>{tr('Contrast', 'التباين')}</span>
                </label>
                <label className="inline-flex items-center gap-1 text-ink-primary cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="qalam-sync-caps-check"
                    checked={syncCaps}
                    onChange={(e) => setSyncCaps(e.target.checked)}
                    className="accent-accent-primary"
                  />
                  <span>{tr('Caps', 'النهايات')}</span>
                </label>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[9.5px] text-ink-muted">
                  <span>{tr('Relative Width Scale', 'تعديل نسبي للسماكة')}</span>
                  <span dir="ltr" className="font-mono text-accent-soft tabular-nums">
                    {Math.round(syncWidthScale * 100)}%
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1" dir="ltr">
                  {[
                    { label: '-10%', val: 0.9 },
                    { label: '100%', val: 1 },
                    { label: '+10%', val: 1.1 },
                    { label: '+20%', val: 1.2 },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      data-testid={`qalam-sync-scale-${Math.round(opt.val * 100)}`}
                      onClick={() => setSyncWidthScale(opt.val)}
                      className={`py-0.5 text-[9.5px] font-mono cursor-pointer ${
                        Math.abs(syncWidthScale - opt.val) < 1e-3
                          ? 'studio-btn-active'
                          : 'studio-chip text-ink-secondary hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                data-testid="live-spine-sync-qalam-apply"
                disabled={
                  !syncAngle &&
                  !syncContrast &&
                  !syncCaps &&
                  Math.abs(syncWidthScale - 1) < 1e-4
                }
                onClick={() => {
                  const patch: ProjectLiveSpineStylePatch = {};
                  if (syncCaps) {
                    patch.mode = activeSpine.mode;
                    patch.startCap = activeSpine.startCap;
                    patch.endCap = activeSpine.endCap;
                  }
                  if (syncAngle) patch.angleDeg = activeSpine.baseAngleDeg;
                  if (syncContrast) patch.contrast = activeSpine.baseContrast;
                  if (Math.abs(syncWidthScale - 1) > 1e-4) {
                    patch.widthScale = syncWidthScale;
                  }
                  onSyncProjectQalamStyle(patch);
                  setSyncWidthScale(1);
                  setQalamSyncOpen(false);
                }}
                className="w-full py-1 px-2 studio-btn-active disabled:opacity-40 font-semibold text-[10px] inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Check weight="bold" className="w-3 h-3 text-accent-primary" />
                <span>
                  {tr(
                    `Apply to ${projectSpineStats.glyphCount} Glyphs`,
                    `تطبيق على ${projectSpineStats.glyphCount} حرفاً`,
                  )}
                </span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Destructive Bake requires explicit 2-step confirmation */}
      {confirmBakeSpineId === activeSpine.id ? (
        <div
          data-testid="live-spine-bake-confirm-box"
          className="p-2 bg-status-warn/[0.1] border border-status-warn/35 rounded-none space-y-1.5"
        >
          <div className="text-[9.5px] text-status-warn-soft leading-snug">
            {tr(
              'Convert permanently to static outline? Not needed for export.',
              'تحويل نهائي لمحيط ثابت؟ التصدير لا يتطلب Bake ويبقى السبلاين حياً.',
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="live-spine-bake-confirm"
              onClick={() => {
                setConfirmBakeSpineId(null);
                onBakeLiveSpine(activeSpine.id);
              }}
              className="py-1 px-2 bg-[#B45309] hover:bg-status-warn text-white text-[10px] font-semibold rounded-none cursor-pointer"
            >
              {tr('Confirm Bake', 'تأكيد التحويل')}
            </button>
            <button
              type="button"
              data-testid="live-spine-bake-cancel"
              onClick={() => setConfirmBakeSpineId(null)}
              className="py-1 px-2 studio-btn text-[10px] cursor-pointer"
            >
              {tr('Cancel', 'إلغاء')}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          data-testid="live-spine-bake"
          onClick={() => setConfirmBakeSpineId(activeSpine.id)}
          title={tr(
            'Optional: flatten into static contours for manual outline node sculpting',
            'اختياري: تسطيح نهائي إلى محيط ثابت للنحت اليدوي',
          )}
          className="w-full py-1 px-2 studio-btn inline-flex items-center justify-center gap-1 text-[10px] text-ink-secondary hover:text-status-warn-soft cursor-pointer"
        >
          <Flame weight="regular" className="w-3 h-3" />
          <span>{tr('Flatten / Bake Outline (Optional)', 'تحويل نهائي لمحيط ثابت (اختياري)')}</span>
        </button>
      )}
    </div>
  );
}
