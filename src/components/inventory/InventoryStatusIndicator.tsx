import { CheckCircle, Circle, Clock, Warning, WarningCircle } from '@phosphor-icons/react';
import type { GlyphStatus } from '../../domain/types';
import { localizeGlyphStatus, type UiLocale } from '../../i18n/uiLocale';

export function InventoryStatusIndicator({
  status,
  locale,
}: {
  status: GlyphStatus;
  locale: UiLocale;
}) {
  const label = localizeGlyphStatus(status, locale);
  switch (status) {
    case 'ready':
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#8CC63F]">
          <CheckCircle weight="fill" className="w-3 h-3 shrink-0" />
          {label}
        </span>
      );
    case 'imported':
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#DCE0E8]">
          <Clock weight="fill" className="w-3 h-3 shrink-0" />
          {label}
        </span>
      );
    case 'needs_review':
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#B8BEC9]">
          <Warning weight="fill" className="w-3 h-3 shrink-0" />
          {label}
        </span>
      );
    case 'invalid':
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#F87171]">
          <WarningCircle weight="fill" className="w-3 h-3 shrink-0" />
          {label}
        </span>
      );
    case 'empty':
    default:
      return (
        <span className="inline-flex items-center gap-1 text-[11px] text-[#8E95A2]">
          <Circle weight="fill" className="w-2.5 h-2.5 shrink-0 opacity-60" />
          {label}
        </span>
      );
  }
}
