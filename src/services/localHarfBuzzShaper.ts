import * as opentypeNamespace from 'opentype.js';
import { orderBidiRunsVisually, splitIntoBidiRuns } from '../domain/bidiRuns';
import { decodeWoff2ToSfnt, isWoff2Magic } from '../domain/sfnt/woff2Codec';
import { unpackWoff1ToSfnt } from '../domain/sfntTableWriters';
import type { ShapeTestGlyphRun } from './fontEngineClient';

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

export type ShaperEngineKind = 'js_preview' | 'harfbuzz_wasm' | 'remote_server';

export interface LocalHarfBuzzGlyphExtents {
  xBearing: number;
  yBearing: number;
  width: number;
  height: number;
}

export interface LocalHarfBuzzGlyphRun extends ShapeTestGlyphRun {
  glyphId: number;
  extents?: LocalHarfBuzzGlyphExtents;
}

export interface LocalHarfBuzzShapeOptions {
  /** Override OpenType features enabled (e.g. `['dlig', 'ss01', 'salt']`). */
  features?: string[];
  /** Default-on OpenType features to explicitly disable (e.g. `['calt', 'liga']`). */
  disabledFeatures?: string[];
  /** Enable stylistic alternates (`salt`). */
  preferAlternates?: boolean;
  /** ISO 15924 script passed to HarfBuzz (default `'Arab'`). */
  script?: string;
  /** BCP 47 language tag passed to HarfBuzz (default `'ar'`). */
  language?: string;
  /** Variable Font DesignSpace axis coordinates (e.g. `{ wght: 700 }` or `{ wght: 900, CNTR: 50 }`). */
  variations?: Record<string, number>;
  /** Include HarfBuzz evaluated glyph bounding extents (`xBearing, yBearing, width, height`) per run. */
  includeGlyphExtents?: boolean;
}

export interface LocalHarfBuzzShapeResult {
  verifiedByHarfBuzz: true;
  shaperVersion: string;
  unitsPerEm: number;
  direction: 'rtl';
  script: 'arab';
  appliedFeatures: string[];
  totalAdvanceWidth: number;
  glyphs: LocalHarfBuzzGlyphRun[];
}

type HarfBuzzModuleApi = typeof import('harfbuzzjs');

// Note: Positional Arabic features (`isol`, `init`, `medi`, `fina`, `rlig`, `curs`, `kern`, `mark`, `mkmk`)
// are managed automatically per-glyph by HarfBuzz's Arabic shaper when script === 'Arab'.
// Passing `isol`/`init`/`medi`/`fina` globally with start=0..GLOBAL_END would override
// HarfBuzz's contextual joining mask. Only pass explicit user-controlled discretionary features.
const DEFAULT_DISCRETIONARY_FEATURES: readonly string[] = [];

let harfBuzzPromise: Promise<HarfBuzzModuleApi> | null = null;

async function loadHarfBuzz(): Promise<HarfBuzzModuleApi> {
  if (!harfBuzzPromise) {
    harfBuzzPromise = import('harfbuzzjs').catch((err) => {
      harfBuzzPromise = null;
      throw err;
    });
  }
  return harfBuzzPromise;
}

function toUint8Array(input: Uint8Array | ArrayBuffer): Uint8Array {
  return input instanceof Uint8Array ? input : new Uint8Array(input);
}

function isWoff1Magic(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x77 &&
    bytes[1] === 0x4f &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46
  );
}

const glyphNameMapCache = new WeakMap<Uint8Array, Map<number, string>>();

function extractGlyphNameMap(sfntBytes: Uint8Array): Map<number, string> {
  const cached = glyphNameMapCache.get(sfntBytes);
  if (cached) return cached;
  const nameMap = new Map<number, string>();
  try {
    const ab = sfntBytes.buffer.slice(
      sfntBytes.byteOffset,
      sfntBytes.byteOffset + sfntBytes.byteLength,
    );
    const parsed = opentype.parse(ab);
    const count = parsed.glyphs.length;
    for (let gid = 0; gid < count; gid += 1) {
      const glyph = parsed.glyphs.get(gid);
      if (glyph?.name) {
        nameMap.set(gid, glyph.name);
      }
    }
  } catch {
    // Fallback cleanly to HarfBuzz glyphName(gid) if opentype.js cannot inspect a binary
  }
  glyphNameMapCache.set(sfntBytes, nameMap);
  return nameMap;
}

function buildHarfBuzzFeatures(
  hb: HarfBuzzModuleApi,
  options: LocalHarfBuzzShapeOptions,
): { featureList: InstanceType<HarfBuzzModuleApi['Feature']>[]; tags: string[] } {
  const tags = options.features
    ? [...options.features]
    : options.preferAlternates
      ? [...DEFAULT_DISCRETIONARY_FEATURES, 'salt']
      : [...DEFAULT_DISCRETIONARY_FEATURES];

  const featureList: InstanceType<HarfBuzzModuleApi['Feature']>[] = [];
  const appliedTags: string[] = [];
  const seenEnabled = new Set<string>();

  for (const raw of tags) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const disableMatch = /^-([A-Za-z0-9_]{4})$|^([A-Za-z0-9_]{4})=0$/.exec(trimmed);
    if (disableMatch) {
      const tag = disableMatch[1] ?? disableMatch[2];
      featureList.push(new hb.Feature(tag, 0));
      appliedTags.push(`-${tag}`);
      continue;
    }
    const enableMatch = /^\+?([A-Za-z0-9_]{4})(?:=1)?$/.exec(trimmed);
    if (enableMatch) {
      const tag = enableMatch[1];
      if (!seenEnabled.has(tag)) {
        seenEnabled.add(tag);
        featureList.push(new hb.Feature(tag, 1));
        appliedTags.push(tag);
      }
      continue;
    }
    const parsed = hb.Feature.fromString(trimmed);
    if (parsed) {
      featureList.push(parsed);
      appliedTags.push(trimmed);
    }
  }

  for (const rawOff of options.disabledFeatures ?? []) {
    const tag = rawOff.trim();
    if (/^[A-Za-z0-9_]{4}$/.test(tag)) {
      featureList.push(new hb.Feature(tag, 0));
      appliedTags.push(`-${tag}`);
    }
  }

  return { featureList, tags: appliedTags };
}

/**
 * Shapes Arabic text against a compiled local `.otf`, `.ttf`, `.woff`, or `.woff2` binary
 * directly in the browser using lazy-loaded `harfbuzzjs` (HarfBuzz WASM).
 *
 * Returns real shaped OpenType glyph runs (`glyphId`, `glyphName`, `cluster`,
 * `xAdvance`, `yAdvance`, `xOffset`, `yOffset`) in HarfBuzz visual output order.
 */
export async function shapeTextWithLocalHarfBuzz(
  fontBytes: Uint8Array | ArrayBuffer,
  text: string,
  options: LocalHarfBuzzShapeOptions = {},
): Promise<LocalHarfBuzzShapeResult> {
  const hb = await loadHarfBuzz();
  const rawBytes = toUint8Array(fontBytes);
  const sfntBytes = isWoff2Magic(rawBytes)
    ? await decodeWoff2ToSfnt(rawBytes)
    : isWoff1Magic(rawBytes)
      ? unpackWoff1ToSfnt(rawBytes)
      : rawBytes;
  const glyphNames = extractGlyphNameMap(sfntBytes);

  const blob = new hb.Blob(sfntBytes);
  const face = new hb.Face(blob, 0);
  const upem = face.upem > 0 ? face.upem : 1000;
  const hbFont = new hb.Font(face);

  try {
    hbFont.setScale(upem, upem);

    if (options.variations) {
      const variationList = Object.entries(options.variations)
        .filter(([tag, val]) => tag.length === 4 && typeof val === 'number' && Number.isFinite(val))
        .map(([tag, val]) => new hb.Variation(tag, val));
      if (variationList.length > 0) {
        hbFont.setVariations(variationList);
      }
    }

    const { featureList, tags } = buildHarfBuzzFeatures(hb, options);
    const bidiRuns = splitIntoBidiRuns(text, 'rtl');
    const visualRuns =
      bidiRuns.length === 0
        ? [{ start: 0, end: 0, text: '', direction: 'rtl' as const, script: 'Arab' as const }]
        : orderBidiRunsVisually(bidiRuns, 'rtl');

    let totalAdvanceWidth = 0;
    const glyphs: LocalHarfBuzzGlyphRun[] = [];

    for (const run of visualRuns) {
      if (!run.text) continue;
      const buffer = new hb.Buffer();
      try {
        buffer.addText(run.text);
        buffer.setDirection(run.direction === 'ltr' ? hb.Direction.LTR : hb.Direction.RTL);
        const runScript =
          run.direction === 'ltr' && run.script === 'Latn'
            ? 'Latn'
            : (options.script ?? 'Arab');
        const runLang =
          run.direction === 'ltr' && run.script === 'Latn'
            ? 'en'
            : (options.language ?? 'ar');
        buffer.setScript(runScript);
        buffer.setLanguage(runLang);

        hb.shape(hbFont, buffer, featureList);
        const shapedRuns = buffer.getGlyphInfosAndPositions();

        for (const item of shapedRuns) {
          const glyphId = item.codepoint;
          const xAdvance = item.xAdvance ?? 0;
          const yAdvance = item.yAdvance ?? 0;
          const xOffset = item.xOffset ?? 0;
          const yOffset = item.yOffset ?? 0;
          totalAdvanceWidth += xAdvance;

          const extents = options.includeGlyphExtents ? hbFont.glyphExtents(glyphId) : undefined;
          glyphs.push({
            glyphId,
            glyphName: glyphNames.get(glyphId) ?? hbFont.glyphName(glyphId) ?? `gid${glyphId}`,
            cluster: run.start + item.cluster,
            xAdvance,
            yAdvance,
            xOffset,
            yOffset,
            ...(extents ? { extents } : {}),
          });
        }
      } finally {
        (buffer as unknown as { destroy?: () => void }).destroy?.();
      }
    }

    return {
      verifiedByHarfBuzz: true,
      shaperVersion: `HarfBuzz WASM ${hb.versionString()}`,
      unitsPerEm: upem,
      direction: 'rtl',
      script: 'arab',
      appliedFeatures: tags,
      totalAdvanceWidth,
      glyphs,
    };
  } finally {
    (hbFont as unknown as { destroy?: () => void }).destroy?.();
    (face as unknown as { destroy?: () => void }).destroy?.();
    (blob as unknown as { destroy?: () => void }).destroy?.();
  }
}
