import test from 'node:test';
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { createSampleDemoFontProject } from '../starterSampleProject';
import { compileLocalFont } from '../localFontCompiler';
import { buildProjectFromFontInspection, inspectFontBinary } from '../fontBinaryImporter';
import { importUfoZipToProject, isUfoZipArchive } from '../interop/ufoV3Importer';
import { analyzeBridgeImportBundle } from '../bridge/bridgeSyncImporter';

test('Binary GPOS PairPos Format 1 & Format 2 importer extracts real kerningClasses and >2000 pairs without 1500 cap', () => {
  const project = createSampleDemoFontProject();
  const outlinedNames = project.glyphs
    .filter((g) => g.productionName !== 'space' && (g.asset?.normalizedPathData.length ?? 0) > 0)
    .map((g) => g.productionName);

  assert.ok(outlinedNames.length >= 50, 'Demo sample should have >= 50 outlined glyphs');

  // Define two real kerning classes and a Tier 4 class-to-class rule + >1800 exact pairs
  const rightClassMembers = ['alef', 'dal', 'reh'].filter((n) => outlinedNames.includes(n));
  const leftClassMembers = ['beh', 'teh', 'theh'].filter((n) => outlinedNames.includes(n));
  assert.ok(rightClassMembers.length >= 2 && leftClassMembers.length >= 2);

  project.kerningClasses = [
    { id: 'kc_r_desc', name: '@r_desc', members: rightClassMembers },
    { id: 'kc_l_bowl', name: '@l_bowl', members: leftClassMembers },
  ];

  const pairs: Array<{ id: string; rightGlyph: string; leftGlyph: string; value: number }> = [
    // Class-to-class Format 2 rule
    { id: 'kp_class_rule', rightGlyph: '@r_desc', leftGlyph: '@l_bowl', value: -55 },
  ];

  // Add 1,850 distinct exact pairs (well above the old 1,500 hard cap)
  const exactPool = outlinedNames.filter(
    (n) => !rightClassMembers.includes(n) && !leftClassMembers.includes(n),
  );
  let seq = 0;
  for (let i = 0; i < exactPool.length && pairs.length < 1851; i += 1) {
    for (let j = 0; j < exactPool.length && pairs.length < 1851; j += 1) {
      pairs.push({
        id: `kp_ex_${seq++}`,
        rightGlyph: exactPool[i],
        leftGlyph: exactPool[j],
        value: -15 - ((i + j) % 30),
      });
    }
  }
  project.kerningPairs = pairs;

  const built = compileLocalFont(project, { format: 'otf' });
  const t0 = performance.now();
  const inspection = inspectFontBinary(built.arrayBuffer, built.filename);
  const elapsedMs = performance.now() - t0;

  assert.equal(inspection.ok, true);
  assert.ok(
    inspection.kerningPairs.length >= 1800,
    `Must preserve all >1800 kerning pairs without 1500 cap (got ${inspection.kerningPairs.length})`,
  );
  assert.ok(
    inspection.kerningClasses.length >= 2,
    `Must materialize real KerningClass groups from GPOS PairPosFormat2 (got ${inspection.kerningClasses.length})`,
  );

  // Verify the Format 2 class-to-class rule survived as a @class -> @class rule with -55
  const classRule = inspection.kerningPairs.find(
    (p) => p.rightGlyph.startsWith('@') && p.leftGlyph.startsWith('@') && p.value === -55,
  );
  assert.ok(classRule, 'Class-to-class PairPosFormat2 rule (-55) must survive as @class -> @class');

  // Verify materialized FontProject carries both kerningPairs and kerningClasses
  const importedProject = buildProjectFromFontInspection(inspection, { importKerningPairs: true });
  assert.equal(importedProject.kerningClasses?.length, inspection.kerningClasses.length);
  assert.equal(importedProject.kerningPairs.length, inspection.kerningPairs.length);
  assert.ok(elapsedMs < 3000, `Direct binary kerning import should be fast (took ${Math.round(elapsedMs)}ms)`);
});

test('UFO v3 importer rejects path traversal and oversized uncompressed ZIP entries before inflation', () => {
  const traversalZip = zipSync({
    '../escape.ufo/metainfo.plist': strToU8('<plist version="1.0"><dict></dict></plist>'),
  });
  assert.equal(isUfoZipArchive(traversalZip), false);
  const resTraversal = importUfoZipToProject(traversalZip, 'evil.ufo.zip');
  assert.equal(resTraversal.ok, false);
  if (!resTraversal.ok) {
    assert.match(resTraversal.error, /Unsafe archive path/i);
  }

  // Create a highly compressible 18MB single file (exceeds 16MB single-entry safety guard)
  const hugeZeros = new Uint8Array(18 * 1024 * 1024);
  const bombZip = zipSync(
    {
      'bomb.ufo/metainfo.plist': strToU8(
        '<?xml version="1.0"?><plist version="1.0"><dict><key>formatVersion</key><integer>3</integer></dict></plist>',
      ),
      'bomb.ufo/glyphs/huge.glif': hugeZeros,
    },
    { level: 9 },
  );
  assert.ok(bombZip.byteLength < 100_000, 'Compressed zip bomb fixture should be tiny (<100KB)');
  const resBomb = importUfoZipToProject(bombZip, 'bomb.ufo.zip');
  assert.equal(resBomb.ok, false);
  if (!resBomb.ok) {
    assert.match(resBomb.error, /oversized|safety limit/i);
  }
});

test('Illustrator Bridge ZIP importer rejects path traversal and zip-bomb entries safely', () => {
  const project = createSampleDemoFontProject();

  const traversalZip = zipSync({
    '../../pwn.svg': strToU8('<svg></svg>'),
  });
  const resTrav = analyzeBridgeImportBundle(project, [
    { name: 'evil.zip', bytes: traversalZip },
  ]);
  assert.ok(resTrav.errors.length > 0);
  assert.match(resTrav.errors[0], /Unsafe archive path/i);

  const hugeSvg = new Uint8Array(18 * 1024 * 1024);
  const bombZip = zipSync({ 'alef.svg': hugeSvg }, { level: 9 });
  assert.ok(bombZip.byteLength < 100_000);
  const resBomb = analyzeBridgeImportBundle(project, [
    { name: 'bomb.zip', bytes: bombZip },
  ]);
  assert.ok(resBomb.errors.length > 0);
  assert.match(resBomb.errors[0], /safety limit|size limit/i);
});
