import {
  CheckCircle,
  Circle,
  Clock,
  Stack,
  Warning,
  WarningCircle,
} from '@phosphor-icons/react';
import type { GlyphStatus } from '../../domain/types';
import { localizeGlyphStatus, type UiLocale } from '../../i18n/uiLocale';

export function InventoryStatusIndicator({
  status,
  locale,
  isComposite = false,
}: {
  status: GlyphStatus;
  locale: UiLocale;
  isComposite?: boolean;
}) {
  if (isComposite && status !== 'invalid' && status !== 'needs_review') {
    return (
      <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-sky-400">
        <Stack weight="fill" className="w-3 h-3 shrink-0" />
        {locale === 'ar' ? 'مركّب' : 'Linked'}
      </span>
    );
  }

  const label = localizeGlyphStatus(status, locale);
  switch (status) {
    case 'ready':
      return (
        <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-accent-primary">
          <CheckCircle weight="fill" className="w-3 h-3 shrink-0" />
          {label}
        </span>
      );
    case 'imported':
      return (
        <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-ink-primary">
          <Clock weight="fill" className="w-3 h-3 shrink-0 text-ink-secondary" />
          {label}
        </span>
      );
    case 'needs_review':
      return (
        <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-status-warn-soft">
          <Warning weight="fill" className="w-3 h-3 shrink-0 text-status-warn" />
          {label}
        </span>
      );
    case 'invalid':
      return (
        <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-status-danger-soft">
          <WarningCircle weight="fill" className="w-3 h-3 shrink-0 text-status-danger" />
          {label}
        </span>
      );
    case 'empty':
    default:
      return (
        <span className="inline-flex items-center gap-1 text-[10.5px] text-ink-subtle">
          <Circle weight="regular" className="w-2.5 h-2.5 shrink-0 opacity-60" />
          {label}
        </span>
      );
  }
}
