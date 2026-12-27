import { useState } from 'react';
import {
  ArrowClockwise,
  Check,
  Copy,
  DownloadSimple,
  GithubLogo,
  Hammer,
  HardDrive,
  Info,
  Keyboard,
  PenNib,
  Sparkle,
  Translate,
  X,
} from '@phosphor-icons/react';
import { APP_RELEASE_INFO, APP_RELEASE_NOTES } from '../../domain/welcomeScreenModel';
import { useUiLocale } from '../../i18n/uiLocale';
import type { DesktopUpdateState } from '../../services/desktopUpdaterService';
import { MaharifWordmark } from '../MaharifWordmark';
import { StudioModal } from '../ui/StudioModal';

interface AboutReleaseModalProps {
  open: boolean;
  onClose: () => void;
  onOpenShortcuts?: () => void;
  desktopUpdateState?: DesktopUpdateState;
  onCheckForUpdates?: () => void;
  onOpenDesktopUpdateModal?: () => void;
}

const CAPABILITY_ITEMS = [
  {
    id: 'vector',
    Icon: PenNib,
    titleEn: 'Live Spine, Qalam & Illustrator Bridge',
    titleAr: 'السبلاين الحي، القلم، وجسر Illustrator',
    summaryEn:
      'Calligraphic spines, Qalam brush, Bezier precision on a 1u grid, and 1:1 Illustrator artboard sync.',
    summaryAr:
      'مسارات حيّة وفرشاة قلم وبيزييه على شبكة 1u مع جسر مزامنة 1:1 لـ Adobe Illustrator.',
  },
  {
    id: 'shaping',
    Icon: Translate,
    titleEn: 'Arabic Shaping, Anchors & HarfBuzz',
    titleAr: 'الربط العربي، المرتكزات ومعاينة HarfBuzz',
    summaryEn:
      'Automatic positional joining, Lam-Alef MarkToLigature anchors, class kerning, and live HarfBuzz proofing.',
    summaryAr:
      'أشكال موضعية تلقائية، تراكيب لام ألف، مرتكزات للتشكيل والربط، وتقارب فئوي مباشر.',
  },
  {
    id: 'export',
    Icon: Hammer,
    titleEn: '4-Axis Variable & Foundry-Stamped Export',
    titleAr: 'تصدير محلي متكامل وبروفايلات المسبك',
    summaryEn:
      'Compile OTF, TTF, WOFF2, 4-axis Variable Fonts (wght/CNTR/wdth/KASH), UFO v3, and .mft archives with saved Foundry Profiles.',
    summaryAr:
      'بناء OTF وTTF وWOFF2 وخطوط متغيرة بـ 4 محاور وحزم UFO v3 و.mft مع ختم بروفايلات المسبك.',
  },
  {
    id: 'local',
    Icon: HardDrive,
    titleEn: 'Local-First Offline Studio',
    titleAr: 'خصوصية وعمل محلي كامل دون إنترنت',
    summaryEn:
      'Projects, snapshots, Studio Preferences, and the interactive Workflow Guide run locally on your desktop.',
    summaryAr:
      'تُحفظ خطوطك ولقطاتك وتفضيلات التطبيق ودليل مسار التصميم على جهازك مباشرة دون اتصال.',
  },
] as const;

export function AboutReleaseModal({
  open,
  onClose,
  onOpenShortcuts,
  desktopUpdateState,
  onCheckForUpdates,
  onOpenDesktopUpdateModal,
}: AboutReleaseModalProps) {
  const { locale, tr } = useUiLocale();
  const isRtl = locale === 'ar';
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<'changelog' | 'about'>('changelog');

  const isCheckingUpdates = desktopUpdateState?.phase === 'checking';
  const hasDesktopUpdate =
    desktopUpdateState?.phase === 'available' && Boolean(desktopUpdateState.update);

  const handleCopyVersionInfo = async () => {
    const infoLine = `${APP_RELEASE_INFO.brandEn} ${APP_RELEASE_INFO.releaseTag} (${APP_RELEASE_INFO.releaseDate}) · ${APP_RELEASE_INFO.license} · ${APP_RELEASE_INFO.githubUrl}`;
    try {
      await navigator.clipboard.writeText(infoLine);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  return (
    <StudioModal
      open={open}
      onClose={onClose}
      dir={isRtl ? 'rtl' : 'ltr'}
      ariaLabelledBy="about-maharif-title"
      testId="about-release-modal"
      overlayClassName="!bg-black/48 !backdrop-blur-md"
      panelClassName="!max-w-[560px] max-h-[86vh] !bg-transparent !border-0 !shadow-none welcome-liquid-glass-modal rounded-none text-ink-primary"
      header={
        <div className="px-6 pt-5 pb-4 border-b border-white/[0.08] flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src="/icon.svg"
              alt=""
              aria-hidden="true"
              width={42}
              height={42}
              className="w-[42px] h-[42px] shrink-0 select-none"
            />
            <div className="min-w-0">
              <h2 id="about-maharif-title" className="sr-only">
                {tr(`${APP_RELEASE_INFO.brandEn} ${APP_RELEASE_INFO.releaseTag}`, `${APP_RELEASE_INFO.brandAr} ${APP_RELEASE_INFO.releaseTag}`)}
              </h2>
              <MaharifWordmark className="text-[32px] leading-[1.08]" />
              <div
                dir="ltr"
                data-testid="about-version-tag"
                className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-ink-muted tabular-nums"
              >
                <span className="text-accent-soft font-semibold tracking-[0.22em]">
                  {APP_RELEASE_INFO.brandEn}
                </span>
                <span aria-hidden="true" className="text-white/20">·</span>
                <span className="text-ink-bright font-semibold">{APP_RELEASE_INFO.releaseTag}</span>
                <span aria-hidden="true" className="text-white/20">·</span>
                <span>{APP_RELEASE_INFO.releaseDate}</span>
                <span aria-hidden="true" className="text-white/20">·</span>
                <span>{APP_RELEASE_INFO.license}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            data-testid="about-modal-close-btn"
            onClick={onClose}
            aria-label={tr('Close', 'إغلاق')}
            className="w-7 h-7 inline-flex items-center justify-center rounded-none text-ink-muted hover:text-ink-bright hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
          >
            <X weight="bold" className="w-3.5 h-3.5" />
          </button>
        </div>
      }
    >
      {/* Clean 2-tab bar: What's New & Updates vs About Studio */}
      <div
        role="tablist"
        aria-label={tr('Release information sections', 'أقسام معلومات الإصدار')}
        className="px-6 border-b border-white/[0.08] bg-white/[0.015] flex items-center gap-1 shrink-0"
      >
        <button
          type="button"
          role="tab"
          data-testid="about-tab-changelog"
          aria-selected={activeTab === 'changelog'}
          onClick={() => setActiveTab('changelog')}
          className={`h-9 px-3 inline-flex items-center gap-1.5 text-[12px] font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === 'changelog'
              ? 'border-accent-primary text-ink-bright'
              : 'border-transparent text-ink-muted hover:text-ink-primary'
          }`}
        >
          <Sparkle weight={activeTab === 'changelog' ? 'duotone' : 'regular'} className="w-3.5 h-3.5 text-accent-primary" />
          <span>{tr("What's New & Updates", 'ما الجديد والتحديثات')}</span>
        </button>

        <button
          type="button"
          role="tab"
          data-testid="about-tab-about"
          aria-selected={activeTab === 'about'}
          onClick={() => setActiveTab('about')}
          className={`h-9 px-3 inline-flex items-center gap-1.5 text-[12px] font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === 'about'
              ? 'border-accent-primary text-ink-bright'
              : 'border-transparent text-ink-muted hover:text-ink-primary'
          }`}
        >
          <Info weight={activeTab === 'about' ? 'duotone' : 'regular'} className="w-3.5 h-3.5 text-accent-soft" />
          <span>{tr('About MAHARIF', 'عن محارف')}</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
        {activeTab === 'changelog' ? (
          <ul data-testid="about-release-notes-list" className="divide-y divide-white/[0.07]">
            {APP_RELEASE_NOTES.map((item, idx) => (
              <li key={item.id} className="py-3 first:pt-0 last:pb-0 flex items-start gap-3">
                <span
                  dir="ltr"
                  className={`mt-0.5 px-1.5 py-0.5 text-[10px] font-mono font-semibold tabular-nums shrink-0 border ${
                    idx === 0
                      ? 'bg-accent-surface border-accent-border text-accent-soft'
                      : 'bg-white/[0.03] border-white/[0.1] text-ink-muted'
                  }`}
                >
                  {item.tag}
                </span>
                <div className="min-w-0 space-y-0.5">
                  <div className="text-[13px] font-semibold text-ink-bright leading-snug">
                    {tr(item.titleEn, item.titleAr)}
                  </div>
                  <p className="text-[12px] text-ink-secondary/85 leading-relaxed">
                    {tr(item.summaryEn, item.summaryAr)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <>
            <ul className="divide-y divide-white/[0.07]">
              {CAPABILITY_ITEMS.map(({ id, Icon, titleEn, titleAr, summaryEn, summaryAr }) => (
                <li key={id} className="py-3 first:pt-0 last:pb-0 flex items-start gap-3">
                  <Icon
                    weight="regular"
                    className="w-4 h-4 text-accent-soft shrink-0 mt-0.5"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-[13px] font-semibold text-ink-bright leading-snug">
                      {tr(titleEn, titleAr)}
                    </div>
                    <p className="text-[12px] text-ink-secondary/80 leading-relaxed">
                      {tr(summaryEn, summaryAr)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>

            <div className="pt-4 border-t border-white/[0.08] grid grid-cols-3 gap-4">
              <div className="text-start">
                <div className="text-[10.5px] text-ink-muted">
                  {tr('Formats', 'الصيغ')}
                </div>
                <div className="mt-1 text-[11px] font-mono text-ink-primary">
                  <span dir="ltr" className="inline-block">OTF · TTF · WOFF2</span>
                </div>
              </div>

              <div className="text-start">
                <div className="text-[10.5px] text-ink-muted">
                  {tr('OpenType', 'معايير OpenType')}
                </div>
                <div className="mt-1 text-[11px] font-mono text-ink-primary">
                  <span dir="ltr" className="inline-block">GSUB · GPOS · GDEF</span>
                </div>
              </div>

              <div className="text-start">
                <div className="text-[10.5px] text-ink-muted">
                  {tr('Workspace', 'التخزين')}
                </div>
                <div className="mt-1 text-[11px] font-medium text-ink-primary">
                  {desktopUpdateState?.runtime.runtime === 'tauri-windows'
                    ? tr('Windows Desktop · .mft', 'سطح المكتب ويندوز · .mft')
                    : tr('Offline .mft', 'محلي بصيغة .mft')}
                </div>
              </div>
            </div>
          </>
        )}

        {desktopUpdateState &&
          desktopUpdateState.phase !== 'idle' &&
          desktopUpdateState.phase !== 'checking' && (
            <div
              data-testid="about-update-status"
              className={`px-3 py-2 border text-[11.5px] flex items-center justify-between gap-2 ${
                desktopUpdateState.phase === 'available'
                  ? 'bg-accent-surface border-accent-border text-accent-soft'
                  : desktopUpdateState.phase === 'error'
                    ? 'bg-status-danger-surface border-status-danger-border text-status-danger-soft'
                    : 'bg-white/[0.03] border-white/[0.08] text-ink-secondary'
              }`}
            >
              <span className="min-w-0 truncate">
                {desktopUpdateState.phase === 'available' && desktopUpdateState.update
                  ? tr(
                      `Version v${desktopUpdateState.update.version} is ready to install.`,
                      `الإصدار الجديد v${desktopUpdateState.update.version} جاهز للتثبيت.`,
                    )
                  : desktopUpdateState.phase === 'upToDate'
                    ? tr('MAHARIF is up to date.', 'تستخدم أحدث إصدار من محارف.')
                    : desktopUpdateState.phase === 'webRuntime'
                      ? tr(
                          'Auto-updates are delivered automatically inside the Windows Desktop app (Tauri).',
                          'التحديثات التلقائية تعمل مباشرة داخل نسخة سطح المكتب لويندوز (Tauri).',
                        )
                      : desktopUpdateState.errorMessage ||
                        tr('Could not reach update server.', 'تعذر الوصول إلى خادم التحديثات.')}
              </span>
              {hasDesktopUpdate && onOpenDesktopUpdateModal && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDesktopUpdateModal();
                  }}
                  className="h-6 px-2.5 text-[11px] studio-btn-primary rounded-none shrink-0 cursor-pointer"
                >
                  {tr('Update', 'تحديث')}
                </button>
              )}
            </div>
          )}
      </div>

      {/* Minimal, genuinely useful Footer */}
      <div className="px-6 py-3 border-t border-white/[0.08] bg-white/[0.02] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1">
          {onOpenShortcuts && (
            <button
              type="button"
              data-testid="about-open-shortcuts-btn"
              onClick={() => {
                onClose();
                onOpenShortcuts();
              }}
              className="h-7 px-2.5 inline-flex items-center gap-1.5 text-[11.5px] text-ink-secondary hover:text-ink-bright hover:bg-white/[0.07] rounded-none transition-colors cursor-pointer"
            >
              <Keyboard weight="regular" className="w-3.5 h-3.5" />
              <span>{tr('Shortcuts', 'الاختصارات')}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="about-copy-version-btn"
            onClick={() => {
              void handleCopyVersionInfo();
            }}
            className="h-7 px-2.5 inline-flex items-center gap-1.5 text-[11.5px] text-ink-secondary hover:text-ink-bright hover:bg-white/[0.07] rounded-none transition-colors cursor-pointer"
          >
            {copied ? (
              <Check weight="bold" className="w-3.5 h-3.5 text-accent-soft" />
            ) : (
              <Copy weight="regular" className="w-3.5 h-3.5" />
            )}
            <span>
              {copied
                ? tr('Copied', 'تم النسخ')
                : tr('Copy Info', 'نسخ الإصدار')}
            </span>
          </button>

          {onCheckForUpdates && (
            <button
              type="button"
              data-testid="about-check-updates-btn"
              disabled={isCheckingUpdates}
              onClick={onCheckForUpdates}
              className="h-7 px-2.5 inline-flex items-center gap-1.5 text-[11.5px] text-ink-secondary hover:text-ink-bright hover:bg-white/[0.07] disabled:opacity-50 rounded-none transition-colors cursor-pointer"
            >
              {isCheckingUpdates ? (
                <ArrowClockwise weight="bold" className="w-3.5 h-3.5 animate-spin text-accent-soft" />
              ) : (
                <DownloadSimple weight="regular" className="w-3.5 h-3.5" />
              )}
              <span>
                {isCheckingUpdates
                  ? tr('Checking…', 'جارٍ الفحص…')
                  : tr('Check Updates', 'التحقق من التحديثات')}
              </span>
            </button>
          )}

          <a
            href={APP_RELEASE_INFO.githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-7 px-2.5 inline-flex items-center gap-1.5 text-[11.5px] text-ink-secondary hover:text-ink-bright hover:bg-white/[0.07] rounded-none transition-colors cursor-pointer"
          >
            <GithubLogo weight="fill" className="w-3.5 h-3.5" />
            <span dir="ltr">GitHub</span>
          </a>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="h-7 px-3.5 text-[11.5px] studio-btn-primary rounded-none cursor-pointer"
        >
          {tr('Done', 'تم')}
        </button>
      </div>
    </StudioModal>
  );
}
