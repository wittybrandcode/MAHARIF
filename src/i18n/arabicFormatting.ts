import type { UiLocale } from './uiLocale';

export interface ArabicPluralForms {
  zero?: string;
  one: string;
  two: string;
  few: string;
  many: string;
}

/**
 * Standard Arabic grammatical pluralization helper covering:
 * 0 (zero), 1 (singular), 2 (dual), 3–10 / *03–*10 (few), 11+ (many).
 */
export function formatArabicPlural(count: number, forms: ArabicPluralForms): string {
  const n = Math.max(0, Math.trunc(Math.abs(count)));
  if (n === 0) {
    return forms.zero ?? `0 ${forms.many}`;
  }
  if (n === 1) {
    return forms.one;
  }
  if (n === 2) {
    return forms.two;
  }
  const mod100 = n % 100;
  if (mod100 >= 3 && mod100 <= 10) {
    return `${n} ${forms.few}`;
  }
  return `${n} ${forms.many}`;
}

export function formatErrorCount(
  count: number,
  locale: UiLocale,
  variant: 'blocking' | 'validation' | 'plain' = 'plain',
): string {
  const n = Math.max(0, Math.trunc(count));
  if (locale === 'en') {
    if (variant === 'blocking') {
      return n === 0
        ? 'No blocking errors'
        : n === 1
          ? '1 blocking error'
          : `${n} blocking errors`;
    }
    if (variant === 'validation') {
      return n === 0
        ? 'No validation errors'
        : n === 1
          ? '1 validation error'
          : `${n} validation errors`;
    }
    return n === 1 ? '1 error' : `${n} errors`;
  }

  if (variant === 'blocking') {
    return formatArabicPlural(n, {
      zero: 'لا توجد أخطاء مانعة',
      one: 'خطأ مانع واحد',
      two: 'خطآن مانعان',
      few: 'أخطاء مانعة',
      many: 'خطأً مانعاً',
    });
  }
  if (variant === 'validation') {
    return formatArabicPlural(n, {
      zero: 'لا توجد ملاحظات فحص',
      one: 'ملاحظة فحص واحدة',
      two: 'ملاحظتا فحص',
      few: 'ملاحظات فحص',
      many: 'ملاحظة فحص',
    });
  }
  return formatArabicPlural(n, {
    zero: '0 أخطاء',
    one: 'خطأ واحد',
    two: 'خطآن',
    few: 'أخطاء',
    many: 'خطأً',
  });
}

export function formatWarningCount(count: number, locale: UiLocale): string {
  const n = Math.max(0, Math.trunc(count));
  if (locale === 'en') {
    return n === 0 ? '0 warnings' : n === 1 ? '1 warning' : `${n} warnings`;
  }
  return formatArabicPlural(n, {
    zero: 'دون تحذيرات',
    one: 'تحذير واحد',
    two: 'تحذيران',
    few: 'تحذيرات',
    many: 'تحذيراً',
  });
}

export function formatGlyphCount(count: number, locale: UiLocale): string {
  const n = Math.max(0, Math.trunc(count));
  if (locale === 'en') {
    return n === 1 ? '1 glyph' : `${n} glyphs`;
  }
  return formatArabicPlural(n, {
    zero: '0 محارف',
    one: 'محرف واحد',
    two: 'محرفان',
    few: 'محارف',
    many: 'محرفاً',
  });
}

/**
 * Formats an ISO timestamp as an unambiguous 24-hour HH:mm string
 * safe for LTR isolation inside Arabic RTL UI without AM/PM BiDi inversion.
 */
export function formatStatusSaveTime(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}
