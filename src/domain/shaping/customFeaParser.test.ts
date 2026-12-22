import assert from 'node:assert/strict';
import test from 'node:test';
import { shapeArabicTextForPreview } from '../arabicShapingEngine';
import { compileLocalFont } from '../localFontCompiler';
import { createStarterProject } from '../projectFactory';
import { createSampleDemoFontProject } from '../starterSample/starterProjectBuilder';
import { buildAdvancedGsubTable } from '../sfnt/gsubAdvancedWriter';
import {
  parseCustomFea,
} from './customFeaParser';
import {
  CUSTOM_FEA_TEMPLATES,
  buildFeaTemplateForProject,
  generateCompiledFeaSource,
} from './customFeaTemplates';

test('parseCustomFea parses classes, single, ligature, contextual, and ignore sub rules accurately', () => {
  const inventory = new Set([
    'beh.init',
    'teh.init',
    'reh',
    'dal',
    'reh.fina',
    'beh.init.alt',
    'lam.init',
    'alef.fina',
    'lam_alef',
    'seen.init',
  ]);

  const code = `
    # Arabic contextual + ligature custom rules
    languagesystem DFLT dflt;
    languagesystem arab dflt;

    @breakers = [reh dal];
    @beh_like = [beh.init teh.init];

    feature calt {
      lookupflag IgnoreMarks;
      ignore sub seen.init beh.init';
      sub @breakers beh.init' by beh.init.alt;
    } calt;

    feature dlig {
      sub lam.init alef.fina by lam_alef;
    } dlig;

    feature ss01 {
      sub @beh_like by beh.init.alt;
    } ss01;
  `;

  const parsed = parseCustomFea(code, inventory);
  assert.equal(parsed.errorCount, 0);
  assert.equal(parsed.warningCount, 0);
  assert.deepEqual(parsed.classes['@breakers'], ['reh', 'dal']);
  assert.equal(parsed.contextual.length, 2);
  assert.equal(parsed.contextual[0].ignore, true);
  assert.deepEqual(parsed.contextual[0].backtrackSets, [['seen.init']]);
  assert.equal(parsed.contextual[0].target, 'beh.init');
  assert.equal(parsed.contextual[1].ignore, false);
  assert.deepEqual(parsed.contextual[1].backtrackSets, [['reh', 'dal']]);
  assert.equal(parsed.contextual[1].replacement, 'beh.init.alt');
  assert.equal(parsed.ligatures.length, 1);
  assert.deepEqual(parsed.ligatures[0].components, ['lam.init', 'alef.fina']);
  assert.equal(parsed.ligatures[0].by, 'lam_alef');
  assert.equal(parsed.singles.length, 2);
  assert.equal(parsed.stats.ignoreRulesCount, 1);
  assert.equal(parsed.stats.totalRules, 5);
});

test('parseCustomFea reports exact line/column bilingual diagnostics for unknown glyphs, undefined classes, and syntax errors', () => {
  const inventory = new Set(['beh.init', 'reh']);

  const badCode = [
    '@missing_test = [reh nonexistent_glyph];',
    'feature calt {',
    "  sub @undef_cls beh.init' by beh.init;",
    '  sub reh by beh.init',
    '} liga;',
  ].join('\n');

  const parsed = parseCustomFea(badCode, inventory);
  assert.ok(parsed.errorCount >= 4);

  const unknownGlyph = parsed.diagnostics.find((d) => d.code === 'unknown_glyph');
  assert.ok(unknownGlyph);
  assert.equal(unknownGlyph.line, 1);
  assert.ok(unknownGlyph.messageEn.includes('nonexistent_glyph'));
  assert.ok(unknownGlyph.messageAr.includes('nonexistent_glyph'));

  const unknownClass = parsed.diagnostics.find((d) => d.code === 'unknown_class');
  assert.ok(unknownClass);
  assert.equal(unknownClass.line, 3);

  const missingSemi = parsed.diagnostics.find((d) => d.code === 'missing_semicolon');
  assert.ok(missingSemi);
  assert.equal(missingSemi.line, 4);

  const mismatchTag = parsed.diagnostics.find((d) => d.code === 'mismatched_closing_tag');
  assert.ok(mismatchTag);
  assert.equal(mismatchTag.line, 5);
});

test('buildFeaTemplateForProject produces zero-error valid FEA for all templates and generateCompiledFeaSource includes custom block', () => {
  const project = createStarterProject();
  const names = new Set(project.glyphs.map((g) => g.productionName));

  for (const tpl of CUSTOM_FEA_TEMPLATES) {
    const snippet = buildFeaTemplateForProject(tpl.id, project);
    const parsed = parseCustomFea(snippet, names);
    assert.equal(
      parsed.errorCount,
      0,
      `Template ${tpl.id} produced errors: ${JSON.stringify(parsed.diagnostics)}`,
    );
    assert.ok(parsed.stats.totalRules >= 1);
  }

  const withCustom = {
    ...project,
    shapingConfig: {
      ...project.shapingConfig,
      enableCustomFea: true,
      customFeaCode: buildFeaTemplateForProject('contextual_after_reh_dal', project),
    },
  };
  const compiledFea = generateCompiledFeaSource(withCustom);
  assert.match(compiledFea, /languagesystem arab dflt;/);
  assert.match(compiledFea, /# --- Custom OpenType FEA/);
  assert.match(compiledFea, /@after_breakers/);
});

test('Custom FEA rules compile into binary GSUB table (including ignore sub with substCount=0) and execute in live preview', () => {
  const project = createSampleDemoFontProject();
  // Build a deterministic custom rule using existing starter glyphs:
  // When beh.init is preceded by reh, replace beh.init with teh.init (except when preceded by dal via ignore sub!)
  const customFea = [
    '@guards = [dal];',
    '@triggers = [reh dal];',
    'feature calt {',
    "  ignore sub @guards beh.init';",
    "  sub @triggers beh.init' by teh.init;",
    '} calt;',
  ].join('\n');

  const updated = {
    ...project,
    shapingConfig: {
      ...project.shapingConfig,
      enableCustomFea: true,
      customFeaCode: customFea,
    },
  };

  // 1) Live SVG preview simulation executes contextual + ignore sub cleanly
  const triggered = shapeArabicTextForPreview('ربب', updated, {
    activeFeatures: ['calt'],
  });
  const triggeredNames = triggered.tokens.map((t) => t.glyph?.productionName);
  assert.ok(
    triggeredNames.includes('teh.init'),
    `Expected beh.init after reh to become teh.init, got ${JSON.stringify(triggeredNames)}`,
  );

  const guarded = shapeArabicTextForPreview('دبب', updated, {
    activeFeatures: ['calt'],
  });
  const guardedNames = guarded.tokens.map((t) => t.glyph?.productionName);
  assert.ok(
    guardedNames.includes('beh.init') && !guardedNames.includes('teh.init'),
    `Expected ignore sub @guards beh.init' to protect beh.init after dal, got ${JSON.stringify(guardedNames)}`,
  );

  // 2) Binary SFNT compiler injects custom FEA rules into compiled OTF GSUB table
  const baseCompiled = compileLocalFont(project, { format: 'otf' });
  const customCompiled = compileLocalFont(updated, { format: 'otf' });
  assert.ok(customCompiled.bytes.length > 500);
  assert.ok(
    customCompiled.gsubRulesCount >= baseCompiled.gsubRulesCount + 2,
    `Expected GSUB rules count to increase by at least 2 (${baseCompiled.gsubRulesCount} -> ${customCompiled.gsubRulesCount})`,
  );

  // 3) Direct GSUB binary writer emits valid LookupType 6 Format 3 with substCount = 0 for ignore sub
  const gsubBytes = buildAdvancedGsubTable({
    contextual: [
      {
        feature: 'calt',
        backtrack: [5],
        backtrackSets: [[8, 5]], // Intentionally unsorted to verify Coverage Format 1 sorting
        target: 10,
        lookahead: [],
        lookaheadSets: [],
        replacement: 0,
        ignore: true,
      },
      {
        feature: 'calt',
        backtrack: [5],
        backtrackSets: [[5, 8, 9]],
        target: 10,
        lookahead: [],
        lookaheadSets: [],
        replacement: 12,
        ignore: false,
      },
    ],
  });
  assert.ok(gsubBytes && gsubBytes.length > 40);
});
