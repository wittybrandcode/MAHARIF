import { useState } from 'react';
import { Broom, Warning, X } from '@phosphor-icons/react';
import type { GlyphWindingReport } from '../../../../domain/pathGeometry';
import { useUiLocale } from '../../../../i18n/uiLocale';

export interface PathHygieneAlertBannerProps {
  glyphId: string;
  windingReport: GlyphWindingReport | null;
  hiddenWhileDragging: boolean;
  onFixPathHygiene?: () => void;
}

export function PathHygieneAlertBanner({
  glyphId,
  windingReport,
  hiddenWhileDragging,
  onFixPathHygiene,
}: PathHygieneAlertBannerProps) {
  const { locale, tr } = useUiLocale();
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);

  if (hiddenWhileDragging || !windingReport || !onFixPathHygiene) {
    return null;
  }

  const hasWinding = windingReport.hasWindingIssues;
  const hasOverlap = windingReport.hasOverlapOrSelfIntersection;
  if (!hasWinding && !hasOverlap) {
    return null;
  }

  const issueKey = `${glyphId}:${windingReport.conflictCount}:${windingReport.overlappingContourCount}:${windingReport.selfIntersectingCount}`;
  if (dismissedKey === issueKey) {
    return null;
  }

  const message =
    hasWinding && hasOverlap
      ? tr('Path winding & overlap detected', 'تم رصد تداخل واتجاه مسار معكوس')
      : hasOverlap
        ? tr('Self-intersection or overlapping contours', 'تداخل ذاتي أو مسارات متداخلة')
        : tr('Reversed contour winding detected', 'اتجاه التفاف مسار معكوس');

  return (
    <div
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      role="status"
      aria-live="polite"
      data-testid="workspace-path-hygiene-alert"
      data-winding-issue={hasWinding ? 'true' : 'false'}
      data-overlap-issue={hasOverlap ? 'true' : 'false'}
      onMouseDown={(e) => e.stopPropagation()}
      className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 pointer-events-auto inline-flex items-center gap-2.5 ps-2.5 pe-1.5 py-1 rounded-none bg-surface-panel/95 border border-status-warn/45 border-s-2 border-s-status-warn shadow-lg whitespace-nowrap max-w-[92%]"
    >
      <Warning weight="fill" className="w-3.5 h-3.5 text-status-warn shrink-0" />
      <span className="text-[11px] font-medium text-ink-primary truncate">{message}</span>
      <button
        type="button"
        data-testid="workspace-path-hygiene-fix-btn"
        onClick={onFixPathHygiene}
        className="h-[22px] px-2 rounded-none bg-status-warn-surface border border-status-warn-border text-status-warn-soft hover:bg-status-warn/25 hover:text-ink-bright text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
      >
        <Broom weight="bold" className="w-3 h-3 shrink-0" />
        <span>{tr('Fix Now', 'إصلاح فوري')}</span>
      </button>
      <button
        type="button"
        data-testid="workspace-path-hygiene-dismiss-btn"
        onClick={() => setDismissedKey(issueKey)}
        aria-label={tr('Dismiss path alert', 'إخفاء تنبيه المسار')}
        className="w-5 h-5 rounded-none inline-flex items-center justify-center text-ink-muted hover:text-ink-primary hover:bg-white/[0.07] transition-colors cursor-pointer shrink-0"
      >
        <X weight="bold" className="w-3 h-3" />
      </button>
    </div>
  );
}
