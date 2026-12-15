import test from 'node:test';
import assert from 'node:assert/strict';
import { compileLocalFont } from '../localFontCompiler';
import { createSampleDemoFontProject } from '../starterSampleProject';
import { parseSfntContainer } from './sfntContainer';
import {
  inferFontStyleFlags,
  inferWeightClassFromStyleName,
  parseFontRevisionFixed,
} from './os2AndHeadPatcher';

test('inferWeightClassFromStyleName and inferFontStyleFlags classify English and Arabic style names accurately', () => {
  assert.equal(inferWeightClassFromStyleName('Thin'), 100);
  assert.equal(inferWeightClassFromStyleName('ExtraLight'), 200);
  assert.equal(inferWeightClassFromStyleName('Light'), 300);
  assert.equal(inferWeightClassFromStyleName('Regular'), 400);
  assert.equal(inferWeightClassFromStyleName('Medium'), 500);
  assert.equal(inferWeightClassFromStyleName('SemiBold'), 600);
  assert.equal(inferWeightClassFromStyleName('Bold'), 700);
  assert.equal(inferWeightClassFromStyleName('ExtraBold'), 800);
  assert.equal(inferWeightClassFromStyleName('Black'), 900);
  assert.equal(inferWeightClassFromStyleName('عريض'), 700);

  const regular = inferFontStyleFlags('Regular');
  assert.equal(regular.usWeightClass, 400);
  assert.equal(regular.isBold, false);
  assert.equal(regular.isItalic, false);
  assert.equal(regular.fsSelection & 0x0040, 0x0040); // REGULAR
  assert.equal(regular.fsSelection & 0x0080, 0x0080); // USE_TYPO_METRICS
  assert.equal(regular.macStyle, 0);

  const boldItalic = inferFontStyleFlags('Bold Italic');
  assert.equal(boldItalic.usWeightClass, 700);
  assert.equal(boldItalic.isBold, true);
  assert.equal(boldItalic.isItalic, true);
  assert.equal(boldItalic.fsSelection & 0x0021, 0x0021); // BOLD | ITALIC
  assert.equal(boldItalic.fsSelection & 0x0040, 0); // NOT REGULAR
  assert.equal(boldItalic.fsSelection & 0x0080, 0x0080); // USE_TYPO_METRICS
  assert.equal(boldItalic.macStyle, 0x0003);
});

test('parseFontRevisionFixed encodes semantic version strings into 16.16 Fixed', () => {
  assert.equal(parseFontRevisionFixed('1.000'), 0x00010000);
  assert.equal(parseFontRevisionFixed('2.500'), 0x00028000);
});

test('compileLocalFont writes accurate OS/2 usWeightClass, fsSelection, Windows mark bounds, and head.macStyle', () => {
  const project = createSampleDemoFontProject();
  project.metadata.styleName = 'Bold';
  project.metadata.version = '1.250';

  const compiled = compileLocalFont(project, { format: 'otf' });
  const parsed = parseSfntContainer(compiled.bytes);

  const os2 = parsed.tables.get('OS/2');
  assert.ok(os2 && os2.length >= 78, 'Expected OS/2 table');
  const os2View = new DataView(os2.buffer, os2.byteOffset, os2.byteLength);
  assert.equal(os2View.getUint16(4, false), 700, 'Expected usWeightClass=700 for Bold');
  assert.equal(os2View.getUint16(62, false) & 0x00a0, 0x00a0, 'Expected BOLD | USE_TYPO_METRICS');
  assert.ok(
    os2View.getUint16(74, false) >= project.metrics.topMarkZoneTop,
    'Expected usWinAscent to cover Arabic top mark zone without clipping',
  );
  assert.ok(
    os2View.getUint16(76, false) >= Math.abs(project.metrics.bottomMarkZoneBottom),
    'Expected usWinDescent to cover Arabic bottom mark zone without clipping',
  );

  const head = parsed.tables.get('head');
  assert.ok(head && head.length >= 54, 'Expected head table');
  const headView = new DataView(head.buffer, head.byteOffset, head.byteLength);
  assert.equal(headView.getUint32(4, false), 0x00014000, 'Expected fontRevision=1.25');
  assert.equal(headView.getUint16(44, false), 0x0001, 'Expected head.macStyle Bold bit');
});
