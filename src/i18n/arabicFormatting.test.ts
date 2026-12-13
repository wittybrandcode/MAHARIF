import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatArabicPlural,
  formatErrorCount,
  formatGlyphCount,
  formatStatusSaveTime,
  formatWarningCount,
} from './arabicFormatting.ts';

test('formatArabicPlural handles 0, 1, 2, 3-10, 11+, and 103-110 accurately (BF3.5)', () => {
  const forms = {
    zero: 'لا توجد أخطاء',
    one: 'خطأ واحد',
    two: 'خطآن',
    few: 'أخطاء',
    many: 'خطأً',
  };

  assert.equal(formatArabicPlural(0, forms), 'لا توجد أخطاء');
  assert.equal(formatArabicPlural(1, forms), 'خطأ واحد');
  assert.equal(formatArabicPlural(2, forms), 'خطآن');
  assert.equal(formatArabicPlural(3, forms), '3 أخطاء');
  assert.equal(formatArabicPlural(10, forms), '10 أخطاء');
  assert.equal(formatArabicPlural(11, forms), '11 خطأً');
  assert.equal(formatArabicPlural(25, forms), '25 خطأً');
  assert.equal(formatArabicPlural(100, forms), '100 خطأً');
  assert.equal(formatArabicPlural(105, forms), '105 أخطاء');
});

test('formatErrorCount, formatWarningCount, and formatGlyphCount produce grammatical EN and AR strings (BF3.5)', () => {
  assert.equal(formatErrorCount(0, 'ar', 'blocking'), 'لا توجد أخطاء مانعة');
  assert.equal(formatErrorCount(1, 'ar', 'blocking'), 'خطأ مانع واحد');
  assert.equal(formatErrorCount(2, 'ar', 'blocking'), 'خطآن مانعان');
  assert.equal(formatErrorCount(4, 'ar', 'blocking'), '4 أخطاء مانعة');
  assert.equal(formatErrorCount(12, 'ar', 'blocking'), '12 خطأً مانعاً');

  assert.equal(formatErrorCount(1, 'ar', 'validation'), 'ملاحظة فحص واحدة');
  assert.equal(formatErrorCount(2, 'ar', 'validation'), 'ملاحظتا فحص');
  assert.equal(formatErrorCount(5, 'ar', 'validation'), '5 ملاحظات فحص');
  assert.equal(formatErrorCount(14, 'ar', 'validation'), '14 ملاحظة فحص');

  assert.equal(formatWarningCount(0, 'ar'), 'دون تحذيرات');
  assert.equal(formatWarningCount(1, 'ar'), 'تحذير واحد');
  assert.equal(formatWarningCount(2, 'ar'), 'تحذيران');
  assert.equal(formatWarningCount(7, 'ar'), '7 تحذيرات');
  assert.equal(formatWarningCount(15, 'ar'), '15 تحذيراً');

  assert.equal(formatGlyphCount(1, 'ar'), 'محرف واحد');
  assert.equal(formatGlyphCount(2, 'ar'), 'محرفان');
  assert.equal(formatGlyphCount(6, 'ar'), '6 محارف');
  assert.equal(formatGlyphCount(20, 'ar'), '20 محرفاً');

  assert.equal(formatErrorCount(1, 'en', 'blocking'), '1 blocking error');
  assert.equal(formatErrorCount(3, 'en', 'blocking'), '3 blocking errors');
  assert.equal(formatWarningCount(1, 'en'), '1 warning');
  assert.equal(formatWarningCount(0, 'en'), '0 warnings');
});

test('formatStatusSaveTime produces BiDi-safe 24-hour HH:mm without AM/PM tokens (BF3.3)', () => {
  const formatted = formatStatusSaveTime('2026-06-15T14:35:00.000Z');
  assert.match(formatted, /^\d{2}:\d{2}$/);
  assert.equal(/AM|PM/i.test(formatted), false);
  assert.equal(formatStatusSaveTime('invalid-date'), '');
});
