import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { z } from 'zod';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from './componentResolver';
import { FontProjectSchema, UnitsPerEmSchema } from './schemas';
import {
  migrateProjectPayload,
  parseProjectArchive,
  type ArchiveImportError,
  type ArchiveImportResult,
} from './serialization';
import { PROJECT_SCHEMA_VERSION, type FontProject, type GlyphDefinition } from './types';

export const MFT_FORMAT_ID = 'maharif-font-type' as const;
export const MFT_SIGNATURE = 'MAHARIF-MFT/1.0' as const;
export const MFT_PACKAGE_VERSION = 1;
export const MFT_FILE_EXTENSION = '.mft';
export const MAX_MFT_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_MFT_UNCOMPRESSED_BYTES = 120 * 1024 * 1024;

export const MftManifestSchema = z.object({
  format: z.literal(MFT_FORMAT_ID),
  signature: z.literal(MFT_SIGNATURE),
  mftVersion: z.number().int().min(1).max(MFT_PACKAGE_VERSION),
  schemaVersion: z.number().int().min(1).max(PROJECT_SCHEMA_VERSION),
  app: z.string().min(1),
  exportedAt: z.string(),
  projectId: z.string().min(1),
  familyName: z.string().min(1),
  styleName: z.string().min(1),
  designer: z.string(),
  unitsPerEm: UnitsPerEmSchema,
  glyphCount: z.number().int().nonnegative(),
  outlinedCount: z.number().int().nonnegative(),
  kerningPairCount: z.number().int().nonnegative(),
  checksum: z.string().regex(/^[0-9a-f]{8}$/),
});

export type MftManifest = z.infer<typeof MftManifestSchema>;

const MftGlyphIndexEntrySchema = z.object({
  id: z.string().min(1),
  productionName: z.string().min(1),
  file: z.string().min(1),
});

const MftGlyphIndexSchema = z.array(MftGlyphIndexEntrySchema);

const MftGlyphEnvelopeSchema = z.object({
  glyph: z.unknown(),
  rawSvgFile: z.string().nullable().optional(),
});

export interface MftEncodeResult {
  bytes: Uint8Array;
  filename: string;
  manifest: MftManifest;
  uncompressedBytes: number;
  entryCount: number;
}

export interface MftDecodeSuccess {
  ok: true;
  project: FontProject;
  manifest: MftManifest;
  migratedFromVersion: number | null;
}

export interface MftDecodeFailure {
  ok: false;
  error: string;
  details?: string[];
}

export type MftDecodeResult = MftDecodeSuccess | MftDecodeFailure;

function fnv1a32Hex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function sanitizeArchiveSlug(raw: string, fallback: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 64) : fallback;
}

export function buildMftFilename(project: FontProject): string {
  const slug = `${project.metadata.familyName}-${project.metadata.styleName}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'maharif-font-project'}${MFT_FILE_EXTENSION}`;
}

export function isMftZipBinary(input: ArrayBuffer | Uint8Array): boolean {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < 4) return false;
  // Standard ZIP local file header (PK\x03\x04) or empty archive (PK\x05\x06)
  return bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05);
}

/**
 * Encodes a complete FontProject into the compact, structured `.mft` (Maharif Font Type)
 * ZIP container format with separated project metadata, guides, per-glyph definitions,
 * and raw SVG source files.
 */
export function encodeMftPackage(project: FontProject): MftEncodeResult {
  const exportedAt = new Date().toISOString();
  const files: Zippable = {};
  let uncompressedBytes = 0;

  const putText = (path: string, text: string) => {
    const u8 = strToU8(text);
    uncompressedBytes += u8.byteLength;
    files[path] = u8;
  };

  const projectCore = {
    id: project.id,
    schemaVersion: PROJECT_SCHEMA_VERSION,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    archived: project.archived,
    metadata: project.metadata,
    metrics: project.metrics,
    coverage: project.coverage,
    snapPreferences: project.snapPreferences,
    shapingConfig: project.shapingConfig,
    exportConfig: project.exportConfig ?? { removeOverlapsOnExport: true },
    validationConfig: project.validationConfig ?? { profile: 'webfont', mutedKeys: [] },
    kerningPairs: project.kerningPairs,
    kerningClasses: project.kerningClasses ?? [],
    pinnedPartIds: project.pinnedPartIds ?? [],
    ...(project.variableFont ? { variableFont: project.variableFont } : {}),
    buildJobs: project.buildJobs,
  };
  const projectJson = JSON.stringify(projectCore, null, 2);
  putText('project.json', projectJson);

  const guidesJson = JSON.stringify(
    {
      userGuides: project.userGuides,
    },
    null,
    2,
  );
  putText('guides.json', guidesJson);

  const indexEntries: Array<{ id: string; productionName: string; file: string }> = [];
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  let outlinedCount = 0;

  project.glyphs.forEach((glyph: GlyphDefinition, idx: number) => {
    const prefix = String(idx).padStart(4, '0');
    const safeName = sanitizeArchiveSlug(glyph.productionName, `glyph-${idx}`);
    const glyphPath = `glyphs/${prefix}-${safeName}.json`;
    let rawSvgFile: string | null = null;
    let storedGlyph: GlyphDefinition = glyph;

    if (glyphHasResolvedArtwork(glyph, glyphsById)) {
      outlinedCount += 1;
    }

    if (glyph.asset !== null && glyph.asset.rawSvg.length > 0) {
      rawSvgFile = `sources/${prefix}-${safeName}.svg`;
      putText(rawSvgFile, glyph.asset.rawSvg);
      storedGlyph = {
        ...glyph,
        asset: {
          ...glyph.asset,
          rawSvg: '',
        },
      };
    }

    indexEntries.push({
      id: glyph.id,
      productionName: glyph.productionName,
      file: glyphPath,
    });

    putText(
      glyphPath,
      JSON.stringify(
        {
          glyph: storedGlyph,
          rawSvgFile,
        },
        null,
        2,
      ),
    );
  });

  const indexJson = JSON.stringify(indexEntries, null, 2);
  putText('glyphs/_index.json', indexJson);

  const checksum = fnv1a32Hex(`${projectJson}\n${guidesJson}\n${indexJson}`);
  const manifest: MftManifest = {
    format: MFT_FORMAT_ID,
    signature: MFT_SIGNATURE,
    mftVersion: MFT_PACKAGE_VERSION,
    schemaVersion: PROJECT_SCHEMA_VERSION,
    app: 'MAHARIF',
    exportedAt,
    projectId: project.id,
    familyName: project.metadata.familyName,
    styleName: project.metadata.styleName,
    designer: project.metadata.designer,
    unitsPerEm: project.metrics.unitsPerEm,
    glyphCount: project.glyphs.length,
    outlinedCount,
    kerningPairCount: project.kerningPairs.length,
    checksum,
  };

  putText('manifest.json', JSON.stringify(manifest, null, 2));

  const bytes = zipSync(files, { level: 6 });

  return {
    bytes,
    filename: buildMftFilename(project),
    manifest,
    uncompressedBytes,
    entryCount: Object.keys(files).length,
  };
}

function readZipEntriesChecked(
  input: ArrayBuffer | Uint8Array,
): { ok: true; files: Record<string, Uint8Array> } | MftDecodeFailure {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength === 0) {
    return { ok: false, error: 'The selected .mft file is empty.' };
  }
  if (bytes.byteLength > MAX_MFT_FILE_BYTES) {
    return {
      ok: false,
      error: `The .mft file exceeds the ${Math.round(MAX_MFT_FILE_BYTES / (1024 * 1024))} MB limit.`,
    };
  }
  if (!isMftZipBinary(bytes)) {
    return {
      ok: false,
      error: 'Unrecognized .mft container. Expected a valid MAHARIF (.mft) package.',
    };
  }

  let totalUncompressed = 0;
  try {
    const files = unzipSync(bytes, {
      filter(file) {
        totalUncompressed += file.originalSize;
        if (totalUncompressed > MAX_MFT_UNCOMPRESSED_BYTES) {
          throw new Error('Archive exceeds safe decompressed size limit.');
        }
        return true;
      },
    });
    return { ok: true, files };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Unable to unpack .mft package: ${err.message}`
          : 'Unable to unpack corrupted .mft package.',
    };
  }
}

function getOwnZipEntry(
  files: Record<string, Uint8Array>,
  exactKey: string,
): Uint8Array | undefined {
  return Object.prototype.hasOwnProperty.call(files, exactKey) ? files[exactKey] : undefined;
}

function getSafeScopedZipEntry(
  files: Record<string, Uint8Array>,
  entryPath: string,
  expectedPrefix: 'glyphs/' | 'sources/',
): Uint8Array | undefined {
  if (
    !entryPath ||
    entryPath.startsWith('/') ||
    entryPath.includes('\\') ||
    !entryPath.startsWith(expectedPrefix)
  ) {
    return undefined;
  }
  const segments = entryPath.split('/');
  if (
    segments.some(
      (seg) =>
        seg === '..' ||
        seg === '.' ||
        seg.length === 0 ||
        seg === '__proto__' ||
        seg === 'constructor' ||
        seg === 'prototype',
    )
  ) {
    return undefined;
  }
  return getOwnZipEntry(files, entryPath);
}

export function inspectMftHeader(
  input: ArrayBuffer | Uint8Array,
): { ok: true; manifest: MftManifest } | MftDecodeFailure {
  const unpacked = readZipEntriesChecked(input);
  if (!unpacked.ok) return unpacked;

  const manifestBytes = getOwnZipEntry(unpacked.files, 'manifest.json');
  if (!manifestBytes) {
    return {
      ok: false,
      error: 'Invalid .mft package: missing manifest.json.',
    };
  }

  try {
    const rawManifest = JSON.parse(strFromU8(manifestBytes));
    const parsed = MftManifestSchema.safeParse(rawManifest);
    if (!parsed.success) {
      return {
        ok: false,
        error: 'Invalid or unsupported .mft manifest metadata.',
        details: parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`),
      };
    }
    return { ok: true, manifest: parsed.data };
  } catch {
    return {
      ok: false,
      error: 'Corrupted .mft package: manifest.json is not valid JSON.',
    };
  }
}

export function decodeMftPackage(input: ArrayBuffer | Uint8Array): MftDecodeResult {
  const unpacked = readZipEntriesChecked(input);
  if (!unpacked.ok) return unpacked;
  const { files } = unpacked;

  const manifestBytes = getOwnZipEntry(files, 'manifest.json');
  const projectBytes = getOwnZipEntry(files, 'project.json');
  const guidesBytes = getOwnZipEntry(files, 'guides.json');
  const indexBytes = getOwnZipEntry(files, 'glyphs/_index.json');

  if (!manifestBytes || !projectBytes || !indexBytes) {
    return {
      ok: false,
      error: 'Invalid .mft package: missing required manifest.json, project.json, or glyph index.',
    };
  }

  let manifest: MftManifest;
  try {
    const rawManifest = JSON.parse(strFromU8(manifestBytes));
    const parsedManifest = MftManifestSchema.safeParse(rawManifest);
    if (!parsedManifest.success) {
      return {
        ok: false,
        error: 'Unsupported or malformed .mft manifest.',
        details: parsedManifest.error.issues
          .slice(0, 5)
          .map((i) => `${i.path.join('.') || 'manifest'}: ${i.message}`),
      };
    }
    manifest = parsedManifest.data;
  } catch {
    return { ok: false, error: 'Corrupted .mft manifest.json.' };
  }

  const projectText = strFromU8(projectBytes);
  const guidesText = guidesBytes ? strFromU8(guidesBytes) : JSON.stringify({ userGuides: [] }, null, 2);
  const indexText = strFromU8(indexBytes);

  const computedChecksum = fnv1a32Hex(`${projectText}\n${guidesText}\n${indexText}`);
  if (computedChecksum !== manifest.checksum) {
    return {
      ok: false,
      error: 'Checksum mismatch: the .mft package contents appear modified or corrupted.',
    };
  }

  let projectCore: Record<string, unknown>;
  let userGuides: unknown[] = [];
  let indexEntries: z.infer<typeof MftGlyphIndexSchema>;

  try {
    const rawProject = JSON.parse(projectText);
    if (!rawProject || typeof rawProject !== 'object') {
      return { ok: false, error: 'Invalid project.json inside .mft package.' };
    }
    projectCore = rawProject as Record<string, unknown>;

    if (guidesBytes) {
      const parsedGuides = JSON.parse(guidesText);
      if (parsedGuides && typeof parsedGuides === 'object' && Array.isArray(parsedGuides.userGuides)) {
        userGuides = parsedGuides.userGuides;
      }
    }

    const parsedIndex = MftGlyphIndexSchema.safeParse(JSON.parse(indexText));
    if (!parsedIndex.success) {
      return { ok: false, error: 'Invalid glyphs/_index.json inside .mft package.' };
    }
    indexEntries = parsedIndex.data;
    if (indexEntries.length !== manifest.glyphCount) {
      return {
        ok: false,
        error: `Corrupted .mft package: manifest declares ${manifest.glyphCount} glyphs, but index contains ${indexEntries.length}.`,
      };
    }
  } catch {
    return { ok: false, error: 'Corrupted JSON inside .mft package.' };
  }

  const reconstructedGlyphs: unknown[] = [];
  for (const entry of indexEntries) {
    const glyphBytes = getSafeScopedZipEntry(files, entry.file, 'glyphs/');
    if (!glyphBytes) {
      return {
        ok: false,
        error: `Corrupted .mft package: invalid or missing glyph entry "${entry.file}".`,
      };
    }

    try {
      const envelopeParsed = MftGlyphEnvelopeSchema.safeParse(JSON.parse(strFromU8(glyphBytes)));
      if (!envelopeParsed.success || !envelopeParsed.data.glyph || typeof envelopeParsed.data.glyph !== 'object') {
        return {
          ok: false,
          error: `Invalid glyph payload in "${entry.file}".`,
        };
      }

      const glyphRecord = { ...(envelopeParsed.data.glyph as Record<string, unknown>) };
      const rawSvgFile = envelopeParsed.data.rawSvgFile;
      if (rawSvgFile) {
        const svgBytes = getSafeScopedZipEntry(files, rawSvgFile, 'sources/');
        if (!svgBytes) {
          return {
            ok: false,
            error: `Corrupted .mft package: invalid or missing SVG source "${rawSvgFile}".`,
          };
        }
        if (glyphRecord.asset && typeof glyphRecord.asset === 'object') {
          glyphRecord.asset = {
            ...(glyphRecord.asset as Record<string, unknown>),
            rawSvg: strFromU8(svgBytes),
          };
        }
      }

      reconstructedGlyphs.push(glyphRecord);
    } catch {
      return {
        ok: false,
        error: `Failed to parse glyph entry "${entry.file}".`,
      };
    }
  }

  try {
    const rawCombined = {
      ...projectCore,
      userGuides,
      glyphs: reconstructedGlyphs,
    };
    const { migrated, migratedFromVersion } = migrateProjectPayload(rawCombined);
    const validated = FontProjectSchema.safeParse(migrated);
    if (!validated.success) {
      return {
        ok: false,
        error: 'Reconstructed .mft project failed schema validation.',
        details: validated.error.issues
          .slice(0, 5)
          .map((i) => `${i.path.join('.') || 'project'}: ${i.message}`),
      };
    }

    return {
      ok: true,
      project: validated.data,
      manifest,
      migratedFromVersion,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to decode .mft project.',
    };
  }
}

export type UnifiedProjectImportResult =
  | (ArchiveImportResult & {
      sourceFormat: 'mft' | 'afstudio-json';
      manifest?: MftManifest;
    })
  | ArchiveImportError;

/**
 * Auto-detects and parses either a MAHARIF `.mft` ZIP container or a legacy
 * `.afstudio.json` text archive into a schema-validated `FontProject`.
 */
export function parseAnyProjectFile(
  input: ArrayBuffer | Uint8Array | string,
): UnifiedProjectImportResult {
  if (typeof input === 'string') {
    const legacy = parseProjectArchive(input);
    return legacy.ok ? { ...legacy, sourceFormat: 'afstudio-json' } : legacy;
  }

  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (isMftZipBinary(bytes)) {
    const mft = decodeMftPackage(bytes);
    if (!mft.ok) {
      return { ok: false, error: mft.error, details: mft.details };
    }
    return {
      ok: true,
      project: mft.project,
      migratedFromVersion: mft.migratedFromVersion,
      sourceFormat: 'mft',
      manifest: mft.manifest,
    };
  }

  try {
    const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    const legacy = parseProjectArchive(text);
    return legacy.ok ? { ...legacy, sourceFormat: 'afstudio-json' } : legacy;
  } catch {
    return {
      ok: false,
      error: 'Unsupported project file. Please select a .mft or .afstudio.json file.',
    };
  }
}
