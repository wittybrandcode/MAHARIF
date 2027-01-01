import {
  MAHARIF_LOGO_BODY_PATHS,
  MAHARIF_LOGO_NUQTA_RECT,
} from '../../domain/brandLogoPaths';
import type { BrandBootMotionMode } from '../../domain/brandMotionConfig';
import { APP_RELEASE_INFO } from '../../domain/welcomeScreenModel';
import {
  computeRtlWordmarkRevealClip,
  type WelcomeBootStagePhase,
} from '../../domain/welcomeBootState';

interface WelcomeBootStageProps {
  phase: Exclude<WelcomeBootStagePhase, 'ready'>;
  strokeProgress: number;
  motionMode?: BrandBootMotionMode;
  customMotionAssetUrl?: string;
  reducedMotion?: boolean;
  onEnter: () => void;
  hasLoadError?: boolean;
  onReload?: () => void;
  loadingLabel: string;
  enterLabel: string;
  reloadLabel?: string;
}

/**
 * 3-stage cinematic MAHARIF boot stage over the live Pixels background:
 * 01 (`loading`): Unified outer-contour `محارف` stroke progressively forms
 *    right-to-left (`م → ف`) with a continuous luminous light sweep.
 * 02 (`awaiting-click`): Loading complete — wordmark fills into pure crisp
 *    solid white and becomes clickable to enter the studio container grid.
 * 03 (`exiting`): Clicking the logo smoothly dissolves this stage while the
 *    Liquid Glass containers stagger into view.
 * Reload recovery (`hasLoadError`): Instead of verbose text or a bulky button,
 *    the `محارف` wordmark itself shifts into a pulsing luminous orange visual
 *    state — clicking the orange logo reloads the studio cleanly.
 */
export function WelcomeBootStage({
  phase,
  strokeProgress,
  motionMode = 'builtin-outline',
  customMotionAssetUrl,
  reducedMotion = false,
  onEnter,
  hasLoadError = false,
  onReload,
  loadingLabel,
  enterLabel,
  reloadLabel = 'Reload MAHARIF Studio',
}: WelcomeBootStageProps) {
  const isReloadMode = hasLoadError;
  const isComplete = !isReloadMode && (phase === 'awaiting-click' || phase === 'exiting');
  const isInteractive = isReloadMode || phase === 'awaiting-click';
  const isExiting = !isReloadMode && phase === 'exiting';
  const clipRect = computeRtlWordmarkRevealClip(isComplete || isReloadMode ? 1 : strokeProgress);
  const useCustomSvgSlot =
    motionMode === 'custom-svg' && Boolean(customMotionAssetUrl) && !isReloadMode;

  const logoContent = (
    <>
      {useCustomSvgSlot ? (
        <img
          src={customMotionAssetUrl}
          alt=""
          aria-hidden="true"
          className="w-[260px] sm:w-[324px] h-auto select-none pointer-events-none"
        />
      ) : (
        <svg
          viewBox="0 0 420 176"
          aria-hidden="true"
          focusable="false"
          className={`w-[260px] sm:w-[324px] h-auto overflow-visible transition-all duration-500 ${
            isReloadMode && !reducedMotion ? 'animate-pulse' : ''
          }`}
          style={
            isReloadMode
              ? {
                  filter:
                    'drop-shadow(0 0 12px rgba(251, 146, 60, 0.7)) drop-shadow(0 0 28px rgba(249, 115, 22, 0.42))',
                }
              : undefined
          }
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
            <g
              transform="translate(45.1 7.25) scale(0.415)"
              fill="white"
              filter="url(#maharif-boot-outline-filter)"
            >
              {MAHARIF_LOGO_BODY_PATHS.map((d, index) => (
                <path key={index} d={d} />
              ))}
              <rect
                x={MAHARIF_LOGO_NUQTA_RECT.x}
                y={MAHARIF_LOGO_NUQTA_RECT.y}
                width={MAHARIF_LOGO_NUQTA_RECT.width}
                height={MAHARIF_LOGO_NUQTA_RECT.height}
                transform={MAHARIF_LOGO_NUQTA_RECT.transform}
              />
            </g>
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
            <g transform="translate(45.1 7.25) scale(0.415)" fill="white">
              {MAHARIF_LOGO_BODY_PATHS.map((d, index) => (
                <path key={index} d={d} />
              ))}
              <rect
                x={MAHARIF_LOGO_NUQTA_RECT.x}
                y={MAHARIF_LOGO_NUQTA_RECT.y}
                width={MAHARIF_LOGO_NUQTA_RECT.width}
                height={MAHARIF_LOGO_NUQTA_RECT.height}
                transform={MAHARIF_LOGO_NUQTA_RECT.transform}
              />
            </g>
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

          <linearGradient
            id="maharif-boot-reload-orange"
            x1="0%"
            y1="0%"
            x2="100%"
            y2="100%"
          >
            <stop offset="0%" stopColor="#FED7AA" stopOpacity="0.98" />
            <stop offset="50%" stopColor="#FB923C" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#EA580C" stopOpacity="0.95" />
          </linearGradient>
        </defs>

        {/* Stage 01: Subtle blueprint guide contour + RTL progressive glowing stroke */}
        {!isComplete && !isReloadMode && (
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

        {/* Orange visual reload state: full luminous amber-orange wordmark & contour */}
        {isReloadMode && (
          <g data-testid="welcome-boot-orange-reload-wordmark">
            <g mask="url(#maharif-boot-fill-mask)" opacity="0.22">
              <rect width="420" height="176" fill="#F97316" />
            </g>
            <g mask="url(#maharif-boot-outline-mask)">
              <rect width="420" height="176" fill="url(#maharif-boot-reload-orange)" />
            </g>
          </g>
        )}

        {/* Stage 02: Crisp solid white calligraphic wordmark + signature lime nuqta */}
        <g
          data-testid="welcome-boot-filled-wordmark"
          data-filled={isComplete ? 'true' : 'false'}
          className={`welcome-boot-fill-layer ${
            isComplete ? 'welcome-boot-fill-visible' : 'welcome-boot-fill-hidden'
          }`}
        >
          <g transform="translate(45.1 7.25) scale(0.415)">
            <g fill="white">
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
          </g>
        </g>
        </svg>
      )}

      <div
        dir="ltr"
        data-testid="welcome-boot-version"
        className={`mt-1 inline-flex items-baseline gap-2.5 text-[13px] font-mono font-semibold tracking-[0.34em] uppercase transition-colors duration-300 ${
          isReloadMode
            ? 'text-orange-400'
            : isComplete
              ? 'text-white'
              : 'text-accent-soft'
        }`}
      >
        <span>{APP_RELEASE_INFO.brandEn}</span>
        <span
          className={`tracking-[0.16em] normal-case ${
            isReloadMode ? 'text-orange-300/90' : 'text-ink-secondary/85'
          }`}
        >
          {APP_RELEASE_INFO.releaseTag}
        </span>
      </div>

      {/* Minimalist 1px-stroke cue icon (pointer on ready, orange reload arc on recovery) */}
      <div
        aria-hidden="true"
        data-testid={isReloadMode ? 'welcome-boot-reload-icon' : 'welcome-boot-enter-icon'}
        className={`mt-5 h-7 flex items-center justify-center transition-all duration-500 ${
          isReloadMode
            ? 'opacity-95 translate-y-0 text-orange-400 group-hover/boot:text-orange-300'
            : isInteractive
              ? 'opacity-80 group-hover/boot:opacity-100 translate-y-0 text-accent-soft group-hover/boot:text-white'
              : 'opacity-0 translate-y-1.5 text-ink-tertiary'
        }`}
      >
        {isReloadMode ? (
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="transition-transform duration-300 group-hover/boot:-rotate-90"
          >
            <path d="M21 12a9 9 0 1 1-2.64-6.36" />
            <polyline points="21 3 21 9 15 9" />
          </svg>
        ) : (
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
        )}
      </div>
    </>
  );

  return (
    <div
      data-testid="welcome-boot-stage"
      data-boot-phase={isReloadMode ? 'reload-required' : phase}
      data-boot-motion-mode={motionMode}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      role={isInteractive ? undefined : 'status'}
      aria-live={isInteractive ? undefined : 'polite'}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center px-6 select-none ${
        isInteractive ? 'pointer-events-auto' : 'pointer-events-none'
      } ${isExiting ? 'welcome-boot-stage-exit' : 'welcome-boot-stage-enter'}`}
    >
      {isReloadMode ? (
        <button
          type="button"
          onClick={onReload}
          data-testid="welcome-boot-reload-btn"
          aria-label={reloadLabel}
          title={reloadLabel}
          className="group/boot flex flex-col items-center bg-transparent border-0 p-4 cursor-pointer transition-transform duration-300 hover:scale-[1.03] active:scale-[0.98] focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-orange-400"
        >
          {logoContent}
        </button>
      ) : isInteractive ? (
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
