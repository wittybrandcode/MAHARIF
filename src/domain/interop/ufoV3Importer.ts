/**
 * Pure UFO v2/v3 (.ufo.zip) Importer for MAHARIF Font Studio.
 *
 * Imports UFO v2/v3 `.ufo.zip` archives created by MAHARIF, Glyphs, RoboFont,
 * FontLab, FontForge, or FontMake into an editable `FontProject`.
 */

import { strFromU8, unzipSync } from 'fflate';
import { getCoveragePresetConfig } from '../arabicInventory';
import { calculateRightSideBearing, createDefaultFontMetrics } from '../fontUnits';
import { transformPathDataAffine } from '../glyphComponents/componentPathTransforms';
import { computeExactPathDataBounds } from '../nodeTool/nodeGraphCodec';
import { createFontProject } from '../projectFactory';
import { parseCustomFea } from '../shaping/customFeaParser';
import type {
  Anchor,
  CoverageConfig,
  FontEmbeddingPermission,
  FontMetadata,
  FontMetrics,
  FontProject,
  FontWidthClass,
  GlyphCategory,
  GlyphComponentRef,
  GlyphDefinition,
  GlyphForm,
  JoiningType,
  KerningClass,
  KerningPair,
  UnitsPerEm,
} from '../types';
import { parseGlif, ufoComponentToMaharifRef, type ParsedGlif } from './glifCodec';
import { parsePlist, parsePlistDict, type PlistDict } from './plistCodec';
import { sanitizeUfoSlug } from './ufoV3Exporter';

export const MAX_UFO_ZIP_BYTES = 50 * 1024 * 1024;
export const MAX_UFO_UNCOMPRESSED_BYTES = 120 * 1024 * 1024;

export interface UfoImportStats {
  ufoFormatVersion: number;
  totalGlifs: number;
  matchedSlots: number;
  customSlots: number;
  outlinedGlyphs: number;
  compositeGlyphs: number;
  anchorCount: number;
  kerningClassCount: number;
  kerningPairCount: number;
  hasFeaturesFea: boolean;
  rawUnitsPerEm: number;
  scaledToUnitsPerEm: UnitsPerEm;
}

export interface UfoImportSuccess {
  ok: true;
  project: FontProject;
  stats: UfoImportStats;
}

export interface UfoImportFailure {
  ok: false;
  error: string;
}

export type UfoImportResult = UfoImportSuccess | UfoImportFailure;

function toUint8Array(input: ArrayBuffer | Uint8Array): Uint8Array {
  return input instanceof Uint8Array ? input : new Uint8Array(input);
}

function hasZipSignature(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06)
  );
}

const MAX_UFO_ENTRY_COUNT = 8000;
const MAX_UFO_SINGLE_ENTRY_BYTES = 16 * 1024 * 1024;

function isUnsafeZipEntryPath(entryName: string): boolean {
  if (!entryName || entryName.includes('\0') || entryName.includes('\\')) return true;
  if (entryName.startsWith('/') || /^[a-zA-Z]:/.test(entryName)) return true;
  const parts = entryName.split('/');
  return parts.some((part) => part === '..');
}

function findUfoRootPrefix(entryNames: string[]): string | null {
  const candidates = entryNames
    .filter((name) => !name.startsWith('__MACOSX/') && !name.includes('/__MACOSX/'))
    .filter((name) => !isUnsafeZipEntryPath(name))
    .filter((name) => name === 'metainfo.plist' || name.endsWith('/metainfo.plist'))
    .sort((a, b) => a.length - b.length);

  if (candidates.length === 0) return null;
  const best = candidates[0];
  return best === 'metainfo.plist' ? '' : best.slice(0, best.length - 'metainfo.plist'.length);
}

/**
 * Fast, safe check to detect whether an uploaded ZIP buffer is a UFO package
 * (contains `metainfo.plist` at root or inside a `.ufo/` folder) without
 * inflating the full archive into memory.
 */
export function isUfoZipArchive(input: ArrayBuffer | Uint8Array): boolean {
  const bytes = toUint8Array(input);
  if (!hasZipSignature(bytes) || bytes.byteLength > MAX_UFO_ZIP_BYTES) {
    return false;
  }
  try {
    let entryCount = 0;
    let totalDeclared = 0;
    const detectedNames: string[] = [];
    unzipSync(bytes, {
      filter(file) {
        entryCount += 1;
        if (entryCount > MAX_UFO_ENTRY_COUNT) {
          throw new Error('Archive exceeds maximum entry count.');
        }
        totalDeclared += file.originalSize;
        if (totalDeclared > MAX_UFO_UNCOMPRESSED_BYTES) {
          throw new Error('Archive uncompressed size exceeds safety limits.');
        }
        if (!isUnsafeZipEntryPath(file.name)) {
          detectedNames.push(file.name);
        }
        // Only inspect directory entries — do not allocate memory inflating any payload
        return false;
      },
    });
    return findUfoRootPrefix(detectedNames) !== null;
  } catch {
    return false;
  }
}

function strVal(dict: PlistDict, key: string): string {
  const v = dict[key];
  return typeof v === 'string' ? v.trim() : '';
}

function numVal(dict: PlistDict, key: string): number | null {
  const v = dict[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function os2TypeBitsToEmbeddingPermission(bits: unknown): FontEmbeddingPermission {
  if (!Array.isArray(bits)) return 'installable';
  const set = new Set(bits.filter((b): b is number => typeof b === 'number'));
  if (set.has(1)) return 'restricted';
  if (set.has(2)) return 'preview_print';
  if (set.has(3)) return 'editable';
  return 'installable';
}

function normalizeKerningGroupName(rawKey: string): string | null {
  if (rawKey.startsWith('public.kern1.')) return rawKey.slice('public.kern1.'.length);
  if (rawKey.startsWith('public.kern2.')) return rawKey.slice('public.kern2.'.length);
  if (rawKey.startsWith('@MMK_L_')) return rawKey.slice('@MMK_L_'.length);
  if (rawKey.startsWith('@MMK_R_')) return rawKey.slice('@MMK_R_'.length);
  return null;
}

function extractDesignerCustomFea(rawFea: string): { code: string; enable: boolean } {
  const trimmed = rawFea.trim();
  if (!trimmed) return { code: '', enable: false };

  const marker = '# --- Custom OpenType FEA (Designer Code) ---';
  const markerIdx = trimmed.indexOf(marker);
  if (markerIdx >= 0) {
    let rest = trimmed.slice(markerIdx + marker.length).trim();
    const kernMarker = '# --- Kerning (GPOS kern) ---';
    const kernIdx = rest.indexOf(kernMarker);
    if (kernIdx >= 0) {
      rest = rest.slice(0, kernIdx).trim();
    }
    return rest.length > 0 ? { code: rest, enable: true } : { code: '', enable: false };
  }

  // Do not duplicate MAHARIF's own auto-generated positional/rlig/kern features into customFeaCode
  if (trimmed.includes('# Generated by MAHARIF')) {
    return { code: '', enable: false };
  }

  const parsed = parseCustomFea(trimmed);
  if (parsed.errorCount === 0 && parsed.stats.totalRules > 0) {
    return { code: trimmed, enable: true };
  }
  return { code: '', enable: false };
}

function inferCustomGlyphSlotMetadata(
  parsed: ParsedGlif,
  defaultAdvanceWidth: number,
): {
  category: GlyphCategory;
  form: GlyphForm;
  joiningType: JoiningType;
  baseChar: string;
  advanceWidth: number;
} {
  const name = parsed.name;
  const firstUni = parsed.unicodes[0] ?? null;
  let baseChar = '';
  let cp = -1;
  if (firstUni) {
    cp = Number.parseInt(firstUni.replace(/^U\+/i, ''), 16);
    if (Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff) {
      baseChar = String.fromCodePoint(cp);
    }
  }

  let form: GlyphForm = 'isolated';
  if (name.endsWith('.init') || name.includes('.init.')) form = 'initial';
  else if (name.endsWith('.medi') || name.includes('.medi.')) form = 'medial';
  else if (name.endsWith('.fina') || name.includes('.fina.')) form = 'final';
  else if (name.includes('_')) form = 'ligature';

  let category: GlyphCategory = 'alternates';
  let joiningType: JoiningType = 'non_joining';
  if (cp >= 0x064b && cp <= 0x065f) {
    category = 'diacritics';
    form = 'mark';
    joiningType = 'transparent';
  } else if ((cp >= 0x0030 && cp <= 0x0039) || (cp >= 0x0660 && cp <= 0x0669)) {
    category = 'numerals';
    form = 'symbol';
  } else if (cp >= 0x0621 && cp <= 0x064a) {
    category = 'arabic_letters';
    joiningType = 'dual';
  } else if (form === 'ligature') {
    category = 'ligatures';
    joiningType = 'ligature';
  } else if (cp > 0 && cp < 0x007f) {
    category = 'punctuation';
    form = 'symbol';
  }

  return {
    category,
    form,
    joiningType,
    baseChar,
    advanceWidth: parsed.advanceWidth > 0 ? parsed.advanceWidth : defaultAdvanceWidth,
  };
}

function scaleParsedGlif(parsed: ParsedGlif, scale: number): ParsedGlif {
  if (Math.abs(scale - 1) < 1e-6) return parsed;
  return {
    ...parsed,
    advanceWidth: Math.round(parsed.advanceWidth * scale),
    pathData: transformPathDataAffine(parsed.pathData, {
      scaleX: scale,
      scaleY: scale,
      offsetX: 0,
      offsetY: 0,
    }),
    anchors: parsed.anchors.map((a) => ({
      ...a,
      x: Math.round(a.x * scale * 100) / 100,
      y: Math.round(a.y * scale * 100) / 100,
    })),
    components: parsed.components.map((c) => ({
      ...c,
      xOffset: Math.round(c.xOffset * scale * 100) / 100,
      yOffset: Math.round(c.yOffset * scale * 100) / 100,
    })),
  };
}

/**
 * Imports a UFO v2/v3 `.ufo.zip` archive into a fully editable MAHARIF `FontProject`.
 */
export function importUfoZipToProject(
  input: ArrayBuffer | Uint8Array,
  filename?: string,
): UfoImportResult {
  const bytes = toUint8Array(input);
  if (bytes.byteLength === 0) {
    return { ok: false, error: 'UFO archive is empty.' };
  }
  if (bytes.byteLength > MAX_UFO_ZIP_BYTES) {
    return {
      ok: false,
      error: `UFO archive exceeds the ${Math.round(MAX_UFO_ZIP_BYTES / (1024 * 1024))} MB safety limit.`,
    };
  }
  if (!hasZipSignature(bytes)) {
    return { ok: false, error: 'Selected file is not a valid ZIP archive (.ufo.zip).' };
  }

  let entries: Record<string, Uint8Array>;
  let totalDeclaredUncompressed = 0;
  let entryCount = 0;
  try {
    entries = unzipSync(bytes, {
      filter(file) {
        entryCount += 1;
        if (entryCount > MAX_UFO_ENTRY_COUNT) {
          throw new Error(`Archive exceeds the ${MAX_UFO_ENTRY_COUNT}-file safety limit.`);
        }
        if (file.name.startsWith('__MACOSX/') || file.name.includes('/__MACOSX/')) {
          return false;
        }
        if (isUnsafeZipEntryPath(file.name)) {
          throw new Error(`Unsafe archive path rejected: "${file.name}".`);
        }
        if (file.name.endsWith('/')) {
          return false;
        }
        if (file.originalSize > MAX_UFO_SINGLE_ENTRY_BYTES) {
          throw new Error('Archive contains an oversized single file entry.');
        }
        totalDeclaredUncompressed += file.originalSize;
        if (totalDeclaredUncompressed > MAX_UFO_UNCOMPRESSED_BYTES) {
          throw new Error('UFO archive uncompressed size exceeds safety limits.');
        }
        return true;
      },
    });
  } catch (err) {
    return {
      ok: false,
      error: `Unable to decompress UFO archive: ${err instanceof Error ? err.message : 'corrupted ZIP'}.`,
    };
  }

  let actualUncompressed = 0;
  for (const data of Object.values(entries)) {
    actualUncompressed += data.byteLength;
    if (actualUncompressed > MAX_UFO_UNCOMPRESSED_BYTES) {
      return { ok: false, error: 'UFO archive uncompressed size exceeds safety limits.' };
    }
  }

  const prefix = findUfoRootPrefix(Object.keys(entries));
  if (prefix === null) {
    return { ok: false, error: 'Missing metainfo.plist — this ZIP is not a valid UFO package.' };
  }

  const readTextEntry = (relPath: string): string | null => {
    const exact = entries[`${prefix}${relPath}`];
    return exact ? strFromU8(exact) : null;
  };

  let formatVersion = 3;
  try {
    const metaXml = readTextEntry('metainfo.plist');
    if (!metaXml) return { ok: false, error: 'Unable to read metainfo.plist.' };
    const metaDict = parsePlistDict(metaXml);
    const fv = numVal(metaDict, 'formatVersion');
    if (fv === null || (fv !== 2 && fv !== 3)) {
      return {
        ok: false,
        error: `Unsupported UFO formatVersion (${String(metaDict.formatVersion)}). Expected UFO v2 or v3.`,
      };
    }
    formatVersion = fv;
  } catch (err) {
    return {
      ok: false,
      error: `Invalid metainfo.plist: ${err instanceof Error ? err.message : 'malformed XML'}.`,
    };
  }

  let fontInfo: PlistDict = {};
  const fontInfoXml = readTextEntry('fontinfo.plist');
  if (fontInfoXml) {
    try {
      fontInfo = parsePlistDict(fontInfoXml);
    } catch (err) {
      return {
        ok: false,
        error: `Invalid fontinfo.plist: ${err instanceof Error ? err.message : 'malformed XML'}.`,
      };
    }
  }

  const rawUpm = Math.round(numVal(fontInfo, 'unitsPerEm') ?? 1000);
  const targetUpm: UnitsPerEm = rawUpm === 2048 ? 2048 : rawUpm >= 1500 ? 2048 : 1000;
  const scale = rawUpm > 0 ? targetUpm / rawUpm : 1;

  const fallbackName = filename
    ? filename.replace(/\.ufo\.zip$/i, '').replace(/\.zip$/i, '').trim() || 'Imported UFO'
    : 'Imported UFO';
  const familyName = strVal(fontInfo, 'familyName') || fallbackName;
  const styleName = strVal(fontInfo, 'styleName') || 'Regular';
  const designer =
    strVal(fontInfo, 'openTypeNameDesigner') || strVal(fontInfo, 'designer') || 'UFO Import';
  const foundry =
    strVal(fontInfo, 'openTypeNameManufacturer') || strVal(fontInfo, 'foundry') || 'MAHARIF';
  const vMajor = Math.round(numVal(fontInfo, 'versionMajor') ?? 1);
  const vMinor = Math.round(numVal(fontInfo, 'versionMinor') ?? 0);
  const version = `${Math.max(0, vMajor)}.${String(Math.max(0, vMinor)).padStart(3, '0')}`;

  const defaultMetrics = createDefaultFontMetrics(targetUpm);
  const rawAscender = numVal(fontInfo, 'ascender');
  const rawDescender = numVal(fontInfo, 'descender');
  const rawCapHeight = numVal(fontInfo, 'capHeight');
  const rawXHeight = numVal(fontInfo, 'xHeight');

  const customMetrics: FontMetrics = {
    ...defaultMetrics,
    unitsPerEm: targetUpm,
    ascender: rawAscender !== null && rawAscender > 0 ? Math.round(rawAscender * scale) : defaultMetrics.ascender,
    descender: rawDescender !== null && rawDescender < 0 ? Math.round(rawDescender * scale) : defaultMetrics.descender,
    capHeight: rawCapHeight !== null && rawCapHeight > 0 ? Math.round(rawCapHeight * scale) : defaultMetrics.capHeight,
    xHeight: rawXHeight !== null && rawXHeight > 0 ? Math.round(rawXHeight * scale) : defaultMetrics.xHeight,
  };

  let glyphsDir = 'glyphs';
  const layerContentsXml = readTextEntry('layercontents.plist');
  if (layerContentsXml) {
    try {
      const parsedLayers = parsePlist(layerContentsXml);
      if (Array.isArray(parsedLayers)) {
        for (const row of parsedLayers) {
          if (Array.isArray(row) && row.length >= 2 && row[0] === 'public.default' && typeof row[1] === 'string') {
            glyphsDir = row[1].replace(/^\/+|\/+$/g, '') || 'glyphs';
            break;
          }
        }
      }
    } catch {
      // Fallback to default "glyphs" directory
    }
  }

  const glifFileMap = new Map<string, string>();
  const contentsXml = readTextEntry(`${glyphsDir}/contents.plist`);
  if (contentsXml) {
    try {
      const contentsDict = parsePlistDict(contentsXml);
      for (const [gName, relFile] of Object.entries(contentsDict)) {
        if (typeof relFile === 'string' && relFile.trim().length > 0) {
          glifFileMap.set(gName, relFile.trim());
        }
      }
    } catch (err) {
      return {
        ok: false,
        error: `Invalid ${glyphsDir}/contents.plist: ${err instanceof Error ? err.message : 'malformed XML'}.`,
      };
    }
  } else {
    const dirPrefix = `${prefix}${glyphsDir}/`;
    for (const key of Object.keys(entries)) {
      if (key.startsWith(dirPrefix) && key.toLowerCase().endsWith('.glif')) {
        const rel = key.slice(dirPrefix.length);
        glifFileMap.set(rel.replace(/\.glif$/i, ''), rel);
      }
    }
  }

  const parsedGlifs: ParsedGlif[] = [];
  for (const [expectedName, relFile] of glifFileMap.entries()) {
    const glifXml = readTextEntry(`${glyphsDir}/${relFile}`);
    if (!glifXml) continue;
    try {
      const parsed = scaleParsedGlif(parseGlif(glifXml), scale);
      if (!parsed.name) parsed.name = expectedName;
      parsedGlifs.push(parsed);
    } catch {
      // Skip malformed individual glif
    }
  }

  if (parsedGlifs.length === 0) {
    return { ok: false, error: 'No readable .glif glyph files were found inside the UFO archive.' };
  }

  const hasAlternates = parsedGlifs.some((g) => g.name.includes('.alt') || g.name.includes('.ss0'));
  const coverage: CoverageConfig = getCoveragePresetConfig(
    hasAlternates ? 'full_arabic_editorial' : 'arabic_extended',
  );

  const project = createFontProject({
    familyName,
    styleName,
    designer,
    foundry,
    version,
    unitsPerEm: targetUpm,
    coverage,
    customMetrics,
  });

  const rawWidthClass = numVal(fontInfo, 'openTypeOS2WidthClass');
  const clampedWidthClass: FontWidthClass =
    rawWidthClass !== null && rawWidthClass >= 1 && rawWidthClass <= 9
      ? (Math.round(rawWidthClass) as FontWidthClass)
      : 5;
  const rawWeightClass = numVal(fontInfo, 'openTypeOS2WeightClass');
  const rawItalicAngle = numVal(fontInfo, 'italicAngle');
  const rawUnderlinePos = numVal(fontInfo, 'postscriptUnderlinePosition');
  const rawUnderlineThick = numVal(fontInfo, 'postscriptUnderlineThickness');

  const richMetadata: FontMetadata = {
    ...project.metadata,
    copyright: strVal(fontInfo, 'copyright'),
    license: strVal(fontInfo, 'openTypeNameLicense'),
    description: strVal(fontInfo, 'openTypeNameDescription') || strVal(fontInfo, 'note'),
    trademark: strVal(fontInfo, 'trademark') || undefined,
    vendorId: strVal(fontInfo, 'openTypeOS2VendorID').slice(0, 4) || undefined,
    manufacturerUrl: strVal(fontInfo, 'openTypeNameManufacturerURL') || undefined,
    designerUrl: strVal(fontInfo, 'openTypeNameDesignerURL') || undefined,
    licenseUrl: strVal(fontInfo, 'openTypeNameLicenseURL') || undefined,
    preferredFamily: strVal(fontInfo, 'openTypeNamePreferredFamilyName') || undefined,
    preferredSubfamily: strVal(fontInfo, 'openTypeNamePreferredSubfamilyName') || undefined,
    sampleText: strVal(fontInfo, 'openTypeNameSampleText') || undefined,
    weightClassOverride:
      rawWeightClass !== null && rawWeightClass >= 100 && rawWeightClass <= 900
        ? Math.round(rawWeightClass)
        : null,
    widthClass: clampedWidthClass,
    embeddingPermission: os2TypeBitsToEmbeddingPermission(fontInfo.openTypeOS2Type),
    italicAngle: rawItalicAngle !== null ? rawItalicAngle : 0,
    underlinePosition: rawUnderlinePos !== null ? Math.round(rawUnderlinePos * scale) : -100,
    underlineThickness: rawUnderlineThick !== null ? Math.round(rawUnderlineThick * scale) : 50,
  };
  project.metadata = richMetadata;

  const now = new Date().toISOString();
  const slotByName = new Map<string, GlyphDefinition>();
  const slotByLowerName = new Map<string, GlyphDefinition>();
  const slotByUnicode = new Map<string, GlyphDefinition>();

  for (const slot of project.glyphs) {
    slotByName.set(slot.productionName, slot);
    slotByLowerName.set(slot.productionName.toLowerCase(), slot);
    if (slot.unicode) slotByUnicode.set(slot.unicode.toUpperCase(), slot);
  }

  let matchedSlots = 0;
  let customSlots = 0;
  let outlinedGlyphs = 0;
  let compositeGlyphs = 0;
  let anchorCount = 0;
  const glifToSlot = new Map<string, { slot: GlyphDefinition; parsed: ParsedGlif }>();

  for (const parsed of parsedGlifs) {
    if (parsed.name === '.notdef') continue;

    let targetSlot =
      slotByName.get(parsed.name) ?? slotByLowerName.get(parsed.name.toLowerCase()) ?? null;

    if (!targetSlot && parsed.unicodes.length > 0) {
      for (const uni of parsed.unicodes) {
        const hit = slotByUnicode.get(uni.toUpperCase());
        if (hit && !glifToSlot.has(hit.productionName)) {
          targetSlot = hit;
          break;
        }
      }
    }

    if (targetSlot) {
      matchedSlots += 1;
    } else {
      customSlots += 1;
      const meta = inferCustomGlyphSlotMetadata(parsed, customMetrics.defaultAdvanceWidth);
      const customSlot: GlyphDefinition = {
        id: `glyph_ufo_${customSlots}_${sanitizeUfoSlug(parsed.name, 'g')}`,
        productionName: parsed.name,
        category: meta.category,
        baseChar: meta.baseChar,
        referenceDisplay: meta.baseChar || parsed.name,
        unicode: parsed.unicodes[0] ?? null,
        baseUnicode: parsed.unicodes[0] ?? null,
        arabicName: parsed.name,
        transliteration: parsed.name,
        joiningType: meta.joiningType,
        form: meta.form,
        openTypeFeature: null,
        required: false,
        status: 'empty',
        asset: null,
        metrics: {
          advanceWidth: meta.advanceWidth,
          leftSideBearing: 0,
          rightSideBearing: 0,
          offsetX: 0,
          offsetY: 0,
          scaleX: 1,
          scaleY: 1,
          lockAspectRatio: true,
        },
        anchors: [],
        guides: [],
        validationIssues: [],
        notes: '',
        updatedAt: now,
      };
      project.glyphs.push(customSlot);
      slotByName.set(customSlot.productionName, customSlot);
      slotByLowerName.set(customSlot.productionName.toLowerCase(), customSlot);
      if (customSlot.unicode) slotByUnicode.set(customSlot.unicode.toUpperCase(), customSlot);
      targetSlot = customSlot;
    }

    const hasOutlines = parsed.pathData.length > 0;
    const bounds = hasOutlines
      ? computeExactPathDataBounds(parsed.pathData)
      : { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
    const advanceWidth = Math.max(0, Math.round(parsed.advanceWidth));
    const lsb = hasOutlines ? Math.round(bounds.minX) : 0;
    const rsb = hasOutlines ? calculateRightSideBearing(advanceWidth, lsb, bounds.width) : 0;

    if (hasOutlines) {
      outlinedGlyphs += 1;
      targetSlot.asset = {
        id: `asset_ufo_${targetSlot.id}`,
        originalFilename: `${parsed.name}.glif`,
        importedAt: now,
        rawSvg: '',
        normalizedPathData: parsed.pathData,
        fillRule: 'nonzero',
        viewBox: { x: 0, y: 0, width: targetUpm, height: targetUpm },
        boundsInFontUnits: bounds,
        warnings: [],
        cornerNodeKeys: parsed.cornerNodeKeys.length > 0 ? parsed.cornerNodeKeys : undefined,
      };
      targetSlot.status = 'ready';
    } else if (parsed.name === 'space' || parsed.unicodes.includes('U+0020')) {
      targetSlot.status = 'ready';
    }

    targetSlot.metrics = {
      ...targetSlot.metrics,
      advanceWidth,
      leftSideBearing: lsb,
      rightSideBearing: rsb,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
    };

    if (parsed.anchors.length > 0) {
      const importedAnchors: Anchor[] = parsed.anchors.map((a, idx) => ({
        id: `anc_ufo_${idx + 1}_${sanitizeUfoSlug(a.name, 'a')}`,
        name: a.name,
        anchorClass: a.anchorClass,
        x: a.x,
        y: a.y,
        visible: true,
        locked: false,
      }));
      targetSlot.anchors = importedAnchors;
      anchorCount += importedAnchors.length;
    }

    if (parsed.note) targetSlot.notes = parsed.note;
    targetSlot.updatedAt = now;

    glifToSlot.set(parsed.name, { slot: targetSlot, parsed });
    glifToSlot.set(targetSlot.productionName, { slot: targetSlot, parsed });
  }

  for (const { slot, parsed } of new Set(glifToSlot.values())) {
    if (parsed.components.length === 0) continue;
    const refs: GlyphComponentRef[] = [];
    parsed.components.forEach((comp, idx) => {
      const target =
        glifToSlot.get(comp.base)?.slot ??
        slotByName.get(comp.base) ??
        slotByLowerName.get(comp.base.toLowerCase());
      if (!target || target.id === slot.id) return;
      refs.push(ufoComponentToMaharifRef(comp, target.id, idx, idx));
    });
    if (refs.length > 0) {
      slot.components = refs;
      compositeGlyphs += 1;
      if (slot.status === 'empty') slot.status = 'ready';
    }
  }

  const classMembersMap = new Map<string, Set<string>>();
  const groupsXml = readTextEntry('groups.plist');
  if (groupsXml) {
    try {
      const groupsDict = parsePlistDict(groupsXml);
      for (const [groupKey, val] of Object.entries(groupsDict)) {
        const cleanClass = normalizeKerningGroupName(groupKey);
        if (!cleanClass || !Array.isArray(val)) continue;
        const set = classMembersMap.get(cleanClass) ?? new Set<string>();
        for (const item of val) {
          if (typeof item === 'string' && item.trim().length > 0) set.add(item.trim());
        }
        classMembersMap.set(cleanClass, set);
      }
    } catch {
      // Ignore malformed groups.plist
    }
  }

  const importedClasses: KerningClass[] = [];
  let clsIdx = 0;
  for (const [name, members] of classMembersMap.entries()) {
    if (members.size === 0) continue;
    clsIdx += 1;
    importedClasses.push({ id: `kcls_ufo_${clsIdx}`, name, members: Array.from(members) });
  }
  project.kerningClasses = importedClasses;

  const importedPairs: KerningPair[] = [];
  const kerningXml = readTextEntry('kerning.plist');
  if (kerningXml) {
    try {
      const kernDict = parsePlistDict(kerningXml);
      let pairIdx = 0;
      for (const [rawFirst, subVal] of Object.entries(kernDict)) {
        if (!subVal || typeof subVal !== 'object' || Array.isArray(subVal) || subVal instanceof Uint8Array) {
          continue;
        }
        const firstClass = normalizeKerningGroupName(rawFirst);
        const rightGlyph = firstClass ? `@${firstClass}` : rawFirst;
        for (const [rawSecond, rawKern] of Object.entries(subVal as PlistDict)) {
          if (typeof rawKern !== 'number' || !Number.isFinite(rawKern)) continue;
          const scaledVal = Math.round(rawKern * scale);
          if (scaledVal === 0) continue;
          const secondClass = normalizeKerningGroupName(rawSecond);
          const leftGlyph = secondClass ? `@${secondClass}` : rawSecond;
          pairIdx += 1;
          importedPairs.push({ id: `kp_ufo_${pairIdx}`, rightGlyph, leftGlyph, value: scaledVal });
        }
      }
    } catch {
      // Ignore malformed kerning.plist
    }
  }
  project.kerningPairs = importedPairs;

  const featuresFea = readTextEntry('features.fea');
  const hasFeaturesFea = Boolean(featuresFea && featuresFea.trim().length > 0);
  if (featuresFea) {
    const customFea = extractDesignerCustomFea(featuresFea);
    if (customFea.code) {
      project.shapingConfig = {
        ...project.shapingConfig,
        customFeaCode: customFea.code,
        enableCustomFea: customFea.enable,
      };
    }
  }

  return {
    ok: true,
    project,
    stats: {
      ufoFormatVersion: formatVersion,
      totalGlifs: parsedGlifs.length,
      matchedSlots,
      customSlots,
      outlinedGlyphs,
      compositeGlyphs,
      anchorCount,
      kerningClassCount: importedClasses.length,
      kerningPairCount: importedPairs.length,
      hasFeaturesFea,
      rawUnitsPerEm: rawUpm,
      scaledToUnitsPerEm: targetUpm,
    },
  };
}
