import * as opentypeNamespace from 'opentype.js';
import type { ParsedSubpath } from '../pathGeometry';
import {
  canonicalizeGlyphExportOutlines,
  runCanonicalOutlinePipeline,
} from '../vector/canonicalOutlinePipeline';
import {
  convertPathDataToTrueTypeContours,
  type TrueTypeGlyphInput,
} from '../sfntTableWriters';
import { getExportableGlyphPathData } from '../glyphLayers';
import {
  buildGlyphLookupMap,
  glyphHasResolvedArtwork,
} from '../componentResolver';
import type { FontProject, GlyphDefinition } from '../types';

// Support both ESM namespace default and direct named exports across Vite and tsx/Node
export const opentypeLib: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

export function parseUnicodeCodePoint(unicodeTag: string | null | undefined): number | undefined {
  if (!unicodeTag) return undefined;
  const match = /^U\+([0-9A-Fa-f]{4,6})$/i.exec(unicodeTag.trim());
  if (!match) return undefined;
  const cp = parseInt(match[1], 16);
  return Number.isFinite(cp) && cp > 0 ? cp : undefined;
}

export function sanitizePostScriptToken(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9-]/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 48) : fallback;
}

export function buildNotdefNormalizedPaths(upm: number, ascender: number, descender: number): string[] {
  const w = Math.round(upm * 0.48);
  const pad = Math.round(upm * 0.06);
  const top = Math.round(ascender * 0.85);
  const bottom = Math.round(descender * 0.25);
  const stroke = Math.max(24, Math.round(upm * 0.035));

  // Outer CCW rectangle + Inner CW cutout rectangle (CFF Y-up convention)
  const outer = `M ${pad} ${bottom} L ${w - pad} ${bottom} L ${w - pad} ${top} L ${pad} ${top} Z`;
  const inner = `M ${pad + stroke} ${bottom + stroke} L ${pad + stroke} ${top - stroke} L ${w - pad - stroke} ${top - stroke} L ${w - pad - stroke} ${bottom + stroke} Z`;
  return [outer, inner];
}

export function buildOpenTypePathFromSubpaths(
  subpaths: readonly ParsedSubpath[],
): opentypeNamespace.Path {
  const path = new opentypeLib.Path();
  if (subpaths.length === 0) return path;

  for (const sp of subpaths) {
    let curX = Math.round(sp.startX);
    let curY = Math.round(sp.startY);
    path.moveTo(curX, curY);

    for (const seg of sp.segments) {
      const ex = Math.round(seg.x);
      const ey = Math.round(seg.y);

      if (seg.type === 'L') {
        path.lineTo(ex, ey);
      } else if (seg.type === 'C') {
        path.curveTo(
          Math.round(seg.x1),
          Math.round(seg.y1),
          Math.round(seg.x2),
          Math.round(seg.y2),
          ex,
          ey,
        );
      } else if (seg.type === 'Q') {
        const qx = Math.round(seg.cx);
        const qy = Math.round(seg.cy);
        const cp1x = Math.round(curX + (2 / 3) * (qx - curX));
        const cp1y = Math.round(curY + (2 / 3) * (qy - curY));
        const cp2x = Math.round(ex + (2 / 3) * (qx - ex));
        const cp2y = Math.round(ey + (2 / 3) * (qy - ey));
        path.curveTo(cp1x, cp1y, cp2x, cp2y, ex, ey);
      }

      curX = ex;
      curY = ey;
    }

    if (sp.closed) {
      path.close();
    }
  }

  return path;
}

export function buildOpenTypePathFromNormalizedPaths(
  normalizedPathData: string[],
  metrics: { scaleX: number; scaleY: number; offsetX: number; offsetY: number },
): opentypeNamespace.Path {
  if (normalizedPathData.length === 0) return new opentypeLib.Path();
  const canonical = runCanonicalOutlinePipeline(normalizedPathData, {
    fillRule: 'nonzero',
    convertEvenOddToNonZero: true,
    sanitizeGeometry: true,
    windingMode: 'full',
    targetWinding: 'cff',
    transform: metrics,
    coordinatePrecision: 'integer',
  });
  return buildOpenTypePathFromSubpaths(canonical.subpaths);
}

/**
 * Resolves export-ready `nonzero` normalized path strings from a glyph's asset and/or
 * linked components via the unified canonical outline pipeline without mutating `glyph.asset`.
 *
 * NOTE: When `glyphsById` is supplied and the glyph has linked components, the returned paths
 * are already transformed into Y-up font units (`slot.metrics` already baked into own contours).
 */
export function resolveExportNormalizedPathsForGlyph(
  slot: GlyphDefinition,
  removeOverlapsOnExport: boolean,
  glyphsById?: ReadonlyMap<string, GlyphDefinition>,
): string[] {
  return canonicalizeGlyphExportOutlines(slot, {
    removeOverlapsOnExport,
    glyphsById,
    targetWinding: 'cff',
    coordinatePrecision: 'float',
    applyMetricsTransform: false,
  }).paths;
}

/**
 * Converts a GlyphDefinition's Y-up normalized SVG paths + glyph transform metrics
 * into an opentype.js Path using sanitized CFF cubic Bezier segments and aligned winding.
 */
export function buildOpenTypePathFromGlyph(glyph: GlyphDefinition): opentypeNamespace.Path {
  const exportablePaths = getExportableGlyphPathData(glyph);
  if (exportablePaths.length === 0) {
    return new opentypeLib.Path();
  }
  return buildOpenTypePathFromNormalizedPaths(exportablePaths, glyph.metrics);
}

export interface PreparedCompiledGlyphs {
  exportedSlots: GlyphDefinition[];
  otGlyphs: opentypeNamespace.Glyph[];
  ttfGlyphInputs: TrueTypeGlyphInput[];
  glyphIndexByName: Map<string, number>;
  exportedEntries: Array<{ glyphId: number; glyph: GlyphDefinition }>;
  nominalByBaseChar: Map<string, GlyphDefinition>;
  nominalByUnicode: Map<string, GlyphDefinition>;
  glyphsById: ReadonlyMap<string, GlyphDefinition>;
  seenCodePoints: Set<number>;
  outlinedCount: number;
  cmapCount: number;
}

export function prepareCompiledGlyphs(
  project: FontProject,
  params: {
    upm: number;
    ascender: number;
    descender: number;
    includeEmptySlots: boolean;
    removeOverlapsOnExport: boolean;
    skipOutlinePaths: boolean;
    needsTrueTypeContours: boolean;
  },
): PreparedCompiledGlyphs {
  const {
    upm,
    ascender,
    descender,
    includeEmptySlots,
    removeOverlapsOnExport,
    skipOutlinePaths,
    needsTrueTypeContours,
  } = params;
  const m = project.metrics;

  const nominalByBaseChar = new Map<string, GlyphDefinition>();
  const nominalByUnicode = new Map<string, GlyphDefinition>();
  for (const g of project.glyphs) {
    if (g.unicode !== null) {
      nominalByUnicode.set(g.unicode, g);
      if (g.baseChar) nominalByBaseChar.set(g.baseChar, g);
    }
  }

  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const slotByProductionName = new Map<string, GlyphDefinition>();
  for (const g of project.glyphs) {
    slotByProductionName.set(g.productionName, g);
  }

  // Always include outlined/composite glyphs, `space`, and GSUB source/context glyphs
  const includedIds = new Set<string>();
  for (const g of project.glyphs) {
    const hasArtwork = glyphHasResolvedArtwork(g, glyphsById);
    if (includeEmptySlots || hasArtwork || g.productionName === 'space') {
      includedIds.add(g.id);
    }
    if (hasArtwork) {
      if (g.baseUnicode && nominalByUnicode.has(g.baseUnicode)) {
        includedIds.add(nominalByUnicode.get(g.baseUnicode)!.id);
      }
      if (g.ligatureComponents) {
        for (const comp of g.ligatureComponents) {
          const compGlyph = nominalByUnicode.get(comp);
          if (compGlyph) includedIds.add(compGlyph.id);
        }
      }
    }
  }

  // Ensure glyphs referenced by active custom ligatures & contextual rules (plus their nominal
  // base Unicode glyphs so `cmap` can reach positional forms) are included when artwork exists
  const includeSlotWithNominalBase = (slot: GlyphDefinition | undefined) => {
    if (!slot) return;
    includedIds.add(slot.id);
    if (slot.baseUnicode && nominalByUnicode.has(slot.baseUnicode)) {
      includedIds.add(nominalByUnicode.get(slot.baseUnicode)!.id);
    } else if (slot.baseChar && nominalByBaseChar.has(slot.baseChar)) {
      includedIds.add(nominalByBaseChar.get(slot.baseChar)!.id);
    }
  };
  for (const lig of project.shapingConfig.customLigatures ?? []) {
    if (!lig.enabled) continue;
    const repl = slotByProductionName.get(lig.replacementGlyphName);
    if (repl && (includeEmptySlots || glyphHasResolvedArtwork(repl, glyphsById))) {
      includedIds.add(repl.id);
      for (const compName of lig.components) {
        includeSlotWithNominalBase(slotByProductionName.get(compName));
      }
    }
  }
  for (const ctx of project.shapingConfig.contextualRules ?? []) {
    if (!ctx.enabled) continue;
    const repl = slotByProductionName.get(ctx.replacementGlyphName);
    if (repl && (includeEmptySlots || glyphHasResolvedArtwork(repl, glyphsById))) {
      includedIds.add(repl.id);
      for (const name of [...ctx.backtrack, ctx.targetGlyphName, ...ctx.lookahead]) {
        includeSlotWithNominalBase(slotByProductionName.get(name));
      }
    }
  }

  const exportedSlots = project.glyphs.filter((g) => includedIds.has(g.id));
  const otGlyphs: opentypeNamespace.Glyph[] = [];
  const ttfGlyphInputs: TrueTypeGlyphInput[] = [];
  const glyphIndexByName = new Map<string, number>();
  const exportedEntries: Array<{ glyphId: number; glyph: GlyphDefinition }> = [];

  // Index 0: .notdef
  const notdefAdvance = Math.max(250, Math.round(m.defaultAdvanceWidth * 0.6));
  const notdefPaths = buildNotdefNormalizedPaths(upm, ascender, descender);
  const notdefPath = buildOpenTypePathFromNormalizedPaths(notdefPaths, {
    scaleX: 1,
    scaleY: 1,
    offsetX: 0,
    offsetY: 0,
  });
  const notdefBbox = notdefPath.commands.length > 0 ? notdefPath.getBoundingBox() : null;
  const notdefLsb =
    notdefBbox && Number.isFinite(notdefBbox.x1) ? Math.round(notdefBbox.x1) : 0;
  otGlyphs.push(
    new opentypeLib.Glyph({
      name: '.notdef',
      advanceWidth: notdefAdvance,
      leftSideBearing: notdefLsb,
      path: notdefPath,
    }),
  );
  ttfGlyphInputs.push({
    name: '.notdef',
    advanceWidth: notdefAdvance,
    contours: convertPathDataToTrueTypeContours(notdefPaths, {
      scaleX: 1,
      scaleY: 1,
      offsetX: 0,
      offsetY: 0,
    }),
  });
  glyphIndexByName.set('.notdef', 0);

  // Ensure space (U+0020) exists
  const hasSpace = exportedSlots.some(
    (g) => g.productionName === 'space' || g.unicode === 'U+0020',
  );
  if (!hasSpace) {
    const spaceAdv = Math.max(200, Math.round(m.defaultAdvanceWidth * 0.45));
    otGlyphs.push(
      new opentypeLib.Glyph({
        name: 'space',
        unicode: 0x0020,
        advanceWidth: spaceAdv,
        path: new opentypeLib.Path(),
      }),
    );
    ttfGlyphInputs.push({ name: 'space', advanceWidth: spaceAdv, contours: [] });
    glyphIndexByName.set('space', otGlyphs.length - 1);
  }

  const seenCodePoints = new Set<number>(hasSpace ? [] : [0x0020]);
  let outlinedCount = 0;
  let cmapCount = hasSpace ? 0 : 1;

  for (const slot of exportedSlots) {
    const rawCp = parseUnicodeCodePoint(slot.unicode);
    let unicode: number | undefined;
    if (rawCp !== undefined && !seenCodePoints.has(rawCp)) {
      seenCodePoints.add(rawCp);
      unicode = rawCp;
      cmapCount += 1;
    }

    const hasArtwork = glyphHasResolvedArtwork(slot, glyphsById);
    if (hasArtwork) {
      outlinedCount += 1;
    }

    let path: opentypeNamespace.Path;
    let ttfContours: ReturnType<typeof convertPathDataToTrueTypeContours> = [];
    let hasOverlap = false;

    if (skipOutlinePaths) {
      path = new opentypeLib.Path();
    } else {
      const canonical = canonicalizeGlyphExportOutlines(slot, {
        removeOverlapsOnExport,
        glyphsById,
        targetWinding: 'cff',
        coordinatePrecision: 'integer',
        applyMetricsTransform: true,
      });
      path =
        canonical.subpaths.length > 0
          ? buildOpenTypePathFromSubpaths(canonical.subpaths)
          : new opentypeLib.Path();
      if (needsTrueTypeContours && canonical.paths.length > 0) {
        ttfContours = convertPathDataToTrueTypeContours(
          canonical.paths,
          { scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0 },
          1.0,
          { alreadyCanonicalized: true },
        );
      }
      hasOverlap = canonical.report.hasOverlapOrSelfIntersection;
    }

    const advanceWidth = Math.max(0, Math.round(slot.metrics.advanceWidth));
    const pathBbox = path.commands.length > 0 ? path.getBoundingBox() : null;
    const leftSideBearing =
      pathBbox && Number.isFinite(pathBbox.x1) ? Math.round(pathBbox.x1) : 0;
    const gid = otGlyphs.length;
    otGlyphs.push(
      new opentypeLib.Glyph({
        name: slot.productionName,
        unicode,
        advanceWidth,
        leftSideBearing,
        path,
      }),
    );
    if (needsTrueTypeContours) {
      ttfGlyphInputs.push({
        name: slot.productionName,
        advanceWidth,
        contours: ttfContours,
        hasOverlap,
      });
    }
    glyphIndexByName.set(slot.productionName, gid);
    exportedEntries.push({ glyphId: gid, glyph: slot });
  }

  return {
    exportedSlots,
    otGlyphs,
    ttfGlyphInputs,
    glyphIndexByName,
    exportedEntries,
    nominalByBaseChar,
    nominalByUnicode,
    glyphsById,
    seenCodePoints,
    outlinedCount,
    cmapCount,
  };
}
