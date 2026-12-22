import { APP_RELEASE_INFO } from '../../domain/welcomeScreenModel';
import {
  computeRtlWordmarkRevealClip,
  type WelcomeBootStagePhase,
} from '../../domain/welcomeBootState';

interface WelcomeBootStageProps {
  phase: Exclude<WelcomeBootStagePhase, 'ready'>;
  strokeProgress: number;
  onEnter: () => void;
  loadingLabel: string;
  enterLabel: string;
}

/**
 * 3-stage cinematic MAHARIF boot stage over the live Pixels background:
 * 01 (`loading`): Unified outer-contour `محارف` stroke progressively forms
 *    right-to-left (`م → ف`) with a continuous luminous light sweep.
 * 02 (`awaiting-click`): Loading complete — wordmark fills into pure crisp
 *    solid white and becomes clickable to enter the studio container grid.
 * 03 (`exiting`): Clicking the logo smoothly dissolves this stage while the
 *    Liquid Glass containers stagger into view.
 */
export function WelcomeBootStage({
  phase,
  strokeProgress,
  onEnter,
  loadingLabel,
  enterLabel,
}: WelcomeBootStageProps) {
  const shortVersion = APP_RELEASE_INFO.version.split('.').slice(0, 2).join('.');
  const isComplete = phase === 'awaiting-click' || phase === 'exiting';
  const isInteractive = phase === 'awaiting-click';
  const isExiting = phase === 'exiting';
  const clipRect = computeRtlWordmarkRevealClip(isComplete ? 1 : strokeProgress);

  const logoContent = (
    <>
      <svg
        viewBox="0 0 420 176"
        aria-hidden="true"
        focusable="false"
        className="w-[260px] sm:w-[324px] h-auto overflow-visible"
      >
        <defs>
          <filter
            id="maharif-boot-outline-filter"
            x="-15%"
            y="-20%"
            width="130%"
            height="140%"
          >
            <feMorphology
              in="SourceAlpha"
              operator="dilate"
              radius="1.45"
              result="dilated"
            />
            <feComposite
              in="dilated"
              in2="SourceAlpha"
              operator="out"
              result="ring"
            />
            <feFlood floodColor="white" floodOpacity="1" result="white" />
            <feComposite in="white" in2="ring" operator="in" />
          </filter>

          <mask
            id="maharif-boot-outline-mask"
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="420"
            height="176"
          >
            <text
              x="210"
              y="122"
              direction="rtl"
              lang="ar"
              textAnchor="middle"
              fontFamily='"Reem Kufi Fun", "Cairo", sans-serif'
              fontSize="116"
              fontWeight="700"
              fill="white"
              filter="url(#maharif-boot-outline-filter)"
            >
              محارف
            </text>
          </mask>

          <mask
            id="maharif-boot-fill-mask"
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="420"
            height="176"
            style={{ maskType: 'alpha' }}
          >
            <text
              x="210"
              y="122"
              direction="rtl"
              lang="ar"
              textAnchor="middle"
              fontFamily='"Reem Kufi Fun", "Cairo", sans-serif'
              fontSize="116"
              fontWeight="700"
              fill="white"
            >
              محارف
            </text>
          </mask>

          <clipPath id="maharif-boot-stroke-progress-clip">
            <rect x={clipRect.x} y="0" width={clipRect.width} height="176" />
          </clipPath>

          <linearGradient
            id="maharif-boot-outline-base"
            x1="0%"
            y1="0%"
            x2="100%"
            y2="100%"
          >
            <stop offset="0%" stopColor="var(--color-accent-bright)" stopOpacity="0.92" />
            <stop offset="50%" stopColor="var(--color-accent-primary)" stopOpacity="0.68" />
            <stop offset="100%" stopColor="var(--color-accent-soft)" stopOpacity="0.88" />
          </linearGradient>
        </defs>

        {/* Stage 01: Subtle blueprint guide contour + RTL progressive glowing stroke */}
        {!isComplete && (
          <g>
            {/* Faint architectural silhouette track so stroke formation reads clearly */}
            <g mask="url(#maharif-boot-outline-mask)" opacity="0.16">
              <rect width="420" height="176" fill="var(--color-accent-primary)" />
            </g>

            {/* Progressive RTL stroke tracing from م to ف with infinite light sweep */}
            <g
              clipPath="url(#maharif-boot-stroke-progress-clip)"
              className="welcome-boot-outline-glow"
            >
              <g mask="url(#maharif-boot-outline-mask)">
                <rect
                  width="420"
                  height="176"
                  fill="url(#maharif-boot-outline-base)"
                />
                <rect
                  width="420"
                  height="176"
                  fill="white"
                  className="welcome-boot-outline-sweep"
                />
              </g>
            </g>
          </g>
        )}

        {/* Stage 02: Pure crisp solid white fill revealed once loading completes */}
        <g
          data-testid="welcome-boot-filled-wordmark"
          data-filled={isComplete ? 'true' : 'false'}
          className={`welcome-boot-fill-layer ${
            isComplete ? 'welcome-boot-fill-visible' : 'welcome-boot-fill-hidden'
          }`}
        >
          <g mask="url(#maharif-boot-fill-mask)">
            <rect width="420" height="176" fill="white" />
          </g>
        </g>
      </svg>

      <div
        dir="ltr"
        data-testid="welcome-boot-version"
        className={`mt-1 inline-flex items-baseline gap-2.5 text-[13px] font-mono font-semibold tracking-[0.34em] uppercase transition-colors duration-300 ${
          isComplete ? 'text-white' : 'text-accent-soft'
        }`}
      >
        <span>{APP_RELEASE_INFO.brandEn}</span>
        <span className="tracking-[0.16em] text-ink-secondary/85">
          V{shortVersion}
        </span>
      </div>

      {/* Minimalist inline 1px-stroke click cue icon (zero icon-pack boot cost) */}
      <div
        aria-hidden="true"
        data-testid="welcome-boot-enter-icon"
        className={`mt-5 h-7 flex items-center justify-center transition-all duration-500 ${
          isInteractive
            ? 'opacity-80 group-hover/boot:opacity-100 translate-y-0 text-accent-soft group-hover/boot:text-white'
            : 'opacity-0 translate-y-1.5 text-ink-tertiary'
        }`}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinecap="square"
          strokeLinejoin="miter"
          className={isInteractive ? 'welcome-boot-cue-float' : ''}
        >
          <path d="M9 9L13.5 20L15.6 15.6L20 13.5L9 9Z" />
          <line x1="9" y1="3" x2="9" y2="5.5" />
          <line x1="3" y1="9" x2="5.5" y2="9" />
          <line x1="4.7" y1="4.7" x2="6.5" y2="6.5" />
          <line x1="13.3" y1="4.7" x2="11.5" y2="6.5" />
          <line x1="4.7" y1="13.3" x2="6.5" y2="11.5" />
        </svg>
      </div>
    </>
  );

  return (
    <div
      data-testid="welcome-boot-stage"
      data-boot-phase={phase}
      role={isInteractive ? undefined : 'status'}
      aria-live={isInteractive ? undefined : 'polite'}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center px-6 select-none ${
        isInteractive ? 'pointer-events-auto' : 'pointer-events-none'
      } ${isExiting ? 'welcome-boot-stage-exit' : 'welcome-boot-stage-enter'}`}
    >
      {isInteractive ? (
        <button
          type="button"
          onClick={onEnter}
          data-testid="welcome-boot-enter-btn"
          aria-label={enterLabel}
          className="group/boot flex flex-col items-center bg-transparent border-0 p-4 cursor-pointer transition-transform duration-300 hover:scale-[1.03] active:scale-[0.99] focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-accent-primary"
        >
          {logoContent}
        </button>
      ) : (
        <div className="flex flex-col items-center p-4">
          {logoContent}
          <span className="sr-only">{loadingLabel}</span>
        </div>
      )}
    </div>
  );
}
