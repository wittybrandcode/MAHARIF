import { strFromU8, unzipSync } from 'fflate';
import {
  generateArabicSiblingsFromRoots,
  getRootSiblingDerivationInfo,
} from '../arabicRootBuilder';
import { runBatchAutoFixOnProject } from '../batchAutoFix';
import { buildGlyphLookupMap } from '../componentResolver';
import { inspectAndNormalizeSvg } from '../svg/svgMetricFitter';
import { serializeSegments } from '../svg/svgShapes';
import { parseSvgXml, scanAndExtractSvgPaths } from '../svg/svgXmlScanner';
import type { Anchor, FontProject, GlyphAsset, GlyphDefinition } from '../types';
import { canonicalizeImportedSvgPaths } from '../vector/canonicalOutlinePipeline';
import {
  artboardSvgPathToFontPath,
  computeBridgeArtboardSpec,
  computeFontPathsBounds,
  computeGlyphGeometryFingerprint,
  inferAnchorClassFromName,
  resolveMasterGlyphData,
} from './bridgeMath';
import {
  BRIDGE_SCHEMA_ID,
  type BridgeManifestV1,
  type BridgeParsedGlyphImport,
  type BridgeSyncAnalysis,
  type BridgeSyncApplyOptions,
  type BridgeSyncApplySummary,
  type BridgeSyncItemStatus,
  type BridgeSyncPreviewItem,
} from './bridgeTypes';
import { parseUniversalSvgSheet } from './svgSheetParser';

export interface BridgeInputFile {
  name: string;
  text?: string;
  bytes?: Uint8Array;
}

function normalizeEntryPath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\/+/, '');
}

function basename(path: string): string {
  const parts = normalizeEntryPath(path).split('/');
  return parts[parts.length - 1] ?? path;
}

function stripExt(filename: string): string {
  return filename.replace(/\.[^.]+$/, '');
}

function parseSvgNumericLength(val: string | undefined): number {
  if (!val) return 0;
  const trimmed = val.trim();
  if (trimmed.endsWith('%')) return 0;
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+))/.exec(trimmed);
  if (!match) return 0;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function parseArtboardSvg1to1(
  rawSvgText: string,
  baselineFromTop: number,
  targetGlyph: GlyphDefinition,
  project: FontProject,
  sourceFilename: string,
  fromManifest: boolean,
  expectedArtboardHeight?: number,
): {
  paths: string[];
  fillRule: 'nonzero' | 'evenodd';
  warnings: string[];
} {
  const { root, error } = parseSvgXml(rawSvgText);
  if (!root || error) {
    return {
      paths: [],
      fillRule: 'nonzero',
      warnings: [error ?? `Could not parse SVG ${sourceFilename}.`],
    };
  }

  let vbX = 0;
  let vbY = 0;
  let vbH = 0;
  if (root.attrs.viewbox) {
    const parts = root.attrs.viewbox
      .trim()
      .split(/[\s,]+/)
      .map(Number)
      .filter((n) => Number.isFinite(n));
    if (parts.length === 4) {
      vbX = parts[0];
      vbY = parts[1];
      vbH = parts[3];
    }
  }
  if (vbH <= 0) {
    vbH = parseSvgNumericLength(root.attrs.height);
  }

  const expectedSpec = computeBridgeArtboardSpec(project.metrics);
  const targetHeight =
    expectedArtboardHeight && expectedArtboardHeight > 0
      ? expectedArtboardHeight
      : expectedSpec.height;
  const matchesArtboardHeight = vbH > 0 && Math.abs(vbH - targetHeight) <= 4;

  // Use exact 1:1 coordinate restoration ONLY when SVG height matches the MAHARIF artboard
  // (or when a manifest-referenced SVG lacks explicit height metadata). Cropped standalone
  // SVGs with a different viewBox height fall through to Smart Baseline Fit.
  const useExact1to1 = matchesArtboardHeight || (fromManifest && vbH <= 0);

  if (useExact1to1) {
    const scanned = scanAndExtractSvgPaths(root, { expandStrokes: true });
    if (scanned.extractedPaths.length > 0) {
      const fontPaths: string[] = [];
      const pathFillRules: Array<'nonzero' | 'evenodd'> = [];
      const pathFromStroke: boolean[] = [];

      for (let i = 0; i < scanned.extractedPaths.length; i += 1) {
        const serialized = serializeSegments(scanned.extractedPaths[i]);
        if (!serialized) continue;
        const mapped = artboardSvgPathToFontPath(serialized, baselineFromTop, vbX, vbY);
        if (!mapped) continue;
        fontPaths.push(mapped);
        pathFillRules.push(scanned.extractedPathFillRules[i] ?? scanned.fillRule);
        pathFromStroke.push(Boolean(scanned.extractedPathFromStroke[i]));
      }

      if (fontPaths.length > 0) {
        const canonical = canonicalizeImportedSvgPaths(fontPaths, {
          fillRule: scanned.fillRule,
          perPathFillRules: pathFillRules,
          perPathFromStroke: pathFromStroke,
          convertEvenOddToNonZero: true,
        });

        return {
          paths: canonical.paths,
          fillRule: canonical.fillRule,
          warnings: scanned.warnings,
        };
      }
    }
  }

  // Fallback for cropped standalone SVGs without matching artboard bounds
  const fallback = inspectAndNormalizeSvg(rawSvgText, targetGlyph, project.metrics, {
    autoFitToMetrics: true,
    preserveExistingMetrics: true,
    convertEvenOddToNonZero: true,
    expandStrokes: true,
  });

  const extraWarnings =
    fromManifest && vbH > 0 && !matchesArtboardHeight
      ? [
          `${sourceFilename}: SVG height (${Math.round(vbH)}pt) differs from artboard (${Math.round(targetHeight)}pt); applied Smart Baseline Fit.`,
        ]
      : [];

  return {
    paths: fallback.ok ? fallback.normalizedPathData : [],
    fillRule: fallback.fillRule,
    warnings: fallback.ok ? [...extraWarnings, ...fallback.warnings] : [...extraWarnings, ...fallback.errors],
  };
}

function matchGlyphSlotByName(
  project: FontProject,
  rawNameOrFile: string,
): GlyphDefinition | null {
  const stem = stripExt(basename(rawNameOrFile)).trim().toLowerCase();
  if (!stem) return null;

  for (const g of project.glyphs) {
    if (g.id.toLowerCase() === stem || g.productionName.toLowerCase() === stem) {
      return g;
    }
    if (g.unicode && g.unicode.replace(/^U\+/i, '').toLowerCase() === stem.replace(/^u\+|^uni/i, '')) {
      return g;
    }
  }
  return null;
}

function buildSyncAnalysisFromParsed(
  project: FontProject,
  sourceKind: BridgeSyncAnalysis['sourceKind'],
  sourceLabel: string,
  manifest: BridgeManifestV1 | null,
  parsedGlyphs: BridgeParsedGlyphImport[],
  unmatchedFiles: string[],
  warnings: string[],
  errors: string[],
): BridgeSyncAnalysis {
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const targetMasterId =
    manifest?.masterId &&
    project.variableFont?.enabled &&
    project.variableFont.masters.some((m) => m.id === manifest.masterId)
      ? manifest.masterId
      : project.variableFont?.enabled
        ? project.variableFont.activeMasterId
        : null;

  const items: BridgeSyncPreviewItem[] = [];
  let newCount = 0;
  let modifiedCount = 0;
  let unchangedCount = 0;
  let warningCount = 0;

  for (const imp of parsedGlyphs) {
    const slot = glyphsById.get(imp.glyphId);
    if (!slot) continue;

    const existing = resolveMasterGlyphData(project, slot, targetMasterId, glyphsById);
    const existingHash = computeGlyphGeometryFingerprint(
      existing.paths,
      existing.advanceWidth,
      existing.anchors,
    );

    let status: BridgeSyncItemStatus;
    if (imp.warnings.length > 0 && imp.normalizedPathData.length === 0) {
      status = 'warning';
      warningCount += 1;
    } else if (existing.paths.length === 0) {
      status = 'new';
      newCount += 1;
    } else if (existingHash !== imp.importedHash) {
      status = 'modified';
      modifiedCount += 1;
    } else {
      status = 'unchanged';
      unchangedCount += 1;
    }

    if (imp.warnings.length > 0 && status !== 'warning') {
      warningCount += 1;
    }

    const siblingInfo = getRootSiblingDerivationInfo(project, slot.productionName) ?? undefined;

    items.push({
      glyphId: slot.id,
      productionName: slot.productionName,
      arabicName: slot.arabicName,
      transliteration: slot.transliteration,
      referenceDisplay: slot.referenceDisplay,
      status,
      selected: status === 'new' || status === 'modified',
      previousPaths: existing.paths,
      previousAdvanceWidth: Math.round(existing.advanceWidth),
      nextPaths: imp.normalizedPathData,
      nextAdvanceWidth: Math.round(imp.advanceWidth ?? existing.advanceWidth),
      importedAnchors: imp.anchors,
      warnings: imp.warnings,
      sourceFilename: imp.sourceFilename,
      siblingInfo,
    });
  }

  return {
    ok: errors.length === 0 && items.length > 0,
    sourceKind,
    sourceLabel,
    manifest,
    targetMasterId,
    items,
    unmatchedFiles,
    warnings,
    errors: items.length === 0 && errors.length === 0 ? ['No matching glyph outlines were found in the dropped files.'] : errors,
    counts: {
      total: items.length,
      newCount,
      modifiedCount,
      unchangedCount,
      warningCount,
    },
  };
}

/**
 * Analyzes an imported Adobe Illustrator Bridge `.zip`, folder bundle (`maharif-bridge.v1.json` + SVGs),
 * Universal SVG Sheet, or raw SVG files into a non-destructive Visual Diff preview.
 */
export function analyzeBridgeImportBundle(
  project: FontProject,
  inputFiles: BridgeInputFile[],
): BridgeSyncAnalysis {
  if (inputFiles.length === 0) {
    return buildSyncAnalysisFromParsed(
      project,
      'raw_svgs',
      '',
      null,
      [],
      [],
      [],
      ['No files provided to Illustrator Bridge importer.'],
    );
  }

  // Flatten ZIP archives if provided
  let sourceKind: BridgeSyncAnalysis['sourceKind'] = 'folder_bundle';
  let sourceLabel =
    inputFiles.length === 1
      ? basename(inputFiles[0].name)
      : `${inputFiles.length} files`;

  const MAX_BRIDGE_ZIP_BYTES = 30 * 1024 * 1024;
  const MAX_BRIDGE_UNCOMPRESSED_BYTES = 80 * 1024 * 1024;
  const MAX_BRIDGE_SINGLE_ENTRY_BYTES = 16 * 1024 * 1024;
  const MAX_BRIDGE_ENTRY_COUNT = 6000;

  const isUnsafeBridgeZipPath = (entryName: string): boolean => {
    if (!entryName || entryName.includes('\0') || entryName.includes('\\')) return true;
    if (entryName.startsWith('/') || /^[a-zA-Z]:/.test(entryName)) return true;
    return entryName.split('/').some((part) => part === '..');
  };

  const textFiles = new Map<string, string>();
  const zipFile = inputFiles.find((f) => f.name.toLowerCase().endsWith('.zip') && f.bytes);
  if (zipFile && zipFile.bytes) {
    sourceKind = 'zip_kit';
    sourceLabel = basename(zipFile.name);
    if (zipFile.bytes.byteLength > MAX_BRIDGE_ZIP_BYTES) {
      return buildSyncAnalysisFromParsed(
        project,
        'zip_kit',
        sourceLabel,
        null,
        [],
        [],
        [],
        [
          `Dropped ZIP archive exceeds the ${Math.round(MAX_BRIDGE_ZIP_BYTES / (1024 * 1024))} MB compressed safety limit.`,
        ],
      );
    }
    try {
      let entryCount = 0;
      let totalDeclaredUncompressed = 0;
      const entries = unzipSync(zipFile.bytes, {
        filter(file) {
          entryCount += 1;
          if (entryCount > MAX_BRIDGE_ENTRY_COUNT) {
            throw new Error(`Archive exceeds the ${MAX_BRIDGE_ENTRY_COUNT}-file safety limit`);
          }
          if (file.name.endsWith('/') || file.name.includes('__MACOSX')) {
            return false;
          }
          if (isUnsafeBridgeZipPath(file.name)) {
            throw new Error(`Unsafe archive path rejected: "${file.name}"`);
          }
          const lower = file.name.toLowerCase();
          if (!lower.endsWith('.json') && !lower.endsWith('.svg')) {
            return false;
          }
          if (file.originalSize > MAX_BRIDGE_SINGLE_ENTRY_BYTES) {
            throw new Error('Archive entry exceeds safe single-file size limit');
          }
          totalDeclaredUncompressed += file.originalSize;
          if (totalDeclaredUncompressed > MAX_BRIDGE_UNCOMPRESSED_BYTES) {
            throw new Error('Archive exceeds safe decompressed size limit');
          }
          return true;
        },
      });

      let actualUncompressed = 0;
      for (const [entryName, bytes] of Object.entries(entries)) {
        actualUncompressed += bytes.byteLength;
        if (actualUncompressed > MAX_BRIDGE_UNCOMPRESSED_BYTES) {
          throw new Error('Archive exceeds safe decompressed size limit');
        }
        textFiles.set(normalizeEntryPath(entryName), strFromU8(bytes));
      }
    } catch (err) {
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      return buildSyncAnalysisFromParsed(
        project,
        'zip_kit',
        sourceLabel,
        null,
        [],
        [],
        [],
        [`Could not unzip the dropped archive${detail}. Make sure it is a valid .zip bundle.`],
      );
    }
  } else {
    for (const f of inputFiles) {
      const lower = f.name.toLowerCase();
      if (!lower.endsWith('.json') && !lower.endsWith('.svg')) continue;
      const content =
        f.text !== undefined
          ? f.text
          : f.bytes
            ? strFromU8(f.bytes)
            : '';
      if (content) {
        textFiles.set(normalizeEntryPath(f.name), content);
      }
    }
  }

  // Case 1: Single Universal Multi-Glyph SVG Sheet
  if (textFiles.size === 1) {
    const [[onlyName, onlyText]] = Array.from(textFiles.entries());
    if (onlyName.toLowerCase().endsWith('.svg')) {
      const sheetParsed = parseUniversalSvgSheet(onlyText, project, basename(onlyName));
      if (sheetParsed.isUniversalSheet) {
        const syntheticManifest: BridgeManifestV1 = {
          schema: BRIDGE_SCHEMA_ID,
          generatedAt: new Date().toISOString(),
          projectId: sheetParsed.projectId ?? project.id,
          projectName: project.metadata.familyName,
          styleName: project.metadata.styleName,
          masterId: sheetParsed.masterId,
          masterLabel: sheetParsed.masterId ?? project.metadata.styleName,
          unitsPerEm: sheetParsed.unitsPerEm ?? project.metrics.unitsPerEm,
          scope: 'custom',
          artboard: computeBridgeArtboardSpec(project.metrics),
          glyphs: [],
        };
        return buildSyncAnalysisFromParsed(
          project,
          'svg_sheet',
          basename(onlyName),
          syntheticManifest,
          sheetParsed.glyphs,
          [],
          sheetParsed.warnings,
          sheetParsed.errors,
        );
      }
    }
  }

  // Case 2: Look for `maharif-bridge.v1.json` AND multi-part `maharif-bridge-partN.v1.json` manifests
  let manifest: BridgeManifestV1 | null = null;
  const warnings: string[] = [];
  const manifestEntries = Array.from(textFiles.entries())
    .filter(([path]) => /^maharif-bridge(?:-part\d+)?\.v1\.json$/i.test(basename(path)))
    .sort(([a], [b]) => basename(a).localeCompare(basename(b), undefined, { numeric: true }));

  for (const [path, content] of manifestEntries) {
    try {
      const parsed = JSON.parse(content) as BridgeManifestV1;
      if (parsed && parsed.schema === BRIDGE_SCHEMA_ID && Array.isArray(parsed.glyphs)) {
        if (!manifest) {
          manifest = {
            ...parsed,
            glyphs: [...parsed.glyphs],
          };
        } else {
          // Merge multi-part manifests, deduplicating by glyphId / productionName
          const existingManifest: BridgeManifestV1 = manifest;
          const byKey = new Map<string, BridgeManifestV1['glyphs'][number]>(
            existingManifest.glyphs.map((g) => [(g.glyphId || g.productionName).toLowerCase(), g]),
          );
          for (const g of parsed.glyphs) {
            const key = (g.glyphId || g.productionName).toLowerCase();
            byKey.set(key, g);
          }
          manifest = {
            ...existingManifest,
            glyphs: Array.from(byKey.values()),
          };
        }
      }
    } catch (err) {
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      warnings.push(
        `${basename(path)} could not be parsed${detail}; falling back to SVG filenames.`,
      );
    }
  }

  const parsedGlyphs: BridgeParsedGlyphImport[] = [];
  const unmatchedFiles: string[] = [];

  // Index SVG files by both relative suffix and basename for flexible matching
  const svgByBasename = new Map<string, { path: string; text: string }>();
  for (const [path, text] of textFiles.entries()) {
    if (!path.toLowerCase().endsWith('.svg')) continue;
    svgByBasename.set(basename(path).toLowerCase(), { path, text });
  }

  if (manifest) {
    if (manifest.unitsPerEm !== project.metrics.unitsPerEm) {
      warnings.push(
        `Bundle UPM (${manifest.unitsPerEm}) differs from current project UPM (${project.metrics.unitsPerEm}).`,
      );
    }

    const usedSvgKeys = new Set<string>();
    const importedGlyphIds = new Set<string>();
    const expectedSpec = computeBridgeArtboardSpec(project.metrics);
    const baselineFromTop = manifest.artboard?.baselineFromTop ?? expectedSpec.baselineFromTop;
    const manifestArtboardHeight = manifest.artboard?.height ?? expectedSpec.height;

    for (const entry of manifest.glyphs) {
      const slot =
        project.glyphs.find(
          (g) =>
            g.id === entry.glyphId ||
            g.productionName.toLowerCase() === entry.productionName.toLowerCase(),
        ) ?? null;
      if (!slot || importedGlyphIds.has(slot.id)) continue;

      const wantedKey = basename(entry.svgFile || `${entry.productionName}.svg`).toLowerCase();
      const safeSlotKey = `${slot.productionName.replace(/[^a-zA-Z0-9._-]/g, '_').toLowerCase()}.svg`;
      const svgMatch =
        svgByBasename.get(wantedKey) ??
        svgByBasename.get(`${slot.productionName.toLowerCase()}.svg`) ??
        svgByBasename.get(safeSlotKey);
      if (!svgMatch) continue;
      usedSvgKeys.add(basename(svgMatch.path).toLowerCase());

      const parsedSvg = parseArtboardSvg1to1(
        svgMatch.text,
        baselineFromTop,
        slot,
        project,
        basename(svgMatch.path),
        true,
        manifestArtboardHeight,
      );
      if (parsedSvg.paths.length === 0) continue;

      const anchors: Anchor[] = (entry.anchors ?? []).map((a, idx) => ({
        id: `bridge_anchor_${slot.id}_${idx}_${a.name}`,
        name: a.name,
        anchorClass: a.anchorClass ?? inferAnchorClassFromName(a.name),
        x: Math.round(a.x),
        y: Math.round(a.y),
      }));

      const aw =
        typeof entry.advanceWidth === 'number' && Number.isFinite(entry.advanceWidth)
          ? Math.round(entry.advanceWidth)
          : null;

      importedGlyphIds.add(slot.id);
      parsedGlyphs.push({
        glyphId: slot.id,
        productionName: slot.productionName,
        normalizedPathData: parsedSvg.paths,
        fillRule: parsedSvg.fillRule,
        boundsInFontUnits: computeFontPathsBounds(parsedSvg.paths),
        advanceWidth: aw,
        anchors,
        warnings: parsedSvg.warnings,
        sourceFilename: basename(svgMatch.path),
        importedHash: computeGlyphGeometryFingerprint(
          parsedSvg.paths,
          aw ?? slot.metrics.advanceWidth,
          anchors,
        ),
      });
    }

    // Attempt filename matching on any leftover SVGs (e.g., extra exported parts)
    for (const [key, item] of svgByBasename.entries()) {
      if (usedSvgKeys.has(key)) continue;
      const fallbackSlot = matchGlyphSlotByName(project, item.path);
      if (fallbackSlot && !importedGlyphIds.has(fallbackSlot.id)) {
        const parsedSvg = parseArtboardSvg1to1(
          item.text,
          baselineFromTop,
          fallbackSlot,
          project,
          basename(item.path),
          false,
          manifestArtboardHeight,
        );
        if (parsedSvg.paths.length > 0) {
          importedGlyphIds.add(fallbackSlot.id);
          parsedGlyphs.push({
            glyphId: fallbackSlot.id,
            productionName: fallbackSlot.productionName,
            normalizedPathData: parsedSvg.paths,
            fillRule: parsedSvg.fillRule,
            boundsInFontUnits: computeFontPathsBounds(parsedSvg.paths),
            advanceWidth: null,
            anchors: [],
            warnings: parsedSvg.warnings,
            sourceFilename: basename(item.path),
            importedHash: computeGlyphGeometryFingerprint(
              parsedSvg.paths,
              fallbackSlot.metrics.advanceWidth,
              fallbackSlot.anchors,
            ),
          });
          continue;
        }
      }
      unmatchedFiles.push(basename(item.path));
    }
  } else {
    sourceKind = 'raw_svgs';
    const expectedSpec = computeBridgeArtboardSpec(project.metrics);
    for (const [, item] of svgByBasename.entries()) {
      const slot = matchGlyphSlotByName(project, item.path);
      if (!slot) {
        unmatchedFiles.push(basename(item.path));
        continue;
      }
      const parsedSvg = parseArtboardSvg1to1(
        item.text,
        expectedSpec.baselineFromTop,
        slot,
        project,
        basename(item.path),
        false,
        expectedSpec.height,
      );
      if (parsedSvg.paths.length === 0) continue;

      parsedGlyphs.push({
        glyphId: slot.id,
        productionName: slot.productionName,
        normalizedPathData: parsedSvg.paths,
        fillRule: parsedSvg.fillRule,
        boundsInFontUnits: computeFontPathsBounds(parsedSvg.paths),
        advanceWidth: null,
        anchors: [],
        warnings: parsedSvg.warnings,
        sourceFilename: basename(item.path),
        importedHash: computeGlyphGeometryFingerprint(
          parsedSvg.paths,
          slot.metrics.advanceWidth,
          slot.anchors,
        ),
      });
    }
  }

  return buildSyncAnalysisFromParsed(
    project,
    sourceKind,
    sourceLabel,
    manifest,
    parsedGlyphs,
    unmatchedFiles,
    warnings,
    [],
  );
}

/**
 * Applies selected Illustrator Bridge sync items non-destructively to either the default
 * project master or a chosen Variable Font master, preserving kerning & untouched glyphs.
 */
export function applyBridgeSyncToProject(
  project: FontProject,
  analysis: BridgeSyncAnalysis,
  options: BridgeSyncApplyOptions,
): { nextProject: FontProject; summary: BridgeSyncApplySummary } {
  const selectedSet = new Set(options.selectedGlyphIds);
  const chosenItems = analysis.items.filter(
    (item) => selectedSet.has(item.glyphId) && item.nextPaths.length > 0,
  );

  const now = new Date().toISOString();
  const vf = project.variableFont;
  const targetMaster =
    vf?.enabled && options.targetMasterId
      ? vf.masters.find((m) => m.id === options.targetMasterId) ?? null
      : null;
  const isNonDefaultMaster = Boolean(targetMaster && !targetMaster.isDefault);

  let newCount = 0;
  let updatedCount = 0;
  let anchorsImportedCount = 0;

  let nextProject: FontProject;

  if (isNonDefaultMaster && targetMaster && vf) {
    const nextMasters = vf.masters.map((master) => {
      if (master.id !== targetMaster.id) return master;
      const nextLayers = { ...master.glyphLayers };

      for (const item of chosenItems) {
        const prevLayer = nextLayers[item.glyphId];
        const baseGlyph = project.glyphs.find((g) => g.id === item.glyphId);
        if (!baseGlyph) continue;

        if (item.status === 'new') newCount += 1;
        else updatedCount += 1;

        const bounds = computeFontPathsBounds(item.nextPaths);
        const aw = options.updateAdvanceWidth
          ? item.nextAdvanceWidth
          : prevLayer?.advanceWidth ?? baseGlyph.metrics.advanceWidth;
        const lsb = bounds ? Math.round(bounds.minX) : prevLayer?.leftSideBearing ?? baseGlyph.metrics.leftSideBearing;
        const nextAnchors =
          options.importAnchors && item.importedAnchors.length > 0
            ? item.importedAnchors
            : prevLayer?.anchors ?? baseGlyph.anchors;

        if (options.importAnchors && item.importedAnchors.length > 0) {
          anchorsImportedCount += item.importedAnchors.length;
        }

        nextLayers[item.glyphId] = {
          glyphId: item.glyphId,
          source: 'manual_override',
          normalizedPathData: item.nextPaths,
          advanceWidth: Math.max(0, Math.round(aw)),
          leftSideBearing: lsb,
          anchors: nextAnchors,
          updatedAt: now,
        };
      }

      return {
        ...master,
        glyphLayers: nextLayers,
      };
    });

    nextProject = {
      ...project,
      variableFont: {
        ...vf,
        masters: nextMasters,
      },
      updatedAt: now,
    };
  } else {
    const itemMap = new Map(chosenItems.map((it) => [it.glyphId, it]));
    const artboardSpec = computeBridgeArtboardSpec(project.metrics);

    const nextGlyphs = project.glyphs.map((glyph) => {
      const item = itemMap.get(glyph.id);
      if (!item) return glyph;

      if (item.status === 'new') newCount += 1;
      else updatedCount += 1;

      const bounds = computeFontPathsBounds(item.nextPaths) ?? {
        minX: 0,
        minY: 0,
        maxX: 0,
        maxY: 0,
        width: 0,
        height: 0,
      };
      const aw =
        glyph.form === 'mark'
          ? 0
          : options.updateAdvanceWidth
            ? Math.max(0, Math.round(item.nextAdvanceWidth))
            : glyph.metrics.advanceWidth;
      const lsb = Math.round(bounds.minX);
      const rsb = glyph.form === 'mark' ? 0 : Math.round(aw - bounds.maxX);

      const nextAnchors =
        options.importAnchors && item.importedAnchors.length > 0
          ? item.importedAnchors
          : glyph.anchors;

      if (options.importAnchors && item.importedAnchors.length > 0) {
        anchorsImportedCount += item.importedAnchors.length;
      }

      const asset: GlyphAsset = {
        id: `bridge_asset_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        originalFilename: item.sourceFilename,
        importedAt: now,
        rawSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${aw || artboardSpec.minWidth} ${artboardSpec.height}">${item.nextPaths
          .map((d) => `<path d="${d}" />`)
          .join('')}</svg>`,
        normalizedPathData: item.nextPaths,
        fillRule: 'nonzero',
        viewBox: {
          x: 0,
          y: 0,
          width: aw || artboardSpec.minWidth,
          height: artboardSpec.height,
        },
        boundsInFontUnits: bounds,
        warnings: item.warnings,
      };

      return {
        ...glyph,
        asset,
        metrics: {
          ...glyph.metrics,
          advanceWidth: aw,
          leftSideBearing: lsb,
          rightSideBearing: rsb,
          offsetX: 0,
          offsetY: 0,
          scaleX: 1,
          scaleY: 1,
        },
        anchors: nextAnchors,
        status: item.warnings.length > 0 ? ('needs_review' as const) : ('ready' as const),
        updatedAt: now,
      };
    });

    nextProject = {
      ...project,
      glyphs: nextGlyphs,
      updatedAt: now,
    };
  }

  let autoFixedCount = 0;
  if (!isNonDefaultMaster && options.runAutoFix && chosenItems.length > 0) {
    const fixed = runBatchAutoFixOnProject(nextProject);
    nextProject = fixed.nextProject;
    autoFixedCount = fixed.report.fixedGlyphCount;
  }

  let siblingsGeneratedCount = 0;
  const explicitRootKeys = Array.isArray(options.regenerateRootKeys)
    ? Array.from(new Set(options.regenerateRootKeys.filter(Boolean)))
    : [];
  if (!isNonDefaultMaster && chosenItems.length > 0) {
    if (explicitRootKeys.length > 0) {
      const sibResult = generateArabicSiblingsFromRoots(nextProject, {
        onlyRootKeys: explicitRootKeys,
        overwriteEmptyOnly: false,
        attachSmartDots: true,
        dotStyle: 'diamond',
      });
      nextProject = sibResult.nextProject;
      siblingsGeneratedCount = sibResult.generatedGlyphIds.length;
    } else if (options.generateArabicSiblings) {
      const sibResult = generateArabicSiblingsFromRoots(nextProject, {
        overwriteEmptyOnly: true,
        attachSmartDots: true,
        dotStyle: 'diamond',
      });
      nextProject = sibResult.nextProject;
      siblingsGeneratedCount = sibResult.generatedGlyphIds.length;
    }
  }

  const targetMasterLabel = targetMaster
    ? targetMaster.nameEn
    : `${project.metadata.styleName || 'Regular'} (Default)`;

  return {
    nextProject,
    summary: {
      appliedCount: chosenItems.length,
      newCount,
      updatedCount,
      anchorsImportedCount,
      siblingsGeneratedCount,
      autoFixedCount,
      targetMasterLabel,
    },
  };
}
