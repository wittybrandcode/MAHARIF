import { useState, type ReactNode } from 'react';
import { CaretRight } from '@phosphor-icons/react';
import { useUiLocale } from '../../i18n/uiLocale';

interface StudioAccordionSectionProps {
  title: string;
  badge?: string | number;
  defaultOpen?: boolean;
  open?: boolean;
  onToggle?: (nextOpen: boolean) => void;
  actions?: ReactNode;
  children: ReactNode;
  testId?: string;
  className?: string;
}

export function StudioAccordionSection({
  title,
  badge,
  defaultOpen = true,
  open: controlledOpen,
  onToggle,
  actions,
  children,
  testId,
  className = '',
}: StudioAccordionSectionProps) {
  const { locale } = useUiLocale();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isOpen = controlledOpen ?? uncontrolledOpen;

  const handleToggle = () => {
    const next = !isOpen;
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next);
    }
    onToggle?.(next);
  };

  return (
    <section
      data-testid={testId}
      className={`border-t border-[#3A3E47] ${className}`}
    >
      <div className="h-[30px] px-3 bg-[#2A2E37] flex items-center justify-between gap-2 select-none">
        <button
          type="button"
          onClick={handleToggle}
          aria-expanded={isOpen}
          className="min-w-0 flex items-center gap-1.5 text-[11px] font-semibold text-[#DCE0E8] hover:text-white cursor-pointer truncate"
        >
          <CaretRight
            weight="fill"
            className={`w-3 h-3 shrink-0 text-[#8CC63F] transition-transform duration-150 ${
              isOpen ? 'rotate-90' : locale === 'ar' ? 'rotate-180' : ''
            }`}
          />
          <span className="truncate">{title}</span>
          {badge !== undefined && (
            <span className="text-[10px] font-mono tabular-nums text-[#B8BEC9] shrink-0">
              {badge}
            </span>
          )}
        </button>
        {actions && <div className="flex items-center gap-1 shrink-0">{actions}</div>}
      </div>
      {isOpen && <div className="px-3 py-2.5 bg-[#232730]">{children}</div>}
    </section>
  );
}
