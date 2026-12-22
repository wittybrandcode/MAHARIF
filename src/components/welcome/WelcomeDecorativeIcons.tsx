import type { WelcomeShortcutActionId } from '../../domain/welcomeScreenModel';

interface WelcomeDecorativeIconProps {
  id: WelcomeShortcutActionId;
  className?: string;
}

const STROKE_PROPS = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1,
  vectorEffect: 'non-scaling-stroke' as const,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

/**
 * Precision 1px non-scaling-stroke decorative corner icons for the Welcome Screen cards.
 * Guarantees true 1px architectural hairlines even when scaled to 176px watermarks.
 */
export function WelcomeDecorativeIcon({ id, className }: WelcomeDecorativeIconProps) {
  return (
    <svg
      viewBox="0 0 256 256"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {id === 'workspace' && (
        <g>
          <path
            {...STROKE_PROPS}
            d="M 32 224 L 64 112 L 136 40 L 216 120 L 144 192 Z"
          />
          <path
            {...STROKE_PROPS}
            d="M 136 40 L 160 16 L 240 96 L 216 120 Z"
          />
          <circle {...STROKE_PROPS} cx="124" cy="132" r="20" />
          <line {...STROKE_PROPS} x1="32" y1="224" x2="110" y2="146" />
        </g>
      )}

      {id === 'inventory' && (
        <g>
          <rect {...STROKE_PROPS} x="44" y="44" width="72" height="72" />
          <rect {...STROKE_PROPS} x="140" y="44" width="72" height="72" />
          <rect {...STROKE_PROPS} x="44" y="140" width="72" height="72" />
          <rect {...STROKE_PROPS} x="140" y="140" width="72" height="72" />
        </g>
      )}

      {id === 'metrics' && (
        <g transform="rotate(-45 128 128)">
          <rect {...STROKE_PROPS} x="20" y="88" width="216" height="80" />
          <line {...STROKE_PROPS} x1="56" y1="88" x2="56" y2="120" />
          <line {...STROKE_PROPS} x1="92" y1="88" x2="92" y2="114" />
          <line {...STROKE_PROPS} x1="128" y1="88" x2="128" y2="126" />
          <line {...STROKE_PROPS} x1="164" y1="88" x2="164" y2="114" />
          <line {...STROKE_PROPS} x1="200" y1="88" x2="200" y2="120" />
        </g>
      )}

      {id === 'preview' && (
        <g>
          <line {...STROKE_PROPS} x1="96" y1="32" x2="96" y2="56" />
          <line {...STROKE_PROPS} x1="32" y1="56" x2="160" y2="56" />
          <path {...STROKE_PROPS} d="M 128 56 C 122 104, 88 136, 40 156" />
          <path {...STROKE_PROPS} d="M 68 84 C 86 114, 114 138, 152 156" />
          <path {...STROKE_PROPS} d="M 136 216 L 184 112 L 232 216" />
          <line {...STROKE_PROPS} x1="152" y1="184" x2="216" y2="184" />
        </g>
      )}

      {id === 'build' && (
        <g transform="rotate(45 128 128)">
          <rect {...STROKE_PROPS} x="108" y="100" width="40" height="136" />
          <path
            {...STROKE_PROPS}
            d="M 52 56 L 176 56 C 204 56, 224 72, 232 96 L 204 100 C 194 88, 182 86, 168 86 L 160 86 L 160 100 L 96 100 L 96 86 L 52 86 Z"
          />
          <rect {...STROKE_PROPS} x="36" y="48" width="16" height="46" />
        </g>
      )}

      {id === 'projects' && (
        <g>
          <path
            {...STROKE_PROPS}
            d="M 64 80 L 64 56 A 8 8 0 0 1 72 48 L 122 48 L 146 72 L 216 72 A 8 8 0 0 1 224 80 L 224 176 A 8 8 0 0 1 216 184 L 200 184"
          />
          <path
            {...STROKE_PROPS}
            d="M 32 88 A 8 8 0 0 1 40 80 L 92 80 L 116 104 L 192 104 A 8 8 0 0 1 200 112 L 200 200 A 8 8 0 0 1 192 208 L 40 208 A 8 8 0 0 1 32 200 Z"
          />
        </g>
      )}
    </svg>
  );
}
