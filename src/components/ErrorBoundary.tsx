import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ArrowCounterClockwise, Warning } from '@phosphor-icons/react';
import { readStoredUiLocale } from '../i18n/uiLocale';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || '',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('MAHARIF ErrorBoundary caught an error:', error, info);
  }

  handleRecover = () => {
    this.setState({ hasError: false, errorMessage: '' });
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
          className="min-h-screen bg-[#22252A] text-[#DCE0E8] flex items-center justify-center p-6"
        >
          <div className="max-w-lg w-full bg-[#242830] border border-[#494F5C] rounded-none p-6 space-y-4">
            <div className="flex items-center gap-3">
              <Warning weight="fill" className="w-5 h-5 text-[#D9A74A] shrink-0" />
              <h1 className="text-base font-bold text-[#DCE0E8]">
                {tr('Workspace Recovery Required', 'مطلوب استعادة مساحة العمل')}
              </h1>
            </div>
            <p className="text-sm text-[#B8BEC9] leading-relaxed">
              {tr(
                'MAHARIF (محارف) encountered a runtime error while rendering this view. Your saved projects remain stored locally in your browser database.',
                'واجه محارف خطأً أثناء عرض هذه الواجهة. مشاريعك المحفوظة لا تزال مخزنة بأمان في قاعدة بيانات المتصفح المحلية.',
              )}
            </p>
            <div
              dir="ltr"
              className="bg-[#16181D] border border-[#3A3E47] rounded-none p-3 text-xs font-mono text-[#DCE0E8] break-words text-left"
            >
              {displayError}
            </div>
            <div className="flex items-center gap-3 pt-1">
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

    return this.props.children;
  }
}
