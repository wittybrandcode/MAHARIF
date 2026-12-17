import { getActiveUiLocale } from '../i18n/uiLocale';

export interface StudioToastAction {
  label: string;
  onClick: () => void;
}

export interface StudioToast {
  id: string;
  tone: 'neutral' | 'success' | 'warning' | 'error';
  message: string;
  action?: StudioToastAction;
}

export const trStore = (en: string, ar: string): string =>
  getActiveUiLocale() === 'ar' ? ar : en;
