import { useState } from 'react';
import { Check, MagicWand, PenNib, SlidersHorizontal } from '@phosphor-icons/react';
import { useUiLocale } from '../../../../i18n/uiLocale';
import { StudioNumberInput } from '../../../ui/StudioNumberInput';

interface SpineEmptyGuideCardProps {
  onStartDrawLiveSpine?: () => void;
}

export function SpineEmptyGuideCard({ onStartDrawLiveSpine }: SpineEmptyGuideCardProps) {
  const { tr } = useUiLocale();

  return (
    <div className="p-2.5 bg-surface-base border border-white/[0.07] rounded-none space-y-2">
      <div className="text-[10.5px] text-ink-primary font-semibold">
        {tr('How to use Live Variable Spine', 'كيف تستخدم السبلاين الحي المتغير')}
      </div>
      <ol className="space-y-1 text-[10px] text-ink-muted leading-relaxed list-decimal list-inside">
        <li>
          {tr(
            'Click "Draw New Live Spine" below and place points on canvas.',
            'اضغط «ارسم سبلاين حي جديد» بالأسفل وضع نقاط المسار على اللوحة.',
          )}
        </li>
        <li>
          {tr(
            'Press Enter or Double-click to finish — the spine stays live & open for editing.',
            'اضغط Enter أو نقر مزدوج للإنهاء — يبقى السبلاين حياً ومفتوحاً للتعديل.',
          )}
        </li>
        <li>
          {tr(
            'Drag width handles with (W) or reshape curve nodes with (N) anytime — no Bake needed.',
            'اسحب أذرع السماكة بـ (W) أو عدّل العقد بـ (N) في أي وقت بدون Bake.',
          )}
        </li>
      </ol>
      {onStartDrawLiveSpine && (
        <button
          type="button"
          data-testid="inspector-start-draw-spine"
          onClick={onStartDrawLiveSpine}
          className="w-full py-1.5 px-2 studio-btn-elevated inline-flex items-center justify-center gap-1.5 text-[10.5px] font-medium cursor-pointer"
        >
          <PenNib weight="regular" className="w-3.5 h-3.5 text-accent-primary" />
          <span>{tr('Draw New Live Spine', 'ارسم سبلاين حي جديد')}</span>
        </button>
      )}
    </div>
  );
}

interface SpineProjectWeightScalerCardProps {
  firstOpenContourId: string | null;
  projectSpineStats: { glyphCount: number; spineCount: number };
  onConvertOpenContourToLiveSpine: (contourId: string) => void;
  onScaleProjectLiveSpinesWeight?: (
    multiplier: number,
  ) => { updatedGlyphCount: number; updatedSpineCount: number } | null;
}

export function SpineProjectWeightScalerCard({
  firstOpenContourId,
  projectSpineStats,
  onConvertOpenContourToLiveSpine,
  onScaleProjectLiveSpinesWeight,
}: SpineProjectWeightScalerCardProps) {
  const { tr } = useUiLocale();
  const [scalerOpen, setScalerOpen] = useState(false);
  const [weightMultiplier, setWeightMultiplier] = useState('1.15');

  const handleApplyWeightScale = () => {
    if (!onScaleProjectLiveSpinesWeight) return;
    const parsed = Number(weightMultiplier);
    if (!Number.isFinite(parsed) || parsed < 0.2 || parsed > 4) return;
    onScaleProjectLiveSpinesWeight(parsed);
  };

  return (
    <>
      {firstOpenContourId && (
        <button
          type="button"
          data-testid="convert-open-contour-to-spine"
          onClick={() => onConvertOpenContourToLiveSpine(firstOpenContourId)}
          className="w-full py-1.5 px-2 studio-btn-primary inline-flex items-center justify-center gap-1.5 text-[10.5px] font-semibold cursor-pointer"
        >
          <MagicWand weight="bold" className="w-3.5 h-3.5" />
          <span>
            {tr('Convert Open Path → Live Spine', 'تحويل المسار المفتوح ← سبلاين حي')}
          </span>
        </button>
      )}

      {onScaleProjectLiveSpinesWeight && projectSpineStats.spineCount > 0 && (
        <div className="bg-surface-base border border-white/[0.07] rounded-none p-2.5 space-y-2">
          <button
            type="button"
            data-testid="project-weight-scaler-toggle"
            onClick={() => setScalerOpen((prev) => !prev)}
            className="w-full flex items-center justify-between gap-1 text-[10.5px] font-medium text-ink-primary cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <SlidersHorizontal weight="regular" className="w-3.5 h-3.5 text-ink-muted" />
              <span>{tr('Project Weight Scaler', 'تعديل وزن المشروع بالكامل')}</span>
            </span>
            <span dir="ltr" className="font-mono text-[9.5px] text-ink-subtle tabular-nums">
              {projectSpineStats.spineCount}s / {projectSpineStats.glyphCount}g
            </span>
          </button>

          {scalerOpen && (
            <div
              data-testid="project-weight-scaler-panel"
              className="space-y-2 pt-2 border-t border-white/[0.06]"
            >
              <div className="grid grid-cols-4 gap-1" dir="ltr">
                {['0.75', '0.85', '1.15', '1.25'].map((val) => (
                  <button
                    key={val}
                    type="button"
                    data-testid={`weight-scale-preset-${val}`}
                    onClick={() => setWeightMultiplier(val)}
                    className={`py-0.5 font-mono text-[10px] cursor-pointer ${
                      weightMultiplier === val ? 'studio-btn-active' : 'studio-btn'
                    }`}
                  >
                    {val}×
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <StudioNumberInput
                  size="xs"
                  prefix="×"
                  data-testid="weight-scale-input"
                  aria-label={tr('Weight scale multiplier', 'معامل تكبير السماكة')}
                  min={0.25}
                  max={3}
                  step={0.05}
                  value={weightMultiplier}
                  onChange={(e) => setWeightMultiplier(e.target.value)}
                  className="w-24 shrink-0"
                />
                <button
                  type="button"
                  data-testid="apply-project-spine-weight-scale"
                  onClick={handleApplyWeightScale}
                  className="flex-1 h-6 px-2 studio-btn-primary inline-flex items-center justify-center gap-1 text-[10.5px] font-semibold cursor-pointer"
                >
                  <Check weight="bold" className="w-3 h-3" />
                  <span>{tr('Scale All Spines', 'تطبيق على الجميع')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
