import { getActiveUiLocale } from '../i18n/uiLocale';

export interface StudioToast {
  id: string;
  tone: 'neutral' | 'success' | 'warning' | 'error';
  message: string;
}

export const trStore = (en: string, ar: string): string =>
  getActiveUiLocale() === 'ar' ? ar : en;
