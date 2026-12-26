import { Article, CheckSquareOffset, GridFour, TextAa } from '@phosphor-icons/react';
import { useUiLocale } from '../../i18n/uiLocale';

export type TextPreviewMode = 'proof' | 'specimen' | 'micro' | 'qa';

interface PreviewModeHeaderProps {
  previewMode: TextPreviewMode;
  familyName: string;
  styleName: string;
  unitsPerEm: number;
  onChangeMode: (mode: TextPreviewMode) => void;
}

export function PreviewModeHeader({
  previewMode,
  familyName,
  styleName,
  unitsPerEm,
  onChangeMode,
}: PreviewModeHeaderProps) {
  const { tr } = useUiLocale();

  return (
    <div className="h-[38px] shrink-0 px-5 bg-surface-well border-b border-white/[0.07] flex items-center justify-between gap-3 overflow-x-auto">
      <div
        role="tablist"
        aria-label={tr('Preview workspace mode', 'وضع معاينة الخط')}
        className="inline-flex p-0.5 bg-surface-input border border-white/[0.08] rounded-none gap-0.5 shrink-0"
      >
        <button
          type="button"
          role="tab"
          data-testid="preview-mode-proof"
          aria-selected={previewMode === 'proof'}
          onClick={() => onChangeMode('proof')}
          className={`inline-flex items-center gap-1.5 px-3 py-1 text-[11.5px] font-medium rounded-none cursor-pointer transition-colors whitespace-nowrap ${
            previewMode === 'proof'
              ? 'bg-surface-elevated text-ink-bright shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
              : 'text-ink-muted hover:text-ink-primary'
          }`}
        >
          <TextAa weight={previewMode === 'proof' ? 'fill' : 'regular'} className="w-3.5 h-3.5" />
          <span>{tr('Shaping & Proof', 'معاينة التشكيل والربط')}</span>
        </button>
        <button
          type="button"
          role="tab"
          data-testid="preview-mode-specimen"
          aria-selected={previewMode === 'specimen'}
          onClick={() => onChangeMode('specimen')}
          className={`inline-flex items-center gap-1.5 px-3 py-1 text-[11.5px] font-medium rounded-none cursor-pointer transition-colors whitespace-nowrap ${
            previewMode === 'specimen'
              ? 'bg-surface-elevated text-ink-bright shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
              : 'text-ink-muted hover:text-ink-primary'
          }`}
        >
          <Article weight={previewMode === 'specimen' ? 'fill' : 'regular'} className="w-3.5 h-3.5" />
          <span>{tr('Waterfall & Specimen', 'عينة الخط والتدرّج')}</span>
        </button>
        <button
          type="button"
          role="tab"
          data-testid="preview-mode-micro"
          aria-selected={previewMode === 'micro'}
          onClick={() => onChangeMode('micro')}
          className={`inline-flex items-center gap-1.5 px-3 py-1 text-[11.5px] font-medium rounded-none cursor-pointer transition-colors whitespace-nowrap ${
            previewMode === 'micro'
              ? 'bg-surface-elevated text-ink-bright shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
              : 'text-ink-muted hover:text-ink-primary'
          }`}
        >
          <GridFour weight={previewMode === 'micro' ? 'fill' : 'regular'} className="w-3.5 h-3.5" />
          <span>{tr('Micro-Size Lab', 'مختبر الأحجام الصغيرة')}</span>
        </button>
        <button
          type="button"
          role="tab"
          data-testid="preview-mode-qa"
          aria-selected={previewMode === 'qa'}
          onClick={() => onChangeMode('qa')}
          className={`inline-flex items-center gap-1.5 px-3 py-1 text-[11.5px] font-medium rounded-none cursor-pointer transition-colors whitespace-nowrap ${
            previewMode === 'qa'
              ? 'bg-surface-elevated text-ink-bright shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
              : 'text-ink-muted hover:text-ink-primary'
          }`}
        >
          <CheckSquareOffset weight={previewMode === 'qa' ? 'fill' : 'regular'} className="w-3.5 h-3.5" />
          <span>{tr('Shaping QA Studio', 'تدقيق الوصل والتشكيل')}</span>
        </button>
      </div>

      <span dir="ltr" className="hidden sm:inline text-[11px] font-mono tabular-nums text-ink-subtle shrink-0">
        {familyName} {styleName} · {unitsPerEm} UPM
      </span>
    </div>
  );
}
