import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatUpdatePubDate,
  formatUpdateSize,
  parseDesktopUpdateHighlights,
} from './desktopUpdateNotes';

test('parseDesktopUpdateHighlights strips raw markdown and filters generic NSIS installer boilerplate', () => {
  const boilerplateNotes = [
    '## محارف — MAHARIF v1.4.0',
    '',
    '- **Windows Installer (`currentUser` NSIS):** Download and run `MAHARIF_*_x64-setup.exe` (no administrator privileges required).',
    '- **Direct Self-Update:** Installed copies of MAHARIF automatically detect this release, download the installer inside the app, upgrade silently, and restart.',
  ].join('\n');

  const arHighlights = parseDesktopUpdateHighlights(boilerplateNotes, '1.4.0', 'ar');
  assert.ok(arHighlights.length >= 1);
  assert.ok(arHighlights.every((line) => !line.includes('NSIS') && !line.includes('**') && !line.includes('##')));

  const enHighlights = parseDesktopUpdateHighlights(boilerplateNotes, '1.4.0', 'en');
  assert.ok(enHighlights.length >= 1);
  assert.ok(enHighlights.every((line) => !line.includes('x64-setup.exe') && !line.includes('`')));
});

test('parseDesktopUpdateHighlights selects locale-appropriate bullets from bilingual GitHub release notes', () => {
  const bilingualNotes = [
    '## MAHARIF v1.5.0',
    '- **تحسين الأداء:** تسريع فتح المشاريع الكبيرة بنسبة 40%.',
    '- **جسر Illustrator:** دعم استيراد المسارات المركبة بدقة أعلى.',
    '- **Performance:** Faster loading for large 200+ glyph projects.',
    '- **Illustrator Bridge:** Improved compound path import accuracy.',
  ].join('\n');

  const ar = parseDesktopUpdateHighlights(bilingualNotes, '1.5.0', 'ar');
  assert.deepEqual(ar, [
    'تحسين الأداء: تسريع فتح المشاريع الكبيرة بنسبة 40%.',
    'جسر Illustrator: دعم استيراد المسارات المركبة بدقة أعلى.',
  ]);

  const en = parseDesktopUpdateHighlights(bilingualNotes, '1.5.0', 'en');
  assert.deepEqual(en, [
    'Performance: Faster loading for large 200+ glyph projects.',
    'Illustrator Bridge: Improved compound path import accuracy.',
  ]);
});

test('parseDesktopUpdateHighlights falls back cleanly for unknown versions with empty notes', () => {
  const ar = parseDesktopUpdateHighlights('', '9.9.9', 'ar');
  assert.equal(ar.length, 1);
  assert.ok(ar[0].includes('الاستقرار'));

  const en = parseDesktopUpdateHighlights('', '9.9.9', 'en');
  assert.equal(en.length, 1);
  assert.ok(en[0].toLowerCase().includes('stability'));
});

test('formatUpdatePubDate and formatUpdateSize produce clean compact metadata strings', () => {
  assert.ok(formatUpdatePubDate('2026-12-30T10:00:00Z', 'en')?.includes('2026'));
  assert.ok(formatUpdatePubDate('2026-12-30T10:00:00Z', 'ar')?.includes('2026'));
  assert.equal(formatUpdatePubDate('invalid-date', 'en'), null);
  assert.equal(formatUpdatePubDate(null, 'ar'), null);

  assert.equal(formatUpdateSize(9_437_184), '9.0 MB');
  assert.equal(formatUpdateSize(512_000), '500 KB');
  assert.equal(formatUpdateSize(0), null);
  assert.equal(formatUpdateSize(null), null);
});
