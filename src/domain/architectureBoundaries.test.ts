import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, it } from 'node:test';
import {
  STUDIO_DICTIONARIES,
  STUDIO_DICTIONARY,
  translateKey,
  type DictionaryKey,
} from '../i18n/dictionaries';

const WORKSPACE_ROOT = process.cwd();
const SRC_ROOT = join(WORKSPACE_ROOT, 'src');

function collectSourceFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath));
    } else if (
      (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.test.tsx') &&
      !entry.name.endsWith('.d.ts')
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

function toPosixRelative(filePath: string): string {
  return relative(WORKSPACE_ROOT, filePath).replace(/\\/g, '/');
}

function extractImportSpecifiers(content: string): string[] {
  const specs: string[] = [];
  const regex = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    specs.push(match[1]);
  }
  return specs;
}

describe('Architecture Boundaries & Guardrails', () => {
  it('enforces Domain Purity: non-test files under src/domain never import React, components, state, or hooks', () => {
    const domainFiles = collectSourceFiles(join(SRC_ROOT, 'domain'));
    assert.ok(domainFiles.length > 50, 'Expected domain source files to be scanned');

    const violations: string[] = [];
    for (const file of domainFiles) {
      const content = readFileSync(file, 'utf8');
      for (const spec of extractImportSpecifiers(content)) {
        const isReact = spec === 'react' || spec === 'react-dom' || spec.startsWith('react/');
        const isForbiddenLayer =
          /(?:^|\/)(components|state|hooks)(?:\/|$)/.test(spec) && spec.startsWith('.');
        if (isReact || isForbiddenLayer) {
          violations.push(`${toPosixRelative(file)} -> "${spec}"`);
        }
      }
    }

    assert.deepEqual(
      violations,
      [],
      `Domain purity violations detected:\n${violations.join('\n')}`,
    );
  });

  it('guards the Unified Preview System against bypassing preview/primitives', () => {
    const componentFiles = collectSourceFiles(join(SRC_ROOT, 'components'));
    const allowedDirectImporters = new Set([
      'src/components/preview/primitives/GlyphCompositeLayers.tsx',
      'src/components/preview/primitives/GlyphVectorPreview.tsx',
      // Interactive vector node editor canvas layers intentionally render live editing overlays directly
      'src/components/workspace/layers/CanvasAnchorsAndCaliperLayer.tsx',
      'src/components/workspace/layers/CanvasGlyphOutlineLayer.tsx',
    ]);

    const violations: string[] = [];
    for (const file of componentFiles) {
      const rel = toPosixRelative(file);
      if (allowedDirectImporters.has(rel)) continue;
      const content = readFileSync(file, 'utf8');
      for (const spec of extractImportSpecifiers(content)) {
        if (spec.includes('previewPathResolver')) {
          violations.push(`${rel} -> "${spec}"`);
        }
      }
    }

    assert.deepEqual(
      violations,
      [],
      `Direct previewPathResolver bypass detected outside preview/primitives:\n${violations.join('\n')}`,
    );
  });

  it('verifies i18n dictionary completeness, zero empty strings, and key parity across EN/AR', () => {
    const namespaces = Object.entries(STUDIO_DICTIONARIES);
    assert.ok(namespaces.length >= 6, 'Expected at least 6 domain dictionaries');

    let expectedTotalKeys = 0;
    const issues: string[] = [];

    for (const [namespace, entries] of namespaces) {
      const keys = Object.keys(entries);
      if (keys.length === 0) {
        issues.push(`Namespace "${namespace}" is empty`);
        continue;
      }
      for (const [entryKey, value] of Object.entries(entries)) {
        expectedTotalKeys += 1;
        if (!value || typeof value.en !== 'string' || value.en.trim().length === 0) {
          issues.push(`${namespace}.${entryKey} is missing a non-empty EN string`);
        }
        if (!value || typeof value.ar !== 'string' || value.ar.trim().length === 0) {
          issues.push(`${namespace}.${entryKey} is missing a non-empty AR string`);
        }
      }
    }

    assert.equal(
      Object.keys(STUDIO_DICTIONARY).length,
      expectedTotalKeys,
      'Flattened STUDIO_DICTIONARY key count must match total namespace entries',
    );
    assert.deepEqual(issues, [], `i18n dictionary issues:\n${issues.join('\n')}`);

    // Sanity-check key resolution across both locales
    const sampleKey: DictionaryKey = 'common.close';
    assert.equal(translateKey(sampleKey, 'en'), 'Close');
    assert.equal(translateKey(sampleKey, 'ar'), 'إغلاق');
  });

  it('enforces a soft file-size budget on non-test source files to prevent silent bloat', () => {
    const uiStateHookBudget = 875;
    const domainBudget = 1000;
    const modularizedFacadeBudget = 120;
    const modularizedSubmoduleBudget = 450;

    // Wave 3, Wave 4 & Wave 5 refactored orchestrators, shells, dispatchers, and focused hooks
    const refactoredUiCaps = new Map<string, number>([
      // Wave 3
      ['src/components/workspace/useWorkspaceInteraction.tsx', 300],
      ['src/components/workspace/hooks/dragSessionHandlers.ts', 180],
      ['src/components/workspace/hooks/useWorkspaceKeyboardShortcuts.ts', 120],
      ['src/components/workspace/layers/CanvasFloatingToolHud.tsx', 320],
      ['src/components/workspace/hooks/useNodeBezierEditor.ts', 400],
      ['src/components/workspace/hooks/useOutlineCurveTools.ts', 400],
      ['src/components/workspace/hooks/useContourLayersAndBackground.ts', 420],
      ['src/components/workspace/hooks/useWorkspaceTransientAndHistory.ts', 300],
      ['src/components/workspace/hooks/useWorkspaceToolAndViewState.ts', 300],
      ['src/components/workspace/hooks/useWorkspaceDerivedOverlays.ts', 300],
      ['src/components/workspace/hooks/useWorkspaceCanvasBindings.ts', 320],
      // Wave 4
      ['src/components/BuildExportView.tsx', 300],
      ['src/components/export/useBuildValidationPanelState.ts', 250],
      ['src/components/export/useBuildExportController.ts', 450],
      ['src/components/export/WeightFamilyGeneratorCard.tsx', 140],
      ['src/components/workspace/inspector/InspectorLayersTab.tsx', 300],
      ['src/components/workspace/inspector/InspectorComponentsSection.tsx', 400],
      ['src/components/workspace/inspector/LiveSpineInspectorSection.tsx', 320],
      ['src/components/workspace/layers/CanvasNodesAndHandlesLayer.tsx', 480],
      // Wave 5
      ['src/components/preview/PreviewFontProofSection.tsx', 320],
      ['src/components/kerning/KerningStageCanvas.tsx', 380],
      ['src/components/workspace/WorkspaceContextualTools.tsx', 280],
    ]);

    // Wave 3, Wave 4 & Wave 5 submodule directories enforce tight per-module caps
    const refactoredSubmodulePrefixCaps: Array<[string, number]> = [
      // Wave 3
      ['src/components/workspace/hooks/dragHandlers/', 300],
      ['src/components/workspace/hooks/shortcuts/', 350],
      ['src/components/workspace/layers/hud/', 400],
      // Wave 4
      ['src/components/workspace/inspector/layersTab/', 500],
      ['src/components/workspace/inspector/componentsSection/', 400],
      ['src/components/workspace/inspector/liveSpineSection/', 300],
      ['src/components/workspace/layers/nodesLayer/', 480],
      // Wave 5
      ['src/components/preview/proofSection/', 420],
      ['src/components/kerning/stage/', 450],
      ['src/components/workspace/contextualTools/', 400],
    ];

    // Wave 1, Wave 2 & Wave 5 refactored facades must remain slim barrel/re-export entrypoints
    const modularizedFacades = new Set([
      // Wave 1
      'src/domain/vector/vectorBooleanOps.ts',
      'src/domain/nodeTool/nodeEditingOps.ts',
      'src/domain/vector/canvasObjectSelection.ts',
      'src/domain/vector/spineTerminals.ts',
      'src/domain/pathGeometry.ts',
      'src/domain/vector/liveSpineEngine.ts',
      // Wave 2
      'src/domain/starterSampleProject.ts',
      'src/domain/arabicSmartTools.ts',
      'src/domain/arabicShapingEngine.ts',
      'src/domain/componentResolver.ts',
      'src/domain/arabicOrnamentTemplates.ts',
      // Wave 5
      'src/domain/validation/binarySmokeAudit.ts',
    ]);

    // Refactored domain orchestrators with explicit slim caps
    const refactoredDomainCaps = new Map<string, number>([
      ['src/domain/localFontCompiler.ts', 260],
      ['src/domain/validation/smokeSfntTableChecks.ts', 450],
      ['src/domain/validation/smokeHarfBuzzChecks.ts', 450],
      ['src/domain/validation/smokeVariableFontChecks.ts', 450],
    ]);

    // Wave 1, Wave 2 & Wave 5 submodule directories enforce <= 450 lines per module
    const modularizedSubmodulePrefixes = [
      // Wave 1
      'src/domain/vector/boolean/',
      'src/domain/vector/selection/',
      'src/domain/vector/terminals/',
      'src/domain/pathGeometry/',
      'src/domain/nodeTool/',
      'src/domain/vector/liveSpine/',
      // Wave 2
      'src/domain/starterSample/',
      'src/domain/arabicSmart/',
      'src/domain/arabicShaping/',
      'src/domain/glyphComponents/',
      'src/domain/arabicOrnaments/',
      // Wave 5
      'src/domain/compiler/',
    ];

    // Pre-existing neighbor files in nodeTool/liveSpine not part of Wave 1 split (capped so they cannot grow)
    const preExistingSubmoduleCaps = new Map<string, number>([
      ['src/domain/nodeTool/nodeGraphCodec.ts', 585],
      ['src/domain/vector/liveSpine/liveSpinePresets.ts', 530],
      ['src/domain/vector/liveSpine/liveSpineSampling.ts', 760],
    ]);

    const violations: string[] = [];

    for (const dirName of ['components', 'state', 'hooks']) {
      for (const file of collectSourceFiles(join(SRC_ROOT, dirName))) {
        const rel = toPosixRelative(file);
        const lines = readFileSync(file, 'utf8').split('\n').length;
        const prefixCap = refactoredSubmodulePrefixCaps.find(([prefix]) => rel.startsWith(prefix))?.[1];
        const maxAllowed =
          refactoredUiCaps.get(rel) ?? prefixCap ?? uiStateHookBudget;
        if (lines > maxAllowed) {
          violations.push(`${rel}: ${lines} lines (budget: ${maxAllowed})`);
        }
      }
    }

    for (const file of collectSourceFiles(join(SRC_ROOT, 'domain'))) {
      const rel = toPosixRelative(file);
      const lines = readFileSync(file, 'utf8').split('\n').length;
      let maxAllowed = domainBudget;
      if (modularizedFacades.has(rel)) {
        maxAllowed = modularizedFacadeBudget;
      } else if (refactoredDomainCaps.has(rel)) {
        maxAllowed = refactoredDomainCaps.get(rel)!;
      } else if (preExistingSubmoduleCaps.has(rel)) {
        maxAllowed = preExistingSubmoduleCaps.get(rel)!;
      } else if (modularizedSubmodulePrefixes.some((prefix) => rel.startsWith(prefix))) {
        maxAllowed = modularizedSubmoduleBudget;
      }
      if (lines > maxAllowed) {
        violations.push(`${rel}: ${lines} lines (budget: ${maxAllowed})`);
      }
    }

    assert.deepEqual(
      violations,
      [],
      `File size budget exceeded:\n${violations.join('\n')}`,
    );
  });

  it('enforces lazyWithRetry instead of direct React.lazy() calls in src/components and src/App.tsx', () => {
    const uiFiles = [...collectSourceFiles(join(SRC_ROOT, 'components')), join(SRC_ROOT, 'App.tsx')];
    const directLazyCallRe = /\b(?:React\.)?lazy\s*\(/;
    const violations: string[] = [];

    for (const file of uiFiles) {
      const rel = toPosixRelative(file);
      const lines = readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, idx) => {
        if (directLazyCallRe.test(line)) {
          violations.push(`${rel}:${idx + 1} -> "${line.trim().slice(0, 100)}"`);
        }
      });
    }

    assert.deepEqual(
      violations,
      [],
      `Direct React.lazy()/lazy() call detected — use lazyWithRetry() instead:\n${violations.join('\n')}`,
    );
  });

  it('locks the semantic @theme design-token migration by capping raw 6-digit hex literals in src/components', () => {
    const componentFiles = collectSourceFiles(join(SRC_ROOT, 'components'));
    const rawHexRe = /#[0-9A-Fa-f]{6}\b/g;
    let totalHex = 0;

    for (const file of componentFiles) {
      const content = readFileSync(file, 'utf8');
      totalHex += (content.match(rawHexRe) ?? []).length;
    }

    assert.ok(
      totalHex <= 950,
      `Expected <= 950 raw 6-digit hex literals in src/components (down from 4,123 baseline), found ${totalHex}`,
    );
  });

  it('enforces strict Zero-Radius (0px) geometry across src/index.css, src/components, and src/App.tsx', () => {
    const violations: string[] = [];

    // 1. Check src/index.css for non-zero --radius-* or literal border-radius declarations
    const cssPath = join(SRC_ROOT, 'index.css');
    const cssLines = readFileSync(cssPath, 'utf8').split('\n');
    cssLines.forEach((line, idx) => {
      const radiusVarMatch = line.match(/--radius-[a-z]+:\s*([^;]+);/i);
      if (radiusVarMatch && radiusVarMatch[1].trim() !== '0px' && radiusVarMatch[1].trim() !== '0') {
        violations.push(`src/index.css:${idx + 1} -> "${line.trim()}"`);
      }
      const borderRadiusMatch = line.match(/border-radius:\s*([^;]+);/i);
      if (borderRadiusMatch) {
        const val = borderRadiusMatch[1].trim();
        if (val !== '0' && val !== '0px' && !val.startsWith('var(--radius-')) {
          violations.push(`src/index.css:${idx + 1} -> "${line.trim()}"`);
        }
      }
    });

    // 2. Check src/components/** and src/App.tsx for non-zero rounded-* classes & non-zero rect rx/ry
    const uiFiles = [...collectSourceFiles(join(SRC_ROOT, 'components')), join(SRC_ROOT, 'App.tsx')];
    const nonZeroRoundedRe =
      /\brounded(?:-[tblrse]{1,2})?-(?:xs|sm|md|lg|xl|2xl|3xl|full|\[[1-9][0-9.]*(?:px|rem|em|%)\])/;
    const rectTagRe = /<rect\b[\s\S]*?>/g;
    const nonZeroRxRyRe = /\br[xy]=\{?\s*['"]?[1-9][0-9.]*/;

    for (const file of uiFiles) {
      const rel = toPosixRelative(file);
      const content = readFileSync(file, 'utf8');
      const lines = content.split('\n');

      lines.forEach((line, idx) => {
        if (nonZeroRoundedRe.test(line)) {
          violations.push(`${rel}:${idx + 1} -> non-zero rounded class: "${line.trim().slice(0, 100)}"`);
        }
      });

      let rectMatch: RegExpExecArray | null;
      while ((rectMatch = rectTagRe.exec(content)) !== null) {
        if (nonZeroRxRyRe.test(rectMatch[0])) {
          const lineNum = content.slice(0, rectMatch.index).split('\n').length;
          violations.push(`${rel}:${lineNum} -> non-zero <rect> rx/ry`);
        }
      }
    }

    assert.deepEqual(
      violations,
      [],
      `Zero-Radius violations detected:\n${violations.join('\n')}`,
    );
  });

  it('enforces unified Arabic terminology (مرتكزات / تقارب) and centralized file downloads', () => {
    const deprecatedArabicRe = /نقاط الإرساء|نقاط إرساء|نقطة إرساء|التقنين|تقنين|كيرننغ|كيرننج/;
    const directDownloadRe = /\.download\s*=/;
    const violations: string[] = [];

    for (const file of collectSourceFiles(SRC_ROOT)) {
      const rel = toPosixRelative(file);
      const content = readFileSync(file, 'utf8');
      const lines = content.split('\n');

      lines.forEach((line, idx) => {
        if (deprecatedArabicRe.test(line)) {
          violations.push(`${rel}:${idx + 1} -> deprecated Arabic term: "${line.trim().slice(0, 90)}"`);
        }
        if (
          rel !== 'src/services/fileDownloadService.ts' &&
          directDownloadRe.test(line)
        ) {
          violations.push(
            `${rel}:${idx + 1} -> direct anchor.download bypasses fileDownloadService`,
          );
        }
      });
    }

    assert.deepEqual(
      violations,
      [],
      `Terminology or download centralization violations:\n${violations.join('\n')}`,
    );
  });
});
