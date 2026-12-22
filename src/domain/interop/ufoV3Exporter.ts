/**
 * Pure UFO v3 (.ufo.zip) Exporter for MAHARIF Font Studio.
 *
 * Emits a compliant Unified Font Object v3 directory packaged as a ZIP:
 * - metainfo.plist, fontinfo.plist, groups.plist, kerning.plist
 * - features.fea, layercontents.plist, lib.plist
 * - glyphs/contents.plist + glyphs/*.glif (GLIF Format 2)
 */

import { strToU8, zipSync, type Zippable } from 'fflate';
import { buildGlyphLookupMap } from '../componentResolver';
import { generateCompiledFeaSource } from '../shaping/customFeaTemplates';
import type {
  FontEmbeddingPermission,
  FontProject,
  GlyphDefinition,
  KerningClass,
  KerningPair,
} from '../types';
import { encodeGlif, glyphNameToUfoFilename } from './glifCodec';
import { encodePlist, type PlistDict } from './plistCodec';

export const UFO_FORMAT_VERSION = 3;
export const UFO_CREATOR_ID = 'com.maharif.studio';

export interface UfoExportResult {
  bytes: Uint8Array;
  filename: string;
  ufoFolderName: string;
  glyphCount: number;
  kerningPairCount: number;
  kerningClassCount: number;
  entryCount: number;
}

export function sanitizeUfoSlug(raw: string, fallback: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 64) : fallback;
}

function inferWeightClassFromStyle(styleName: string): number {
  const s = styleName.toLowerCase();
  if (s.includes('thin') || s.includes('hairline')) return 100;
  if (s.includes('extralight') || s.includes('ultralight')) return 200;
  if (s.includes('light')) return 300;
  if (s.includes('medium')) return 500;
  if (s.includes('semibold') || s.includes('demibold')) return 600;
  if (s.includes('extrabold') || s.includes('ultrabold')) return 800;
  if (s.includes('black') || s.includes('heavy')) return 900;
  if (s.includes('bold')) return 700;
  return 400;
}

function parseVersionParts(version: string): { major: number; minor: number } {
  const cleaned = version.trim().replace(/^v/i, '');
  const match = /^(\d+)(?:\.(\d+))?/.exec(cleaned);
  if (!match) return { major: 1, minor: 0 };
  const major = Number.parseInt(match[1], 10);
  const minor = match[2] ? Number.parseInt(match[2], 10) : 0;
  return {
    major: Number.isFinite(major) ? Math.max(0, major) : 1,
    minor: Number.isFinite(minor) ? Math.max(0, minor) : 0,
  };
}

function embeddingPermissionToOs2TypeBits(perm?: FontEmbeddingPermission): number[] {
  switch (perm) {
    case 'restricted':
      return [1];
    case 'preview_print':
      return [2];
    case 'editable':
      return [3];
    case 'installable':
    default:
      return [];
  }
}

function buildFontInfoDict(project: FontProject): PlistDict {
  const m = project.metadata;
  const metrics = project.metrics;
  const { major, minor } = parseVersionParts(m.version);
  const weightClass =
    typeof m.weightClassOverride === 'number' && Number.isFinite(m.weightClassOverride)
      ? Math.round(m.weightClassOverride)
      : inferWeightClassFromStyle(m.styleName);

  const info: PlistDict = {
    familyName: m.familyName || 'Untitled',
    styleName: m.styleName || 'Regular',
    unitsPerEm: metrics.unitsPerEm,
    ascender: Math.round(metrics.ascender),
    descender: Math.round(metrics.descender),
    capHeight: Math.round(metrics.capHeight),
    xHeight: Math.round(metrics.xHeight),
    versionMajor: major,
    versionMinor: minor,
    italicAngle: typeof m.italicAngle === 'number' && Number.isFinite(m.italicAngle) ? m.italicAngle : 0,
    openTypeOS2WeightClass: weightClass,
    openTypeOS2WidthClass: m.widthClass ?? 5,
    openTypeOS2Type: embeddingPermissionToOs2TypeBits(m.embeddingPermission),
    postscriptUnderlinePosition:
      typeof m.underlinePosition === 'number' && Number.isFinite(m.underlinePosition)
        ? Math.round(m.underlinePosition)
        : -100,
    postscriptUnderlineThickness:
      typeof m.underlineThickness === 'number' && Number.isFinite(m.underlineThickness)
        ? Math.round(m.underlineThickness)
        : 50,
  };

  if (m.copyright.trim()) info.copyright = m.copyright.trim();
  if (m.trademark?.trim()) info.trademark = m.trademark.trim();
  if (m.foundry.trim()) info.openTypeNameManufacturer = m.foundry.trim();
  if (m.manufacturerUrl?.trim()) info.openTypeNameManufacturerURL = m.manufacturerUrl.trim();
  if (m.designer.trim()) info.openTypeNameDesigner = m.designer.trim();
  if (m.designerUrl?.trim()) info.openTypeNameDesignerURL = m.designerUrl.trim();
  if (m.license.trim()) info.openTypeNameLicense = m.license.trim();
  if (m.licenseUrl?.trim()) info.openTypeNameLicenseURL = m.licenseUrl.trim();
  if (m.description.trim()) {
    info.openTypeNameDescription = m.description.trim();
    info.note = m.description.trim();
  }
  if (m.preferredFamily?.trim()) info.openTypeNamePreferredFamilyName = m.preferredFamily.trim();
  if (m.preferredSubfamily?.trim()) info.openTypeNamePreferredSubfamilyName = m.preferredSubfamily.trim();
  if (m.sampleText?.trim()) info.openTypeNameSampleText = m.sampleText.trim();
  if (m.vendorId?.trim()) {
    info.openTypeOS2VendorID = m.vendorId.trim().slice(0, 4).padEnd(4, ' ');
  }

  return info;
}

function buildGroupsAndKerningPlists(
  kerningClasses: KerningClass[],
  kerningPairs: KerningPair[],
): { groups: PlistDict; kerning: PlistDict } {
  const groups: PlistDict = {};
  const classNameSet = new Set<string>();

  for (const cls of kerningClasses) {
    const cleanName = cls.name.trim().replace(/^@+/, '');
    if (!cleanName || cls.members.length === 0) continue;
    classNameSet.add(cleanName);
    const members = Array.from(new Set(cls.members.filter((m) => m.trim().length > 0)));
    if (members.length === 0) continue;
    groups[`public.kern1.${cleanName}`] = members;
    groups[`public.kern2.${cleanName}`] = members;
  }

  const kerning: PlistDict = {};
  for (const pair of kerningPairs) {
    const value = Math.round(pair.value);
    if (!Number.isFinite(value) || value === 0) continue;

    const firstKey = pair.rightGlyph.startsWith('@')
      ? `public.kern1.${pair.rightGlyph.slice(1)}`
      : pair.rightGlyph;
    const secondKey = pair.leftGlyph.startsWith('@')
      ? `public.kern2.${pair.leftGlyph.slice(1)}`
      : pair.leftGlyph;

    if (!firstKey || !secondKey) continue;
    if (pair.rightGlyph.startsWith('@') && !classNameSet.has(pair.rightGlyph.slice(1))) {
      groups[firstKey] = [];
    }
    if (pair.leftGlyph.startsWith('@') && !classNameSet.has(pair.leftGlyph.slice(1))) {
      groups[secondKey] = [];
    }

    const existing = kerning[firstKey];
    const subDict: PlistDict =
      existing && typeof existing === 'object' && !Array.isArray(existing) && !(existing instanceof Uint8Array)
        ? existing
        : {};
    subDict[secondKey] = value;
    kerning[firstKey] = subDict;
  }

  return { groups, kerning };
}

/**
 * Exports a `FontProject` into a standard UFO v3 `.ufo.zip` archive.
 */
export function exportProjectToUfoZip(project: FontProject): UfoExportResult {
  const familySlug = sanitizeUfoSlug(project.metadata.familyName, 'maharif-font');
  const styleSlug = sanitizeUfoSlug(project.metadata.styleName, 'Regular');
  const ufoFolderName = `${familySlug}-${styleSlug}.ufo`;
  const filename = `${ufoFolderName}.zip`;
  const prefix = `${ufoFolderName}/`;

  const glyphsById = buildGlyphLookupMap(project.glyphs);

  const exportIds = new Set<string>();
  const addWithDependencies = (g: GlyphDefinition) => {
    if (exportIds.has(g.id)) return;
    exportIds.add(g.id);
    for (const comp of g.components ?? []) {
      const src = glyphsById.get(comp.sourceGlyphId);
      if (src) addWithDependencies(src);
    }
  };

  for (const glyph of project.glyphs) {
    const hasOutlines = Boolean(glyph.asset && glyph.asset.normalizedPathData.length > 0);
    const hasComponents = Boolean(glyph.components && glyph.components.length > 0);
    const isWhitespace =
      glyph.productionName === 'space' ||
      glyph.productionName === 'uni00A0' ||
      glyph.productionName === 'nbspace' ||
      glyph.unicode === 'U+0020';
    if (hasOutlines || hasComponents || isWhitespace) {
      addWithDependencies(glyph);
    }
  }

  const exportedGlyphs = project.glyphs.filter((g) => exportIds.has(g.id));
  const files: Zippable = {};

  files[`${prefix}metainfo.plist`] = strToU8(
    encodePlist({
      creator: UFO_CREATOR_ID,
      formatVersion: UFO_FORMAT_VERSION,
      formatVersionMinor: 0,
    }),
  );
  files[`${prefix}fontinfo.plist`] = strToU8(encodePlist(buildFontInfoDict(project)));

  const { groups, kerning } = buildGroupsAndKerningPlists(
    project.kerningClasses ?? [],
    project.kerningPairs,
  );
  files[`${prefix}groups.plist`] = strToU8(encodePlist(groups));
  files[`${prefix}kerning.plist`] = strToU8(encodePlist(kerning));
  files[`${prefix}features.fea`] = strToU8(generateCompiledFeaSource(project));
  files[`${prefix}layercontents.plist`] = strToU8(encodePlist([['public.default', 'glyphs']]));

  const contentsDict: PlistDict = {};
  const usedFilenames = new Set<string>();
  const glyphOrder: string[] = [];

  for (const glyph of exportedGlyphs) {
    const glifFilename = glyphNameToUfoFilename(glyph.productionName, usedFilenames);
    contentsDict[glyph.productionName] = glifFilename;
    glyphOrder.push(glyph.productionName);
    files[`${prefix}glyphs/${glifFilename}`] = strToU8(encodeGlif(glyph, glyphsById));
  }

  files[`${prefix}glyphs/contents.plist`] = strToU8(encodePlist(contentsDict));
  files[`${prefix}lib.plist`] = strToU8(encodePlist({ 'public.glyphOrder': glyphOrder }));

  const bytes = zipSync(files, { level: 6 });

  return {
    bytes,
    filename,
    ufoFolderName,
    glyphCount: exportedGlyphs.length,
    kerningPairCount: project.kerningPairs.filter((p) => Math.round(p.value) !== 0).length,
    kerningClassCount: (project.kerningClasses ?? []).length,
    entryCount: Object.keys(files).length,
  };
}
