import { strToU8, zipSync, type Zippable } from 'fflate';
import {
  buildCommercialSpecimenHtml,
  bytesToBase64,
} from './commercialSpecimenBuilder';
import {
  getCachedCompiledLocalFormats,
  setCachedCompiledLocalFormats,
  type CompiledLocalFormatMatrix,
} from './compiledMatrixCache';
import {
  buildLocalFontFilename,
  compileLocalFont,
  type LocalFontCompileOptions,
  type LocalFontCompileResult,
} from './localFontCompiler';
import {
  prepareTransientProjectForExport,
  prepareTransientProjectForExportAsync,
} from './exportPathCleaner';
import { inferWeightClassFromStyleName } from './sfnt/os2AndHeadPatcher';
import { encodeWoff2FromSfnt } from './sfnt/woff2Codec';
import { packageWoff1 } from './sfntTableWriters';
import { applyFoundryProfileToProject, type FoundryProfile } from './foundryProfiles';
import type { FontProject } from './types';
import {
  buildVariableFontFilename,
  compileLocalVariableFont,
  type VariableFontCompileResult,
} from './variable/variableFontCompiler';

export interface WebfontVariableAxisSpec {
  tag: string;
  nameEn: string;
  nameAr: string;
  minValue: number;
  defaultValue: number;
  maxValue: number;
}

export interface WebfontKitOptions {
  includeGpos?: boolean;
  includeLegacyKern?: boolean;
  includeEmptySlots?: boolean;
  removeOverlapsOnExport?: boolean;
  enableScreenHinting?: boolean;
  specimenText?: string;
  /** Include compiled Variable Font (.woff2 + .ttf) and variable @font-face when enabled on project (default: true). */
  includeVariableFont?: boolean;
  /** Non-destructively stamp a Studio Foundry Profile's metadata onto every exported font and specimen. */
  foundryProfile?: FoundryProfile | null;
}

export interface WebfontKitBuildResult {
  zipBytes: Uint8Array;
  arrayBuffer: ArrayBuffer;
  filename: string;
  slug: string;
  files: string[];
  stylesheetCss: string;
  specimenHtml: string;
  woff2Result?: LocalFontCompileResult;
  woffResult: LocalFontCompileResult;
  ttfResult: LocalFontCompileResult;
  otfResult: LocalFontCompileResult;
  vfWoff2Result?: VariableFontCompileResult;
  vfTtfResult?: VariableFontCompileResult;
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeCssString(raw: string): string {
  return raw
    .replace(/[\r\n\t\\;"'{}<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildProjectSlug(project: FontProject): string {
  const slug = `${project.metadata.familyName}-${project.metadata.styleName}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'maharif-font';
}

function resolveCssWeight(styleName: string): number {
  return inferWeightClassFromStyleName(styleName);
}

function resolveCssStyle(styleName: string): 'normal' | 'italic' | 'oblique' {
  const lower = styleName.toLowerCase();
  if (lower.includes('italic')) return 'italic';
  if (lower.includes('oblique') || lower.includes('slanted')) return 'oblique';
  return 'normal';
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export {
  getCachedCompiledLocalFormats,
  setCachedCompiledLocalFormats,
  type CompiledLocalFormatMatrix,
};

function deriveWoff1FromCompiledSfnt(
  project: FontProject,
  source: LocalFontCompileResult,
): LocalFontCompileResult {
  const woffBytes = packageWoff1(source.bytes);
  return {
    ...source,
    format: 'woff',
    bytes: woffBytes,
    arrayBuffer: woffBytes.buffer.slice(
      woffBytes.byteOffset,
      woffBytes.byteOffset + woffBytes.byteLength,
    ) as ArrayBuffer,
    filename: buildLocalFontFilename(project, 'woff'),
  };
}

export function compileAllLocalFormats(
  project: FontProject,
  options: Omit<LocalFontCompileOptions, 'format'> = {},
): Omit<CompiledLocalFormatMatrix, 'woff2'> {
  const cached = getCachedCompiledLocalFormats(project, options);
  if (cached) {
    return { otf: cached.otf, ttf: cached.ttf, woff: cached.woff };
  }

  const removeOverlapsOnExport =
    options.removeOverlapsOnExport ?? project.exportConfig?.removeOverlapsOnExport ?? true;
  const preparedProject = prepareTransientProjectForExport(project, removeOverlapsOnExport);
  const woffFlavor = options.woffFlavor ?? 'ttf';
  const baseOpts: LocalFontCompileOptions = {
    includeGdef: options.includeGdef ?? true,
    includeGpos: options.includeGpos ?? true,
    includeLegacyKern: options.includeLegacyKern ?? true,
    includeEmptySlots: options.includeEmptySlots ?? false,
    removeOverlapsOnExport: false,
    enableScreenHinting:
      options.enableScreenHinting ?? project.exportConfig?.enableScreenHinting ?? true,
    woffFlavor,
    foundryProfile: options.foundryProfile,
  };

  const otf = compileLocalFont(preparedProject, { ...baseOpts, format: 'otf' });
  const ttf = compileLocalFont(preparedProject, { ...baseOpts, format: 'ttf' });
  const woff = deriveWoff1FromCompiledSfnt(preparedProject, woffFlavor === 'otf' ? otf : ttf);

  return { otf, ttf, woff };
}

export async function compileAllLocalFormatsAsync(
  project: FontProject,
  options: Omit<LocalFontCompileOptions, 'format'> = {},
): Promise<CompiledLocalFormatMatrix> {
  const cached = getCachedCompiledLocalFormats(project, options);
  if (cached) return cached;

  const removeOverlapsOnExport =
    options.removeOverlapsOnExport ?? project.exportConfig?.removeOverlapsOnExport ?? true;
  const preparedProject = (
    await prepareTransientProjectForExportAsync(project, removeOverlapsOnExport)
  ).project;
  const woffFlavor = options.woffFlavor ?? 'ttf';
  const baseOpts: LocalFontCompileOptions = {
    includeGdef: options.includeGdef ?? true,
    includeGpos: options.includeGpos ?? true,
    includeLegacyKern: options.includeLegacyKern ?? true,
    includeEmptySlots: options.includeEmptySlots ?? false,
    removeOverlapsOnExport: false,
    enableScreenHinting:
      options.enableScreenHinting ?? project.exportConfig?.enableScreenHinting ?? true,
    woffFlavor,
    foundryProfile: options.foundryProfile,
  };

  const otf = compileLocalFont(preparedProject, { ...baseOpts, format: 'otf' });
  const ttf = compileLocalFont(preparedProject, { ...baseOpts, format: 'ttf' });
  const sourceForWoff = woffFlavor === 'otf' ? otf : ttf;
  const woff = deriveWoff1FromCompiledSfnt(preparedProject, sourceForWoff);
  const woff2Bytes = await encodeWoff2FromSfnt(sourceForWoff.bytes);
  const woff2: LocalFontCompileResult = {
    ...sourceForWoff,
    format: 'woff2',
    bytes: woff2Bytes,
    arrayBuffer: woff2Bytes.buffer.slice(
      woff2Bytes.byteOffset,
      woff2Bytes.byteOffset + woff2Bytes.byteLength,
    ) as ArrayBuffer,
    filename: buildLocalFontFilename(preparedProject, 'woff2'),
  };

  const matrix: CompiledLocalFormatMatrix = { otf, ttf, woff, woff2 };
  setCachedCompiledLocalFormats(project, options, matrix);
  return matrix;
}

export function buildWebfontStylesheet(params: {
  familyName: string;
  styleName: string;
  woff2RelPath?: string;
  woffRelPath: string;
  ttfRelPath: string;
  otfRelPath?: string;
  variableFont?: {
    vfWoff2RelPath?: string;
    vfTtfRelPath?: string;
    weightMin: number;
    weightMax: number;
    axes?: WebfontVariableAxisSpec[];
  };
}): string {
  const safeFamily = sanitizeCssString(params.familyName) || 'MAHARIF Font';
  const weight = resolveCssWeight(params.styleName);
  const style = resolveCssStyle(params.styleName);
  const sources: string[] = [];
  if (params.woff2RelPath) {
    sources.push(`url('${params.woff2RelPath}') format('woff2')`);
  }
  sources.push(`url('${params.woffRelPath}') format('woff')`);
  sources.push(`url('${params.ttfRelPath}') format('truetype')`);
  if (params.otfRelPath) {
    sources.push(`url('${params.otfRelPath}') format('opentype')`);
  }

  const lines: string[] = [
    `/* Generated by محارف · MAHARIF Font Studio (Local Compiler v2) */`,
  ];

  if (params.variableFont && (params.variableFont.vfWoff2RelPath || params.variableFont.vfTtfRelPath)) {
    const vfSources: string[] = [];
    if (params.variableFont.vfWoff2RelPath) {
      vfSources.push(`url('${params.variableFont.vfWoff2RelPath}') format('woff2-variations')`);
    }
    if (params.variableFont.vfTtfRelPath) {
      vfSources.push(`url('${params.variableFont.vfTtfRelPath}') format('truetype-variations')`);
    }
    const axisComment =
      params.variableFont.axes && params.variableFont.axes.length > 0
        ? params.variableFont.axes
            .map((a) => `${a.tag} ${Math.round(a.minValue)}–${Math.round(a.maxValue)}`)
            .join(', ')
        : `wght ${Math.round(params.variableFont.weightMin)}–${Math.round(params.variableFont.weightMax)}`;
    lines.push(
      `/* OpenType 1.9 Variable Font (${axisComment}) */`,
      `@font-face {`,
      `  font-family: '${safeFamily} VF';`,
      `  src: ${vfSources.join(',\n       ')};`,
      `  font-weight: ${Math.round(params.variableFont.weightMin)} ${Math.round(params.variableFont.weightMax)};`,
      `  font-style: ${style};`,
      `  font-display: swap;`,
      `}`,
      ``,
    );
  }

  lines.push(
    `@font-face {`,
    `  font-family: '${safeFamily}';`,
    `  src: ${sources.join(',\n       ')};`,
    `  font-weight: ${weight};`,
    `  font-style: ${style};`,
    `  font-display: swap;`,
    `}`,
    ``,
    `.maharif-specimen {`,
    `  font-family: '${params.variableFont ? `${safeFamily} VF', '${safeFamily}` : safeFamily}', system-ui, sans-serif;`,
    `  direction: rtl;`,
    `  font-feature-settings: "rlig" 1, "kern" 1, "mark" 1, "mkmk" 1;`,
    `  font-variant-ligatures: common-ligatures contextual;`,
    `}`,
    ``,
  );

  return lines.join('\n');
}

export function buildWebfontSpecimenHtml(params: {
  project: FontProject;
  familyCssName: string;
  woff2Result?: LocalFontCompileResult;
  woffResult: LocalFontCompileResult;
  ttfResult: LocalFontCompileResult;
  otfResult: LocalFontCompileResult;
  vfWoff2Result?: VariableFontCompileResult;
  vfTtfResult?: VariableFontCompileResult;
  weightRange?: { min: number; defaultVal: number; max: number };
  axes?: WebfontVariableAxisSpec[];
  specimenText?: string;
}): string {
  const {
    project,
    familyCssName,
    woff2Result,
    woffResult,
    ttfResult,
    otfResult,
    vfWoff2Result,
    vfTtfResult,
    weightRange,
  } = params;
  const safeTitle = escapeHtml(`${project.metadata.familyName} ${project.metadata.styleName}`.trim() || 'MAHARIF Font');
  const safeDesigner = escapeHtml(project.metadata.designer || 'MAHARIF Studio');
  const safeVersion = escapeHtml(project.metadata.version || '1.000');
  const safeSample = escapeHtml(
    params.specimenText?.trim() || 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ ، لا إله إلا الله',
  );
  const safeCssFamily = sanitizeCssString(familyCssName) || 'MAHARIF Font';
  const hasVf = Boolean(vfWoff2Result || vfTtfResult);
  const activeCssFamily = hasVf ? `${safeCssFamily} VF', '${safeCssFamily}` : safeCssFamily;

  const vfAxes: WebfontVariableAxisSpec[] = hasVf
    ? params.axes && params.axes.length > 0
      ? params.axes
      : [
          {
            tag: 'wght',
            nameEn: 'Weight',
            nameAr: 'الوزن',
            minValue: Math.round(weightRange?.min ?? 300),
            defaultValue: Math.round(weightRange?.defaultVal ?? 400),
            maxValue: Math.round(weightRange?.max ?? 900),
          },
        ]
    : [];

  const initialVariationCss = vfAxes
    .map((a) => `"${a.tag}" ${Math.round(a.defaultValue)}`)
    .join(', ');
  const axesMetaText = vfAxes
    .map((a) => `${a.tag} ${Math.round(a.minValue)}–${Math.round(a.maxValue)}`)
    .join(' · ');

  const axisControlsHtml = vfAxes
    .map((axis) => {
      const safeTag = escapeHtml(axis.tag);
      const safeLabelAr = escapeHtml(axis.nameAr || axis.nameEn);
      const safeLabelEn = escapeHtml(axis.nameEn || axis.tag);
      const min = Math.round(axis.minValue);
      const def = Math.round(axis.defaultValue);
      const max = Math.round(axis.maxValue);
      const inputId = axis.tag === 'wght' ? 'weightRange' : `axisRange_${safeTag}`;
      const valId = axis.tag === 'wght' ? 'weightVal' : `axisVal_${safeTag}`;
      return `<label>${safeLabelAr} / ${safeLabelEn} (<code>${safeTag}</code>):
          <input id="${inputId}" class="axis-range" data-axis="${safeTag}" data-val-id="${valId}" type="range" min="${min}" max="${max}" step="1" value="${def}" />
          <span id="${valId}">${def}</span>
        </label>`;
    })
    .join('\n        ');

  const resultRows: Array<{
    format: string;
    filename: string;
    bytes: Uint8Array;
    outlinedCount: number;
    glyphCount: number;
    gsubRulesCount: number;
    hasGpos: boolean;
    gpos: { features: string[] };
    tables: string[];
  }> = [
    ...(vfWoff2Result ? [vfWoff2Result] : []),
    ...(vfTtfResult ? [vfTtfResult] : []),
    otfResult,
    ttfResult,
    woffResult,
    ...(woff2Result ? [woff2Result] : []),
  ];
  const rows = resultRows
    .map(
      (res) => `
      <tr>
        <td><code>.${escapeHtml(res.format.toUpperCase())}</code></td>
        <td><code>${escapeHtml(res.filename)}</code></td>
        <td>${escapeHtml(formatByteSize(res.bytes.byteLength))}</td>
        <td>${res.outlinedCount} / ${res.glyphCount}</td>
        <td>${res.gsubRulesCount}</td>
        <td>${res.hasGpos ? escapeHtml(res.gpos.features.join(', ')) : '—'}</td>
        <td><code>${escapeHtml(res.tables.join(' '))}</code></td>
      </tr>`,
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle} — محارف | MAHARIF Webfont Specimen</title>
  <link rel="stylesheet" href="./stylesheet.css" />
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 32px 20px;
      background: #111214;
      color: #F3F5F8;
      font-family: system-ui, -apple-system, sans-serif;
      line-height: 1.6;
    }
    main { max-width: 980px; margin: 0 auto; display: grid; gap: 20px; }
    header, section {
      background: #15171B;
      border: 1px solid #24272F;
      border-radius: 6px;
      padding: 20px;
    }
    .meta { color: #8C93A0; font-size: 13px; font-family: ui-monospace, monospace; }
    .specimen-box {
      font-family: '${activeCssFamily}', serif;
      font-size: 56px;
      line-height: 1.65;
      padding: 24px 16px;
      background: #0E1013;
      border: 1px solid #20232B;
      border-radius: 6px;
      font-feature-settings: "rlig" 1, "kern" 1, "mark" 1, "mkmk" 1;
      ${hasVf && initialVariationCss ? `font-variation-settings: ${initialVariationCss};` : ''}
      word-break: break-word;
    }
    .controls {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
      margin-bottom: 14px;
      font-size: 13px;
      color: #CBD2DF;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
      direction: ltr;
      text-align: left;
    }
    th, td {
      padding: 8px 10px;
      border-bottom: 1px solid #20232B;
      vertical-align: top;
    }
    th { color: #8C93A0; font-weight: 600; }
    code { color: #93C5FD; font-family: ui-monospace, monospace; }
  </style>
</head>
<body>
  <main>
    <header>
      <h1 style="margin:0 0 6px;font-size:20px;">${safeTitle}${hasVf ? ' — Variable Font' : ''}</h1>
      <div class="meta">MAHARIF Webfont Kit · Designer: ${safeDesigner} · v${safeVersion} · ${project.metrics.unitsPerEm} UPM${hasVf && axesMetaText ? ` · ${escapeHtml(axesMetaText)}` : ''}</div>
    </header>

    <section>
      <div class="controls">
        <label>حجم العرض / Size:
          <input id="sizeRange" type="range" min="24" max="110" value="56" />
          <span id="sizeVal">56px</span>
        </label>
        ${axisControlsHtml}
        <label><input type="checkbox" class="feat" value="rlig" checked /> <code>rlig</code></label>
        <label><input type="checkbox" class="feat" value="kern" checked /> <code>kern</code></label>
        <label><input type="checkbox" class="feat" value="mark" checked /> <code>mark</code></label>
        <label><input type="checkbox" class="feat" value="mkmk" checked /> <code>mkmk</code></label>
      </div>
      <div id="specimen" class="specimen-box" contenteditable="true" spellcheck="false">${safeSample}</div>
    </section>

    <section>
      <h2 style="margin:0 0 12px;font-size:15px;">Compiled Binary Matrix</h2>
      <table>
        <thead>
          <tr>
            <th>Format</th>
            <th>Filename</th>
            <th>Size</th>
            <th>Glyphs</th>
            <th>GSUB Rules</th>
            <th>GPOS Features</th>
            <th>SFNT Tables</th>
          </tr>
        </thead>
        <tbody>
          ${rows}
        </tbody>
      </table>
    </section>
  </main>

  <script>
    const specimen = document.getElementById('specimen');
    const range = document.getElementById('sizeRange');
    const sizeVal = document.getElementById('sizeVal');
    const axisRanges = Array.from(document.querySelectorAll('.axis-range'));
    const feats = Array.from(document.querySelectorAll('.feat'));
    function updateFeatures() {
      const list = [];
      for (const el of feats) {
        list.push('"' + el.value + '" ' + (el.checked ? '1' : '0'));
      }
      specimen.style.fontFeatureSettings = list.join(', ');
    }
    function updateVariations() {
      if (axisRanges.length === 0) return;
      const parts = [];
      for (const el of axisRanges) {
        const tag = el.getAttribute('data-axis');
        const valId = el.getAttribute('data-val-id');
        const valEl = valId ? document.getElementById(valId) : null;
        if (valEl) valEl.textContent = el.value;
        if (tag) {
          parts.push('"' + tag + '" ' + el.value);
          if (tag === 'wght') {
            specimen.style.fontWeight = el.value;
          }
        }
      }
      specimen.style.fontVariationSettings = parts.join(', ');
    }
    range.addEventListener('input', () => {
      specimen.style.fontSize = range.value + 'px';
      sizeVal.textContent = range.value + 'px';
    });
    axisRanges.forEach((el) => el.addEventListener('input', updateVariations));
    feats.forEach((el) => el.addEventListener('change', updateFeatures));
  </script>
</body>
</html>
`;
}

/**
 * Builds a complete, self-contained Webfont Kit ZIP archive (`.woff`, `.ttf`, `.otf`,
 * `stylesheet.css`, `specimen.html`, `README.txt`) in the browser.
 */
export function buildWebfontKit(
  rawProject: FontProject,
  options: WebfontKitOptions = {},
): WebfontKitBuildResult {
  const project = options.foundryProfile
    ? applyFoundryProfileToProject(rawProject, options.foundryProfile)
    : rawProject;
  const slug = buildProjectSlug(project);
  const compiled = compileAllLocalFormats(project, {
    includeGdef: true,
    includeGpos: options.includeGpos ?? true,
    includeLegacyKern: options.includeLegacyKern ?? true,
    includeEmptySlots: options.includeEmptySlots ?? false,
    removeOverlapsOnExport:
      options.removeOverlapsOnExport ?? project.exportConfig?.removeOverlapsOnExport ?? true,
    enableScreenHinting:
      options.enableScreenHinting ?? project.exportConfig?.enableScreenHinting ?? true,
  });

  const woffRelPath = `fonts/${compiled.woff.filename}`;
  const ttfRelPath = `fonts/${compiled.ttf.filename}`;
  const otfRelPath = `fonts/${compiled.otf.filename}`;

  const familyCssName =
    sanitizeCssString(project.metadata.familyName) || 'MAHARIF Font';

  const stylesheetCss = buildWebfontStylesheet({
    familyName: familyCssName,
    styleName: project.metadata.styleName,
    woffRelPath: `./${woffRelPath}`,
    ttfRelPath: `./${ttfRelPath}`,
    otfRelPath: `./${otfRelPath}`,
  });

  const specimenHtml = buildWebfontSpecimenHtml({
    project,
    familyCssName,
    woffResult: compiled.woff,
    ttfResult: compiled.ttf,
    otfResult: compiled.otf,
    specimenText: options.specimenText,
  });

  const printSpecimenHtml = buildCommercialSpecimenHtml(project, {
    embeddedTtfBase64: bytesToBase64(compiled.ttf.bytes),
  });

  const readmeTxt = [
    `MAHARIF | محارف — Webfont & Desktop Font Kit`,
    `==============================================`,
    `Family: ${project.metadata.familyName}`,
    `Style: ${project.metadata.styleName}`,
    `Version: ${project.metadata.version}`,
    `Units Per Em: ${project.metrics.unitsPerEm}`,
    `Compiled At: ${new Date().toISOString()}`,
    ``,
    `Included Files:`,
    `  - ${woffRelPath} (${formatByteSize(compiled.woff.bytes.byteLength)}) — WOFF 1.0 Webfont`,
    `  - ${ttfRelPath} (${formatByteSize(compiled.ttf.bytes.byteLength)}) — TrueType Desktop/Web`,
    `  - ${otfRelPath} (${formatByteSize(compiled.otf.bytes.byteLength)}) — OpenType CFF`,
    `  - stylesheet.css — Ready-to-use @font-face rule`,
    `  - specimen.html — Interactive RTL Arabic OpenType specimen`,
    `  - print-specimen.html — Print-ready A4 PDF commercial specimen & Glyph Map`,
    ``,
    `OpenType Summary:`,
    `  - Outlined Glyphs: ${compiled.ttf.outlinedCount} / ${compiled.ttf.glyphCount} total`,
    `  - GSUB Rules: ${compiled.ttf.gsubRulesCount}`,
    `  - GPOS Features: ${compiled.ttf.gpos.features.length > 0 ? compiled.ttf.gpos.features.join(', ') : 'none'}`,
    `  - SFNT Tables (TTF): ${compiled.ttf.tables.join(', ')}`,
    ``,
  ].join('\n');

  const zipTree: Zippable = {
    [woffRelPath]: [compiled.woff.bytes, { level: 0 }], // Already zlib-compressed inside WOFF1
    [ttfRelPath]: [compiled.ttf.bytes, { level: 6 }],
    [otfRelPath]: [compiled.otf.bytes, { level: 6 }],
    'stylesheet.css': [strToU8(stylesheetCss), { level: 6 }],
    'specimen.html': [strToU8(specimenHtml), { level: 6 }],
    'print-specimen.html': [strToU8(printSpecimenHtml), { level: 6 }],
    'README.txt': [strToU8(readmeTxt), { level: 6 }],
  };

  const zipBytes = zipSync(zipTree);
  const arrayBuffer = zipBytes.buffer.slice(
    zipBytes.byteOffset,
    zipBytes.byteOffset + zipBytes.byteLength,
  ) as ArrayBuffer;

  return {
    zipBytes,
    arrayBuffer,
    filename: `${slug}-webfont-kit.zip`,
    slug,
    files: Object.keys(zipTree),
    stylesheetCss,
    specimenHtml,
    woffResult: compiled.woff,
    ttfResult: compiled.ttf,
    otfResult: compiled.otf,
  };
}

/**
 * Builds the complete Webfont Kit ZIP archive including Brotli-compressed `.woff2`
 * (`@font-face` prioritizing `format('woff2')` first), `.woff`, `.ttf`, `.otf`,
 * `stylesheet.css`, `specimen.html`, and `README.txt`.
 */
export async function buildWebfontKitAsync(
  rawProject: FontProject,
  options: WebfontKitOptions = {},
): Promise<WebfontKitBuildResult> {
  const project = options.foundryProfile
    ? applyFoundryProfileToProject(rawProject, options.foundryProfile)
    : rawProject;
  const slug = buildProjectSlug(project);
  const compiled = await compileAllLocalFormatsAsync(project, {
    includeGdef: true,
    includeGpos: options.includeGpos ?? true,
    includeLegacyKern: options.includeLegacyKern ?? true,
    includeEmptySlots: options.includeEmptySlots ?? false,
    removeOverlapsOnExport:
      options.removeOverlapsOnExport ?? project.exportConfig?.removeOverlapsOnExport ?? true,
    enableScreenHinting:
      options.enableScreenHinting ?? project.exportConfig?.enableScreenHinting ?? true,
  });

  const shouldIncludeVf =
    options.includeVariableFont !== false && Boolean(project.variableFont?.enabled);

  let vfTtfResult: VariableFontCompileResult | undefined;
  let vfWoff2Result: VariableFontCompileResult | undefined;
  if (shouldIncludeVf) {
    try {
      vfTtfResult = compileLocalVariableFont(project, {
        format: 'vf-ttf',
        includeGdef: true,
        includeGpos: options.includeGpos ?? true,
        includeLegacyKern: options.includeLegacyKern ?? true,
        includeEmptySlots: options.includeEmptySlots ?? false,
      });
      const vfWoff2Bytes = await encodeWoff2FromSfnt(vfTtfResult.bytes);
      vfWoff2Result = {
        ...vfTtfResult,
        format: 'vf-woff2',
        bytes: vfWoff2Bytes,
        arrayBuffer: vfWoff2Bytes.buffer.slice(
          vfWoff2Bytes.byteOffset,
          vfWoff2Bytes.byteOffset + vfWoff2Bytes.byteLength,
        ) as ArrayBuffer,
        filename: buildVariableFontFilename(project, 'vf-woff2'),
      };
    } catch {
      vfTtfResult = undefined;
      vfWoff2Result = undefined;
    }
  }

  const vfAxesSpec: WebfontVariableAxisSpec[] | undefined = project.variableFont?.axes.map((a) => ({
    tag: a.tag,
    nameEn: a.nameEn,
    nameAr: a.nameAr,
    minValue: a.minValue,
    defaultValue: a.defaultValue,
    maxValue: a.maxValue,
  }));
  const wghtAxis = project.variableFont?.axes.find((a) => a.tag === 'wght') ?? project.variableFont?.axes[0];
  const vfWoff2RelPath = vfWoff2Result ? `fonts/${vfWoff2Result.filename}` : undefined;
  const vfTtfRelPath = vfTtfResult ? `fonts/${vfTtfResult.filename}` : undefined;

  const woff2RelPath = `fonts/${compiled.woff2.filename}`;
  const woffRelPath = `fonts/${compiled.woff.filename}`;
  const ttfRelPath = `fonts/${compiled.ttf.filename}`;
  const otfRelPath = `fonts/${compiled.otf.filename}`;

  const familyCssName =
    sanitizeCssString(project.metadata.familyName) || 'MAHARIF Font';

  const stylesheetCss = buildWebfontStylesheet({
    familyName: familyCssName,
    styleName: project.metadata.styleName,
    woff2RelPath: `./${woff2RelPath}`,
    woffRelPath: `./${woffRelPath}`,
    ttfRelPath: `./${ttfRelPath}`,
    otfRelPath: `./${otfRelPath}`,
    variableFont:
      vfWoff2RelPath || vfTtfRelPath
        ? {
            vfWoff2RelPath: vfWoff2RelPath ? `./${vfWoff2RelPath}` : undefined,
            vfTtfRelPath: vfTtfRelPath ? `./${vfTtfRelPath}` : undefined,
            weightMin: wghtAxis?.minValue ?? 300,
            weightMax: wghtAxis?.maxValue ?? 900,
            axes: vfAxesSpec,
          }
        : undefined,
  });

  const specimenHtml = buildWebfontSpecimenHtml({
    project,
    familyCssName,
    woff2Result: compiled.woff2,
    woffResult: compiled.woff,
    ttfResult: compiled.ttf,
    otfResult: compiled.otf,
    vfWoff2Result,
    vfTtfResult,
    weightRange: wghtAxis
      ? { min: wghtAxis.minValue, defaultVal: wghtAxis.defaultValue, max: wghtAxis.maxValue }
      : undefined,
    axes: vfAxesSpec,
    specimenText: options.specimenText,
  });

  const printSpecimenHtml = buildCommercialSpecimenHtml(project, {
    embeddedWoff2Base64: bytesToBase64(compiled.woff2.bytes),
  });

  const vfAxesReadme = vfAxesSpec?.map((a) => `${a.tag} (${a.minValue}–${a.maxValue})`).join(', ');
  const readmeTxt = [
    `MAHARIF | محارف — Webfont & Desktop Font Kit`,
    `==============================================`,
    `Family: ${project.metadata.familyName}`,
    `Style: ${project.metadata.styleName}`,
    `Version: ${project.metadata.version}`,
    `Units Per Em: ${project.metrics.unitsPerEm}`,
    `Compiled At: ${new Date().toISOString()}`,
    ``,
    `Included Files:`,
    ...(vfWoff2Result && vfWoff2RelPath
      ? [`  - ${vfWoff2RelPath} (${formatByteSize(vfWoff2Result.bytes.byteLength)}) — Variable Font WOFF 2.0 (Brotli)`]
      : []),
    ...(vfTtfResult && vfTtfRelPath
      ? [`  - ${vfTtfRelPath} (${formatByteSize(vfTtfResult.bytes.byteLength)}) — Variable Font TrueType`]
      : []),
    `  - ${woff2RelPath} (${formatByteSize(compiled.woff2.bytes.byteLength)}) — WOFF 2.0 (Brotli) Webfont`,
    `  - ${woffRelPath} (${formatByteSize(compiled.woff.bytes.byteLength)}) — WOFF 1.0 Webfont`,
    `  - ${ttfRelPath} (${formatByteSize(compiled.ttf.bytes.byteLength)}) — TrueType Desktop/Web`,
    `  - ${otfRelPath} (${formatByteSize(compiled.otf.bytes.byteLength)}) — OpenType CFF`,
    `  - stylesheet.css — Ready-to-use @font-face rule${vfWoff2Result ? ' (including Variable Font woff2-variations)' : ''}`,
    `  - specimen.html — Interactive RTL Arabic OpenType specimen${vfWoff2Result ? ` with live sliders (${vfAxesReadme || 'wght'})` : ''}`,
    `  - print-specimen.html — Print-ready A4 PDF commercial specimen & Glyph Map`,
    ``,
    `OpenType Summary:`,
    `  - Outlined Glyphs: ${compiled.ttf.outlinedCount} / ${compiled.ttf.glyphCount} total`,
    `  - GSUB Rules: ${compiled.ttf.gsubRulesCount}`,
    `  - GPOS Features: ${compiled.ttf.gpos.features.length > 0 ? compiled.ttf.gpos.features.join(', ') : 'none'}`,
    `  - SFNT Tables (TTF): ${compiled.ttf.tables.join(', ')}`,
    ...(vfTtfResult ? [`  - Variable Font Axes: ${vfAxesReadme || 'wght'}`, `  - Variable Font Tables: ${vfTtfResult.tables.join(', ')}`] : []),
    ``,
  ].join('\n');

  const zipTree: Zippable = {
    ...(vfWoff2Result && vfWoff2RelPath ? { [vfWoff2RelPath]: [vfWoff2Result.bytes, { level: 0 }] } : {}),
    ...(vfTtfResult && vfTtfRelPath ? { [vfTtfRelPath]: [vfTtfResult.bytes, { level: 6 }] } : {}),
    [woff2RelPath]: [compiled.woff2.bytes, { level: 0 }], // Already Brotli-compressed inside WOFF2
    [woffRelPath]: [compiled.woff.bytes, { level: 0 }], // Already zlib-compressed inside WOFF1
    [ttfRelPath]: [compiled.ttf.bytes, { level: 6 }],
    [otfRelPath]: [compiled.otf.bytes, { level: 6 }],
    'stylesheet.css': [strToU8(stylesheetCss), { level: 6 }],
    'specimen.html': [strToU8(specimenHtml), { level: 6 }],
    'print-specimen.html': [strToU8(printSpecimenHtml), { level: 6 }],
    'README.txt': [strToU8(readmeTxt), { level: 6 }],
  };

  const zipBytes = zipSync(zipTree);
  const arrayBuffer = zipBytes.buffer.slice(
    zipBytes.byteOffset,
    zipBytes.byteOffset + zipBytes.byteLength,
  ) as ArrayBuffer;

  return {
    zipBytes,
    arrayBuffer,
    filename: `${slug}-webfont-kit.zip`,
    slug,
    files: Object.keys(zipTree),
    stylesheetCss,
    specimenHtml,
    woff2Result: compiled.woff2,
    woffResult: compiled.woff,
    ttfResult: compiled.ttf,
    otfResult: compiled.otf,
    vfWoff2Result,
    vfTtfResult,
  };
}
