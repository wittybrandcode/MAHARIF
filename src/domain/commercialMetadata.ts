import type { FontEmbeddingPermission, FontWidthClass } from './types';

export const DEFAULT_VENDOR_ID = 'MHRF';

export interface LicensePreset {
  id: 'ofl' | 'commercial' | 'apache';
  labelEn: string;
  labelAr: string;
  licenseText: string;
  licenseUrl: string;
  recommendedEmbedding: FontEmbeddingPermission;
}

export const LICENSE_PRESETS: readonly LicensePreset[] = [
  {
    id: 'ofl',
    labelEn: 'SIL OFL 1.1',
    labelAr: 'رخصة SIL OFL 1.1',
    licenseText: 'SIL Open Font License, Version 1.1',
    licenseUrl: 'https://openfontlicense.org',
    recommendedEmbedding: 'installable',
  },
  {
    id: 'commercial',
    labelEn: 'Commercial EULA',
    labelAr: 'ترخيص تجاري EULA',
    licenseText: 'Commercial Foundry End User License Agreement. All rights reserved.',
    licenseUrl: '',
    recommendedEmbedding: 'preview_print',
  },
  {
    id: 'apache',
    labelEn: 'Apache 2.0',
    labelAr: 'رخصة Apache 2.0',
    licenseText: 'Apache License, Version 2.0',
    licenseUrl: 'https://www.apache.org/licenses/LICENSE-2.0',
    recommendedEmbedding: 'installable',
  },
] as const;

export interface EmbeddingPermissionOption {
  value: FontEmbeddingPermission;
  fsType: number;
  hex: string;
  labelEn: string;
  labelAr: string;
  descEn: string;
  descAr: string;
}

export const EMBEDDING_PERMISSION_OPTIONS: readonly EmbeddingPermissionOption[] = [
  {
    value: 'installable',
    fsType: 0x0000,
    hex: '0x0000',
    labelEn: 'Installable',
    labelAr: 'تضمين وتثبيت حر',
    descEn: 'No embedding restrictions (recommended for open-source & Google Fonts).',
    descAr: 'بدون قيود تضمين (موصى به للخطوط المفتوحة و \u2066Google Fonts\u2069).',
  },
  {
    value: 'editable',
    fsType: 0x0008,
    hex: '0x0008',
    labelEn: 'Editable',
    labelAr: 'تضمين قابل للتعديل',
    descEn: 'Allows embedding and editing documents on remote systems.',
    descAr: 'يسمح بتضمين الخط وتعديل المستندات على الأجهزة الأخرى.',
  },
  {
    value: 'preview_print',
    fsType: 0x0004,
    hex: '0x0004',
    labelEn: 'Preview & Print',
    labelAr: 'معاينة وطباعة فقط',
    descEn: 'Read-only embedding for PDF viewing and printing (common for retail EULAs).',
    descAr: 'تضمين للقراءة والطباعة فقط (شائع في التراخيص التجارية).',
  },
  {
    value: 'restricted',
    fsType: 0x0002,
    hex: '0x0002',
    labelEn: 'Restricted',
    labelAr: 'مقيّد التضمين',
    descEn: 'Forbids embedding in PDFs or documents without explicit permission.',
    descAr: 'يمنع تضمين الخط داخل المستندات إلا بتصريح صريح.',
  },
] as const;

export const WIDTH_CLASS_OPTIONS: ReadonlyArray<{
  value: FontWidthClass;
  labelEn: string;
  labelAr: string;
}> = [
  { value: 1, labelEn: '1 — Ultra-condensed', labelAr: '1 — مضغوط للغاية' },
  { value: 2, labelEn: '2 — Extra-condensed', labelAr: '2 — مضغوط جداً' },
  { value: 3, labelEn: '3 — Condensed', labelAr: '3 — مضغوط' },
  { value: 4, labelEn: '4 — Semi-condensed', labelAr: '4 — شبه مضغوط' },
  { value: 5, labelEn: '5 — Medium (Normal)', labelAr: '5 — قياسي (عادي)' },
  { value: 6, labelEn: '6 — Semi-expanded', labelAr: '6 — شبه ممتد' },
  { value: 7, labelEn: '7 — Expanded', labelAr: '7 — ممتد' },
  { value: 8, labelEn: '8 — Extra-expanded', labelAr: '8 — ممتد جداً' },
  { value: 9, labelEn: '9 — Ultra-expanded', labelAr: '9 — ممتد للغاية' },
] as const;

export const WEIGHT_CLASS_OPTIONS: ReadonlyArray<{
  value: number;
  labelEn: string;
  labelAr: string;
}> = [
  { value: 100, labelEn: '100 — Thin', labelAr: '100 — رفيع' },
  { value: 200, labelEn: '200 — ExtraLight', labelAr: '200 — خفيف جداً' },
  { value: 300, labelEn: '300 — Light', labelAr: '300 — خفيف' },
  { value: 400, labelEn: '400 — Regular', labelAr: '400 — عادي' },
  { value: 500, labelEn: '500 — Medium', labelAr: '500 — متوسط' },
  { value: 600, labelEn: '600 — SemiBold', labelAr: '600 — نصف عريض' },
  { value: 700, labelEn: '700 — Bold', labelAr: '700 — عريض' },
  { value: 800, labelEn: '800 — ExtraBold', labelAr: '800 — عريض جداً' },
  { value: 900, labelEn: '900 — Black', labelAr: '900 — أسود' },
] as const;

export function embeddingPermissionToFsType(permission?: FontEmbeddingPermission): number {
  switch (permission) {
    case 'editable':
      return 0x0008;
    case 'preview_print':
      return 0x0004;
    case 'restricted':
      return 0x0002;
    case 'installable':
    default:
      return 0x0000;
  }
}

/**
 * Encodes a vendor ID string into an exact 4-byte ASCII tuple for `OS/2.achVendID`.
 * Pads shorter strings with ASCII space (0x20) and falls back to "MHRF" when blank.
 */
export function normalizeVendorIdBytes(vendorId?: string): [number, number, number, number] {
  const cleaned = (vendorId ?? '')
    .trim()
    .replace(/[^\x20-\x7E]/g, '')
    .slice(0, 4);
  const effective = cleaned.length > 0 ? cleaned.padEnd(4, ' ') : DEFAULT_VENDOR_ID;
  return [
    effective.charCodeAt(0),
    effective.charCodeAt(1),
    effective.charCodeAt(2),
    effective.charCodeAt(3),
  ];
}

export function generateCopyrightNotice(
  foundry: string,
  designer: string,
  year: number = new Date().getFullYear(),
): string {
  const owner = foundry.trim() || designer.trim() || 'MAHARIF Studio';
  return `Copyright © ${year} ${owner}. All rights reserved.`;
}

export function isValidOptionalHttpUrl(url?: string): boolean {
  if (!url) return true;
  const trimmed = url.trim();
  if (trimmed === '') return true;
  return /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(trimmed);
}

/**
 * Encodes a signed decimal angle (e.g. -12.5) into OpenType 16.16 signed Fixed int32.
 */
export function encodeSignedFixed16_16(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const clamped = Math.max(-32768, Math.min(32767.9999, value));
  return Math.round(clamped * 65536) | 0;
}

export function decodeSignedFixed16_16(rawInt32: number): number {
  return rawInt32 / 65536;
}
