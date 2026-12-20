import { Component, Fragment, type ErrorInfo, type ReactNode } from 'react';
import { ArrowCounterClockwise, Folders, Warning } from '@phosphor-icons/react';
import { SESSION_STORAGE_KEY } from '../domain/projectSession';
import { readStoredUiLocale } from '../i18n/uiLocale';
import { isDynamicImportFetchError } from '../services/lazyWithRetry';

export const CRASH_LOOP_WINDOW_MS = 8_000;
export const CRASH_LOOP_THRESHOLD = 2;

export interface ErrorBoundaryRecoveryPlan {
  nextCrashCount: number;
  isCrashLoop: boolean;
}

export function computeErrorBoundaryRecoveryPlan(
  consecutiveCrashCount: number,
  msSinceLastCrash: number | null,
  windowMs = CRASH_LOOP_WINDOW_MS,
): ErrorBoundaryRecoveryPlan {
  const withinWindow =
    msSinceLastCrash !== null && msSinceLastCrash >= 0 && msSinceLastCrash <= windowMs;
  const nextCrashCount = withinWindow ? consecutiveCrashCount + 1 : 1;
  return {
    nextCrashCount,
    isCrashLoop: nextCrashCount >= CRASH_LOOP_THRESHOLD,
  };
}

/**
 * Clears transient UI session pointers (open tabs / last-opened metadata) while keeping
 * all saved projects in IndexedDB and localStorage fallback completely intact.
 */
export function clearTransientStudioSessionStorage(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    window.localStorage.removeItem('afstudio:openTabsByProject:v1');
    window.localStorage.removeItem('arabic_font_studio_meta_v1');
  } catch {
    // Non-blocking storage cleanup
  }
}

interface Props {
  children: ReactNode;
  onSafeReset?: () => void;
}

interface State {
  hasError: boolean;
  errorMessage: string;
  isChunkError: boolean;
  recoveryGeneration: number;
  consecutiveCrashCount: number;
  lastCrashAt: number | null;
  isCrashLoop: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    errorMessage: '',
    isChunkError: false,
    recoveryGeneration: 0,
    consecutiveCrashCount: 0,
    lastCrashAt: null,
    isCrashLoop: false,
  };

  static getDerivedStateFromError(
    error: Error,
  ): Pick<State, 'hasError' | 'errorMessage' | 'isChunkError'> {
    return {
      hasError: true,
      errorMessage: error.message || '',
      isChunkError: isDynamicImportFetchError(error),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('MAHARIF ErrorBoundary caught an error:', error, info);
    const now = Date.now();
    this.setState((prev) => {
      const msSinceLast = prev.lastCrashAt !== null ? now - prev.lastCrashAt : null;
      const plan = computeErrorBoundaryRecoveryPlan(prev.consecutiveCrashCount, msSinceLast);
      return {
        consecutiveCrashCount: plan.nextCrashCount,
        lastCrashAt: now,
        isCrashLoop: plan.isCrashLoop,
      };
    });
  }

  handleRecover = () => {
    if (this.state.isChunkError && typeof window !== 'undefined') {
      window.location.reload();
      return;
    }
    this.setState((prev) => ({
      hasError: false,
      errorMessage: '',
      isChunkError: false,
      recoveryGeneration: prev.recoveryGeneration + 1,
    }));
  };

  handleSafeReset = () => {
    clearTransientStudioSessionStorage();
    this.props.onSafeReset?.();
    this.setState((prev) => ({
      hasError: false,
      errorMessage: '',
      isChunkError: false,
      recoveryGeneration: prev.recoveryGeneration + 1,
      consecutiveCrashCount: 0,
      lastCrashAt: null,
      isCrashLoop: false,
    }));
  };

  render() {
    if (this.state.hasError) {
      const locale = readStoredUiLocale();
      const tr = (en: string, ar: string) => (locale === 'ar' ? ar : en);
      const displayError =
        this.state.errorMessage ||
        tr('An unexpected interface error occurred.', 'حدث خطأ غير متوقع في الواجهة.');

      return (
        <div
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          className="min-h-screen bg-[#22252A] text-ink-primary flex items-center justify-center p-6"
        >
          <div className="max-w-lg w-full bg-surface-raised border border-line-strong rounded-none p-6 space-y-4">
            <div className="flex items-center gap-3">
              <Warning weight="fill" className="w-5 h-5 text-status-warn shrink-0" />
              <h1 className="text-base font-bold text-ink-primary">
                {tr('Workspace Recovery Required', 'مطلوب استعادة مساحة العمل')}
              </h1>
            </div>
            <p className="text-sm text-ink-secondary leading-relaxed">
              {this.state.isChunkError
                ? tr(
                    'A studio view module could not be fetched — usually after a fresh update or a brief network interruption. Reloading restores the latest module cleanly while keeping all local projects intact.',
                    'تعذر جلب وحدة هذه الواجهة — يحدث ذلك عادةً بعد تحديث فوري أو انقطاع لحظي في الاتصال. إعادة التحميل تستعيد أحدث وحدة بأمان مع بقاء جميع مشاريعك المحلية محفوظة.',
                  )
                : tr(
                    'MAHARIF (محارف) encountered a runtime error while rendering this view. Your saved projects remain stored locally in your browser database.',
                    'واجه محارف خطأً أثناء عرض هذه الواجهة. مشاريعك المحفوظة لا تزال مخزنة بأمان في قاعدة بيانات المتصفح المحلية.',
                  )}
            </p>
            {this.state.isCrashLoop && (
              <div className="bg-[#2F2418] border border-status-warn/50 rounded-none p-3 text-xs text-[#F2D399] leading-relaxed">
                {tr(
                  'Repeated crash detected in the active workspace session. Use Safe Reset to return to the Projects Hub without deleting any saved projects.',
                  'تم رصد تكرار الخطأ في الجلسة الحالية. استخدم الإعادة الآمنة للعودة إلى مكتبة المشاريع دون حذف أي مشروع محفوظ.',
                )}
              </div>
            )}
            <div
              dir="ltr"
              className="bg-surface-well border border-line-default rounded-none p-3 text-xs font-mono text-ink-primary break-words text-left"
            >
              {displayError}
            </div>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {this.state.isCrashLoop ? (
                <button
                  type="button"
                  onClick={this.handleSafeReset}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs studio-btn-primary cursor-pointer"
                >
                  <Folders weight="bold" className="w-3.5 h-3.5" />
                  {tr('Safe Reset to Projects Hub', 'إعادة آمنة إلى مكتبة المشاريع')}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={this.handleRecover}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs studio-btn-primary cursor-pointer"
                  >
                    <ArrowCounterClockwise weight="bold" className="w-3.5 h-3.5" />
                    {tr('Recover Workspace', 'استعادة مساحة العمل')}
                  </button>
                  <button
                    type="button"
                    onClick={this.handleSafeReset}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold studio-btn cursor-pointer"
                  >
                    <Folders weight="bold" className="w-3.5 h-3.5" />
                    {tr('Safe Reset to Projects Hub', 'إعادة آمنة إلى مكتبة المشاريع')}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 text-xs font-semibold studio-btn cursor-pointer"
              >
                {tr('Reload Page', 'إعادة تحميل الصفحة')}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return <Fragment key={this.state.recoveryGeneration}>{this.props.children}</Fragment>;
  }
}
