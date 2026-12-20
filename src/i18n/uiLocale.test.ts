import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STUDIO_BRAND,
  STUDIO_DICTIONARIES,
  getStudioBrandLabel,
  localizeAnchorClassLabel,
  localizeGlyphCategory,
  localizeGlyphForm,
  localizeGlyphStatus,
  localizeJoiningType,
  localizeSectionTitle,
  localizeSnapTarget,
  localizeValidationCategory,
  normalizeUiLocale,
  translateKey,
} from './uiLocale';

test('normalizeUiLocale safely resolves supported AR / EN locales', () => {
  assert.equal(normalizeUiLocale('ar'), 'ar');
  assert.equal(normalizeUiLocale('en'), 'en');
  assert.equal(normalizeUiLocale('fr'), 'en');
  assert.equal(normalizeUiLocale(null), 'en');
});

test('localizeSectionTitle translates section titles crisply across EN and AR', () => {
  assert.equal(localizeSectionTitle('inventory', 'en'), 'Inventory');
  assert.equal(localizeSectionTitle('inventory', 'ar'), 'المخزون');
  assert.equal(localizeSectionTitle('kerning', 'ar'), 'التقارب');
  assert.equal(localizeSectionTitle('shaping', 'ar'), 'الربط');
  assert.equal(localizeSectionTitle('build', 'en'), 'Build & Export');
  assert.equal(localizeSectionTitle('build', 'ar'), 'البناء والتصدير');
});

test('domain label localization helpers cover Arabic and English labels accurately', () => {
  assert.equal(localizeGlyphCategory('arabic_letters', 'ar'), 'الحروف العربية');
  assert.equal(localizeGlyphForm('initial', 'ar'), 'بداية');
  assert.equal(localizeJoiningType('dual', 'ar'), 'ربط ثنائي (4 أشكال)');
  assert.equal(localizeGlyphStatus('ready', 'ar'), 'جاهز');
  assert.equal(localizeSnapTarget('metrics', 'ar'), 'خط الأساس والمقاييس');
  assert.equal(localizeAnchorClassLabel('mark_top', 'ar'), 'أعلى (حركة)');
  assert.equal(localizeValidationCategory('shaping', 'ar'), 'الربط');
});

test('MAHARIF studio branding resolves cleanly across locales', () => {
  assert.equal(getStudioBrandLabel('en'), 'MAHARIF');
  assert.equal(getStudioBrandLabel('ar'), 'محارف');
  assert.equal(STUDIO_BRAND.bilingual, 'محارف · MAHARIF');
});

test('typed studio dictionaries translate keys crisply across EN and AR', () => {
  assert.equal(translateKey('common.close', 'en'), 'Close');
  assert.equal(translateKey('common.close', 'ar'), 'إغلاق');
  assert.equal(translateKey('common.cancel', 'ar'), 'إلغاء');
  assert.equal(translateKey('typography.baseline', 'ar'), 'خط الأساس');
  assert.equal(translateKey('workspace.flipHorizontal', 'ar'), 'قلب أفقي');
  assert.equal(translateKey('previewQa.arabicShapingQa', 'en'), 'Arabic Shaping QA');
  assert.equal(translateKey('variable.masterCompatibility', 'ar'), 'توافق الماسترز');
  assert.equal(translateKey('exportBridge.syncFromBridge', 'ar'), 'مزامنة من الجسر');
  assert.ok(Object.keys(STUDIO_DICTIONARIES).length === 6);
});
