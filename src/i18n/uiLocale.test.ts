import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STUDIO_BRAND,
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
