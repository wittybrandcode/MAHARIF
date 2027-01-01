import {
  MAHARIF_LOGO_BODY_PATHS,
  MAHARIF_LOGO_NUQTA_RECT,
  MAHARIF_LOGO_VIEWBOX,
} from '../domain/brandLogoPaths';

/**
 * Kept as a lightweight no-op export for backwards compatibility with shell callers
 * now that the official calligraphic wordmark uses native two-tone vector paths.
 */
export function MaharifWordmarkFilters() {
  return null;
}

interface MaharifWordmarkProps {
  className?: string;
}

/**
 * Official MAHARIF Arabic calligraphic wordmark (`محارف`) rendered from canonical
 * vector outlines with crisp white letterforms and signature `#8CC63F` diamond nuqta.
 */
export function MaharifWordmark({ className = 'text-[24px]' }: MaharifWordmarkProps) {
  return (
    <span
      dir="rtl"
      lang="ar"
      className={`inline-flex items-center shrink-0 select-none ${className}`}
    >
      <svg
        viewBox={MAHARIF_LOGO_VIEWBOX}
        role="img"
        aria-label="محارف"
        focusable="false"
        className="h-[1.22em] w-auto block overflow-visible"
      >
        <g fill="#FFFFFF">
          {MAHARIF_LOGO_BODY_PATHS.map((d, index) => (
            <path key={index} d={d} />
          ))}
        </g>
        <rect
          x={MAHARIF_LOGO_NUQTA_RECT.x}
          y={MAHARIF_LOGO_NUQTA_RECT.y}
          width={MAHARIF_LOGO_NUQTA_RECT.width}
          height={MAHARIF_LOGO_NUQTA_RECT.height}
          transform={MAHARIF_LOGO_NUQTA_RECT.transform}
          fill="var(--color-accent-primary)"
        />
      </svg>
    </span>
  );
}
