import { strToU8, zipSync } from 'fflate';
import type { FontProject, GlyphDefinition } from '../types';
import { buildBridgeManifestForSelection } from './bridgeMath';
import { selectGlyphsForBridge } from './bridgeSelection';
import type { BridgeKitOptions, BridgeManifestV1 } from './bridgeTypes';
import { generateCreateArtboardsJsx } from './jsxCreateArtboardsGenerator';
import { generateExportToMaharifJsx } from './jsxExportToMaharifGenerator';

export interface BuiltIllustratorKit {
  zipBytes: Uint8Array;
  filename: string;
  manifest: BridgeManifestV1;
  glyphs: GlyphDefinition[];
  createArtboardsJsx: string;
  exportToMaharifJsx: string;
  readmeText: string;
}

function buildReadmeText(manifest: BridgeManifestV1): string {
  return [
    '========================================================================',
    `MAHARIF — Adobe Illustrator Bridge Kit (${manifest.projectName})`,
    '========================================================================',
    '',
    `Master: ${manifest.masterLabel}`,
    `Units Per Em: ${manifest.unitsPerEm} (1 pt = 1 font unit)`,
    `Artboard Height: ${manifest.artboard.height} pt | Baseline from Top: ${manifest.artboard.baselineFromTop} pt`,
    `Included Glyphs: ${manifest.glyphs.length}`,
    '',
    '--- ENGLISH WORKFLOW ---',
    '1. Unzip this folder.',
    '2. Open Adobe Illustrator -> File -> Scripts -> Other Script...',
    '3. Select "01_Create_MAHARIF_Artboards.jsx" to build all artboards & metric guides.',
    '4. Draw or refine vector outlines inside the "_GLYPHS" layer (keep _MAHARIF_GUIDES locked).',
    '   Tip: Resize an artboard width to adjust Advance Width, or place named dots in "_ANCHORS" (top/bottom/entry/exit).',
    '5. Run File -> Scripts -> Other Script... -> "02_Export_To_MAHARIF.jsx".',
    '6. Drag & drop the exported "MAHARIF_Sync_Export" folder back into MAHARIF -> AI Bridge tab.',
    '   Note: Large fonts (e.g. 2048 UPM) may export as part1..part4 — drop the entire folder once to merge all parts automatically.',
    '',
    '--- دليل الاستخدام بالعربية ---',
    '1. فك ضغط هذا الملف المضغوط.',
    '2. افتح Adobe Illustrator ثم من القائمة: File -> Scripts -> Other Script...',
    '3. اختر "01_Create_MAHARIF_Artboards.jsx" لبناء الكراسة والألواح وخطوط المقاييس تلقائياً.',
    '4. ارسم أو عدّل الحروف داخل طبقة "_GLYPHS" (اترك طبقة "_MAHARIF_GUIDES" مقفلة).',
    '   ملاحظة: عرض اللوح يحدد Advance Width تلقائياً، ويمكنك وضع نقاط مسمّاة داخل "_ANCHORS" للمرتكزات.',
    '5. عند الانتهاء شغّل "02_Export_To_MAHARIF.jsx" واختر مجلد الحفظ.',
    '6. اسحب مجلد "MAHARIF_Sync_Export" وأفلته داخل تبويب "جسر Illustrator" في محارف لمزامنة الحروف تلقائياً.',
    '   ملاحظة: الخطوط الكبيرة (مثل 2048 UPM) قد تُقسّم إلى part1..part4 — اسحب المجلد الكامل دفعة واحدة لدمجها تلقائياً.',
    '',
  ].join('\n');
}

/**
 * Packages the complete Adobe Illustrator Bridge Kit `.zip` archive in-browser using `fflate`.
 */
export function buildIllustratorBridgeKit(
  project: FontProject,
  options: BridgeKitOptions,
): BuiltIllustratorKit {
  const glyphs = selectGlyphsForBridge(project, {
    scope: options.scope,
    category: options.category,
    customGlyphIds: options.customGlyphIds,
  });

  const manifest = buildBridgeManifestForSelection(
    project,
    glyphs,
    options.scope,
    options.masterId,
  );

  const createArtboardsJsx = generateCreateArtboardsJsx(project, glyphs, manifest, options);
  const exportToMaharifJsx = generateExportToMaharifJsx(manifest);
  const readmeText = buildReadmeText(manifest);
  const manifestJson = JSON.stringify(manifest, null, 2);

  const safeFamily = (project.metadata.familyName || 'MAHARIF_Font')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'MAHARIF_Font';
  const rootDir = `${safeFamily}_Illustrator_Bridge`;

  const zipBytes = zipSync(
    {
      [`${rootDir}/01_Create_MAHARIF_Artboards.jsx`]: strToU8(createArtboardsJsx),
      [`${rootDir}/02_Export_To_MAHARIF.jsx`]: strToU8(exportToMaharifJsx),
      [`${rootDir}/maharif-bridge.v1.json`]: strToU8(manifestJson),
      [`${rootDir}/README_HOW_TO_USE.txt`]: strToU8(readmeText),
    },
    { level: 6 },
  );

  return {
    zipBytes,
    filename: `${rootDir}.zip`,
    manifest,
    glyphs,
    createArtboardsJsx,
    exportToMaharifJsx,
    readmeText,
  };
}
