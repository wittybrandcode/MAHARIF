import {
  buildGlyphLookupMap,
  computePathDataBounds,
  glyphHasResolvedArtwork,
} from '../componentResolver';
import {
  compileLocalFont,
  compileLocalFontAsync,
  type LocalFontCompileOptions,
  type LocalFontCompileResult,
} from '../localFontCompiler';
import type { TtfContourPoint } from '../sfnt/ttfOutlineWriter';
import type { Anchor, FontMetrics, FontProject, GlyphAsset, KerningPair } from '../types';
import { resolveMasterGlyphOutline } from './spineMasterGenerator';
import { getDefaultMaster, normalizeLocationForAxes } from './variableDesignSpace';
import {
  buildMasterVariationRegions,
  interpolateTtfContoursAtLocation,
  interpolateValuesAtLocation,
  resolveGlyphMasterVariations,
  solveMasterDeltas,
} from './variationMath';
import type { NamedVariationInstance } from './variableTypes';

export interface StaticInstanceOptions {
  /** Override style name (e.g. "SemiBold" or "Expanded"). */
  styleName?: string;
  /** Optional named instance metadata for exact naming & weightClass. */
  instance?: Pick<NamedVariationInstance, 'nameEn' | 'postScriptSuffix' | 'weightClass'>;
  /** Synchronized quadratic tolerance in font units (default 1.0). */
  quadTolerance?: number;
}

export interface StaticInstanceCompileOptions
  extends StaticInstanceOptions,
    LocalFontCompileOptions {}

function sanitizePostScriptToken(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9-]/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 48) : fallback;
}

/**
 * Converts a closed TrueType contour (on-curve & off-curve quadratic points, handling
 * implicit midpoints and leading off-curve points per OpenType spec) to an SVG path string.
 */
export function ttfContoursToSvgPaths(
  contours: readonly (readonly TtfContourPoint[])[],
): string[] {
  const paths: string[] = [];

  for (const contour of contours) {
    const n = contour.length;
    if (n < 2) continue;

    // Determine exact start on-curve point (implicit midpoint if first & last are off-curve)
    let startX: number;
    let startY: number;
    let startIdx: number;

    const first = contour[0];
    const last = contour[n - 1];
    if (first.onCurve) {
      startX = first.x;
      startY = first.y;
      startIdx = 1;
    } else if (last.onCurve) {
      startX = last.x;
      startY = last.y;
      startIdx = 0;
    } else {
      startX = (last.x + first.x) * 0.5;
      startY = (last.y + first.y) * 0.5;
      startIdx = 0;
    }

    const fmt = (v: number) => `${Math.round(v * 100) / 100}`;
    const cmds: string[] = [`M ${fmt(startX)} ${fmt(startY)}`];

    let i = startIdx;
    const count = first.onCurve ? n - 1 : last.onCurve ? n - 1 : n;
    let processed = 0;

    while (processed < count) {
      const pt = contour[i % n];
      if (pt.onCurve) {
        cmds.push(`L ${fmt(pt.x)} ${fmt(pt.y)}`);
        i += 1;
        processed += 1;
      } else {
        const nextPt = contour[(i + 1) % n];
        if (nextPt.onCurve) {
          cmds.push(`Q ${fmt(pt.x)} ${fmt(pt.y)} ${fmt(nextPt.x)} ${fmt(nextPt.y)}`);
          i += 2;
          processed += 2;
        } else {
          const midX = (pt.x + nextPt.x) * 0.5;
          const midY = (pt.y + nextPt.y) * 0.5;
          cmds.push(`Q ${fmt(pt.x)} ${fmt(pt.y)} ${fmt(midX)} ${fmt(midY)}`);
          i += 1;
          processed += 1;
        }
      }
    }

    cmds.push('Z');
    paths.push(cmds.join(' '));
  }

  return paths;
}

/**
 * Formats a concise human-readable style label from axis coordinates when no Named Instance
 * label is supplied (e.g. `wght 600 · wdth 115`).
 */
export function buildStyleNameFromCoords(
  coords: Record<string, number>,
  axes: readonly { tag: string; defaultValue: number }[],
): string {
  const nonDefault = axes
    .filter((a) => Math.abs((coords[a.tag] ?? a.defaultValue) - a.defaultValue) > 1e-3)
    .map((a) => `${a.tag}${Math.round(coords[a.tag] ?? a.defaultValue)}`);
  return nonDefault.length > 0 ? nonDefault.join('-') : 'Regular';
}

/**
 * Interpolates a Variable FontProject into a standalone transient static FontProject
 * at arbitrary DesignSpace coordinates WITHOUT mutating the source project.
 */
export function instantiateStaticProjectAtCoords(
  project: FontProject,
  coordinates: Record<string, number>,
  options: StaticInstanceOptions = {},
): FontProject {
  const vf = project.variableFont;
  if (!vf || vf.axes.length === 0 || vf.masters.length === 0) {
    throw new Error('Project does not have an active Variable Font configuration.');
  }
  const defaultMaster = getDefaultMaster(vf);
  if (!defaultMaster) {
    throw new Error('Variable Font configuration has no default master.');
  }

  const clampedCoords = normalizeLocationForAxes(coordinates, vf.axes);
  const { axes, masters } = vf;
  const regions = buildMasterVariationRegions(axes, masters);

  const locsByMaster: Record<string, Record<string, number>> = {};
  for (const m of masters) {
    locsByMaster[m.id] = m.location;
  }

  // Interpolate global FontMetrics
  const metricVecDef = [
    project.metrics.ascender,
    project.metrics.descender,
    project.metrics.xHeight,
    project.metrics.capHeight,
    project.metrics.arabicBodyHeight,
    project.metrics.defaultAdvanceWidth,
  ];
  const metricVecByMaster: Record<string, number[]> = {};
  for (const m of masters) {
    metricVecByMaster[m.id] = [
      m.metrics.ascender,
      m.metrics.descender,
      m.metrics.xHeight,
      m.metrics.capHeight,
      m.metrics.arabicBodyHeight,
      m.metrics.defaultAdvanceWidth,
    ];
  }
  const metricDeltas = solveMasterDeltas(metricVecDef, metricVecByMaster, regions, axes, locsByMaster);
  const interpMetricsVec = interpolateValuesAtLocation(
    metricVecDef,
    metricDeltas,
    regions,
    axes,
    clampedCoords,
  );
  const nextMetrics: FontMetrics = {
    ...project.metrics,
    ascender: Math.round(interpMetricsVec[0]),
    descender: Math.round(interpMetricsVec[1]),
    xHeight: Math.round(interpMetricsVec[2]),
    capHeight: Math.round(interpMetricsVec[3]),
    arabicBodyHeight: Math.max(50, Math.round(interpMetricsVec[4])),
    defaultAdvanceWidth: Math.max(100, Math.round(interpMetricsVec[5])),
  };

  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const quadTolerance = options.quadTolerance ?? 1.0;

  const nextGlyphs = project.glyphs.map((glyph) => {
    const hasArtwork = glyphHasResolvedArtwork(glyph, glyphsById) && glyph.productionName !== 'space';

    // Resolve per-master outlines & anchors
    const perMasterResolved = masters.map((m) => ({
      master: m,
      resolved: resolveMasterGlyphOutline(project, m, glyph, glyphsById),
    }));
    const defaultResolved =
      perMasterResolved.find((r) => r.master.isDefault)?.resolved ?? perMasterResolved[0].resolved;

    // Interpolate advanceWidth & LSB
    const advByMaster: Record<string, number[]> = {};
    const lsbByMaster: Record<string, number[]> = {};
    for (const entry of perMasterResolved) {
      advByMaster[entry.master.id] = [entry.resolved.advanceWidth];
      lsbByMaster[entry.master.id] = [entry.resolved.leftSideBearing];
    }
    const advDeltas = solveMasterDeltas(
      [defaultResolved.advanceWidth],
      advByMaster,
      regions,
      axes,
      locsByMaster,
    );
    const lsbDeltas = solveMasterDeltas(
      [defaultResolved.leftSideBearing],
      lsbByMaster,
      regions,
      axes,
      locsByMaster,
    );
    const interpAdv =
      glyph.form === 'mark'
        ? 0
        : Math.max(
            0,
            Math.round(
              interpolateValuesAtLocation(
                [defaultResolved.advanceWidth],
                advDeltas,
                regions,
                axes,
                clampedCoords,
              )[0] ?? defaultResolved.advanceWidth,
            ),
          );
    let interpLsb = Math.round(
      interpolateValuesAtLocation(
        [defaultResolved.leftSideBearing],
        lsbDeltas,
        regions,
        axes,
        clampedCoords,
      )[0] ?? defaultResolved.leftSideBearing,
    );

    // Interpolate anchors matched by `id` (fallback to index match)
    const nextAnchors: Anchor[] = defaultResolved.anchors.map((defAnchor, idx) => {
      const xsByMaster: Record<string, number[]> = {};
      const ysByMaster: Record<string, number[]> = {};
      for (const entry of perMasterResolved) {
        const matched =
          entry.resolved.anchors.find((a) => a.id === defAnchor.id) ??
          entry.resolved.anchors[idx] ??
          defAnchor;
        xsByMaster[entry.master.id] = [matched.x];
        ysByMaster[entry.master.id] = [matched.y];
      }
      const dx = solveMasterDeltas([defAnchor.x], xsByMaster, regions, axes, locsByMaster);
      const dy = solveMasterDeltas([defAnchor.y], ysByMaster, regions, axes, locsByMaster);
      return {
        ...defAnchor,
        x: Math.round(interpolateValuesAtLocation([defAnchor.x], dx, regions, axes, clampedCoords)[0]),
        y: Math.round(interpolateValuesAtLocation([defAnchor.y], dy, regions, axes, clampedCoords)[0]),
      };
    });

    if (!hasArtwork) {
      return {
        ...glyph,
        metrics: {
          ...glyph.metrics,
          advanceWidth: interpAdv,
          leftSideBearing: interpLsb,
          rightSideBearing: interpAdv - interpLsb,
        },
        anchors: nextAnchors,
      };
    }

    const variation = resolveGlyphMasterVariations(
      axes,
      perMasterResolved.map(({ master, resolved }) => ({
        masterId: master.id,
        location: master.location,
        isDefault: master.isDefault,
        normalizedPathData: resolved.normalizedPathData,
        advanceWidth: resolved.advanceWidth,
        leftSideBearing: resolved.leftSideBearing,
      })),
      { quad: { tolerance: quadTolerance } },
    );

    const interpContours = interpolateTtfContoursAtLocation(
      variation.defaultContours,
      variation.deltaXByRegion,
      variation.deltaYByRegion,
      variation.regions,
      axes,
      clampedCoords,
      true,
    );
    const svgPaths = ttfContoursToSvgPaths(interpContours);
    const bounds = computePathDataBounds(svgPaths);
    if (bounds) {
      interpLsb = Math.round(bounds.minX);
    }
    const interpRsb = bounds ? Math.round(interpAdv - bounds.maxX) : interpAdv - interpLsb;

    const now = new Date().toISOString();
    const bakedAsset: GlyphAsset = {
      id: glyph.asset?.id ?? `asset_static_${glyph.id}`,
      originalFilename: glyph.asset?.originalFilename ?? `${glyph.productionName}.svg`,
      importedAt: glyph.asset?.importedAt ?? now,
      rawSvg: '',
      normalizedPathData: svgPaths,
      fillRule: 'nonzero',
      viewBox: {
        x: bounds ? Math.floor(bounds.minX) : 0,
        y: bounds ? Math.floor(bounds.minY) : 0,
        width: bounds ? Math.max(1, Math.ceil(bounds.width)) : project.metrics.unitsPerEm,
        height: bounds ? Math.max(1, Math.ceil(bounds.height)) : project.metrics.unitsPerEm,
      },
      boundsInFontUnits: bounds ?? {
        minX: 0,
        minY: 0,
        maxX: interpAdv,
        maxY: nextMetrics.arabicBodyHeight,
        width: interpAdv,
        height: nextMetrics.arabicBodyHeight,
      },
      warnings: [],
      liveSpines: [],
    };

    return {
      ...glyph,
      asset: bakedAsset,
      components: [],
      metrics: {
        ...glyph.metrics,
        advanceWidth: interpAdv,
        leftSideBearing: interpLsb,
        rightSideBearing: interpRsb,
        offsetX: 0,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
      },
      anchors: nextAnchors,
    };
  });

  // Interpolate kerning pairs when master kerningDeltas exist
  const hasAnyKernDeltas = masters.some(
    (m) => m.kerningDeltas && Object.keys(m.kerningDeltas).length > 0,
  );
  const nextKerningPairs: KerningPair[] = hasAnyKernDeltas
    ? project.kerningPairs.map((pair) => {
        const key = `${pair.rightGlyph}|${pair.leftGlyph}`;
        const valuesByMaster: Record<string, number[]> = {};
        for (const m of masters) {
          valuesByMaster[m.id] = [pair.value + (m.kerningDeltas?.[key] ?? 0)];
        }
        const deltas = solveMasterDeltas([pair.value], valuesByMaster, regions, axes, locsByMaster);
        const nextVal = Math.round(
          interpolateValuesAtLocation([pair.value], deltas, regions, axes, clampedCoords)[0] ??
            pair.value,
        );
        return { ...pair, value: nextVal };
      })
    : project.kerningPairs.map((p) => ({ ...p }));

  const styleName =
    options.styleName?.trim() ||
    options.instance?.nameEn?.trim() ||
    buildStyleNameFromCoords(clampedCoords, axes);
  return {
    ...project,
    metadata: {
      ...project.metadata,
      styleName: sanitizePostScriptToken(
        options.instance?.postScriptSuffix || styleName,
        styleName,
      ),
    },
    metrics: nextMetrics,
    glyphs: nextGlyphs,
    kerningPairs: nextKerningPairs,
    variableFont: undefined,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Synchronously compiles a standalone static OpenType binary (`otf` / `ttf` / `woff`)
 * interpolated at the requested DesignSpace coordinates.
 */
export function compileStaticInstance(
  project: FontProject,
  coordinates: Record<string, number>,
  options: StaticInstanceCompileOptions = {},
): LocalFontCompileResult {
  const staticProject = instantiateStaticProjectAtCoords(project, coordinates, options);
  return compileLocalFont(staticProject, {
    ...options,
    // Outlines are already synchronized/interpolated from Variable masters
    removeOverlapsOnExport: options.removeOverlapsOnExport ?? false,
  });
}

/**
 * Asynchronously compiles a standalone static OpenType binary (`otf` / `ttf` / `woff` / `woff2`)
 * interpolated at the requested DesignSpace coordinates.
 */
export async function compileStaticInstanceAsync(
  project: FontProject,
  coordinates: Record<string, number>,
  options: StaticInstanceCompileOptions = {},
): Promise<LocalFontCompileResult> {
  const staticProject = instantiateStaticProjectAtCoords(project, coordinates, options);
  return compileLocalFontAsync(staticProject, {
    ...options,
    removeOverlapsOnExport: options.removeOverlapsOnExport ?? false,
  });
}
