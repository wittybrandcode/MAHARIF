export function MaharifWordmarkFilters() {
  return (
    <svg aria-hidden="true" className="absolute w-0 h-0 overflow-hidden pointer-events-none">
      <defs>
        <filter id="maharif-white-body-filter" colorInterpolationFilters="sRGB">
          <feFlood floodColor="#FFFFFF" floodOpacity="1" result="white" />
          <feComposite in="white" in2="SourceAlpha" operator="in" />
        </filter>
        <filter id="maharif-green-dot-filter" colorInterpolationFilters="sRGB">
          <feFlood floodColor="#8CC63F" floodOpacity="1" result="green" />
          <feComposite in="green" in2="SourceAlpha" operator="in" />
        </filter>
      </defs>
    </svg>
  );
}

interface MaharifWordmarkProps {
  className?: string;
}

/**
 * Signature MAHARIF Arabic wordmark (`محارف`) rendered in Reem Kufi Fun
 * with crisp white letterforms and signature `#8CC63F` lime-green Feh dot.
 */
export function MaharifWordmark({ className = 'text-[24px]' }: MaharifWordmarkProps) {
  return (
    <span
      dir="rtl"
      lang="ar"
      className={`relative inline-block font-logo-kufi font-bold leading-[1.25] tracking-normal whitespace-nowrap select-none ${className}`}
    >
      <span
        className="text-white"
        style={{
          clipPath:
            'polygon(-8% -8%, 24% -8%, 24% 36.6%, 40% 36.6%, 40% -8%, 108% -8%, 108% 108%, -8% 108%)',
          filter: 'url(#maharif-white-body-filter)',
        }}
      >
        محارف
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 text-accent-primary"
        style={{
          clipPath: 'polygon(24% -8%, 40% -8%, 40% 36.6%, 24% 36.6%)',
          filter: 'url(#maharif-green-dot-filter)',
        }}
      >
        محارف
      </span>
    </span>
  );
}
