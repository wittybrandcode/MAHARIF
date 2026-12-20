import { createDefaultGlyphMetrics } from '../fontUnits';
import type {
  BoundingBox,
  FontMetrics,
  GlyphDefinition,
  GlyphForm,
} from '../types';
import { computePathsBBox, translatePathData } from './smartGeometryHelpers';

export type MasterDotKind = 'nuqta1' | 'nuqta2' | 'nuqta3';
export type SmartDotStyle = 'diamond' | 'round' | 'square';
export type SmartDotPosition = 'above' | 'below';

export interface SmartDotLetterSpec {
  baseName: string;
  dotKind: MasterDotKind;
  position: SmartDotPosition;
  forms?: GlyphForm[];
}

export interface SmartDotFamilySpec {
  id: string;
  labelEn: string;
  labelAr: string;
  sampleChars: string;
  memberBaseNames: string[];
  dottedLetters: SmartDotLetterSpec[];
}

export const SMART_DOT_FAMILIES: SmartDotFamilySpec[] = [
  {
    id: 'beh_family',
    labelEn: 'Beh / Teh / Theh / Noon / Yeh',
    labelAr: 'عائلة الباء (ب ت ث ن ي)',
    sampleChars: 'ب ت ث ن ي',
    memberBaseNames: ['beh', 'teh', 'theh', 'noon', 'yeh'],
    dottedLetters: [
      { baseName: 'beh', dotKind: 'nuqta1', position: 'below' },
      { baseName: 'teh', dotKind: 'nuqta2', position: 'above' },
      { baseName: 'theh', dotKind: 'nuqta3', position: 'above' },
      { baseName: 'noon', dotKind: 'nuqta1', position: 'above' },
      { baseName: 'yeh', dotKind: 'nuqta2', position: 'below' },
    ],
  },
  {
    id: 'jeem_family',
    labelEn: 'Jeem / Hah / Khah',
    labelAr: 'عائلة الحاء (ج ح خ)',
    sampleChars: 'ج ح خ',
    memberBaseNames: ['jeem', 'hah', 'khah'],
    dottedLetters: [
      { baseName: 'jeem', dotKind: 'nuqta1', position: 'below' },
      { baseName: 'khah', dotKind: 'nuqta1', position: 'above' },
    ],
  },
  {
    id: 'dal_family',
    labelEn: 'Dal / Thal',
    labelAr: 'عائلة الدال (د ذ)',
    sampleChars: 'د ذ',
    memberBaseNames: ['dal', 'thal'],
    dottedLetters: [{ baseName: 'thal', dotKind: 'nuqta1', position: 'above' }],
  },
  {
    id: 'reh_family',
    labelEn: 'Reh / Zain',
    labelAr: 'عائلة الراء (ر ز)',
    sampleChars: 'ر ز',
    memberBaseNames: ['reh', 'zain'],
    dottedLetters: [{ baseName: 'zain', dotKind: 'nuqta1', position: 'above' }],
  },
  {
    id: 'seen_family',
    labelEn: 'Seen / Sheen',
    labelAr: 'عائلة السين (س ش)',
    sampleChars: 'س ش',
    memberBaseNames: ['seen', 'sheen'],
    dottedLetters: [{ baseName: 'sheen', dotKind: 'nuqta3', position: 'above' }],
  },
  {
    id: 'sad_family',
    labelEn: 'Sad / Dad',
    labelAr: 'عائلة الصاد (ص ض)',
    sampleChars: 'ص ض',
    memberBaseNames: ['sad', 'dad'],
    dottedLetters: [{ baseName: 'dad', dotKind: 'nuqta1', position: 'above' }],
  },
  {
    id: 'tah_family',
    labelEn: 'Tah / Zah',
    labelAr: 'عائلة الطاء (ط ظ)',
    sampleChars: 'ط ظ',
    memberBaseNames: ['tah', 'zah'],
    dottedLetters: [{ baseName: 'zah', dotKind: 'nuqta1', position: 'above' }],
  },
  {
    id: 'ain_family',
    labelEn: 'Ain / Ghain',
    labelAr: 'عائلة العين (ع غ)',
    sampleChars: 'ع غ',
    memberBaseNames: ['ain', 'ghain'],
    dottedLetters: [{ baseName: 'ghain', dotKind: 'nuqta1', position: 'above' }],
  },
  {
    id: 'feh_family',
    labelEn: 'Feh / Qaf',
    labelAr: 'عائلة الفاء والقاف (ف ق)',
    sampleChars: 'ف ق',
    memberBaseNames: ['feh', 'qaf'],
    dottedLetters: [
      { baseName: 'feh', dotKind: 'nuqta1', position: 'above' },
      { baseName: 'qaf', dotKind: 'nuqta2', position: 'above' },
    ],
  },
  {
    id: 'heh_family',
    labelEn: 'Heh / Teh Marbuta',
    labelAr: 'عائلة الهاء والتاء المربوطة (ه ة)',
    sampleChars: 'ه ة',
    memberBaseNames: ['heh', 'tehMarbuta'],
    dottedLetters: [{ baseName: 'tehMarbuta', dotKind: 'nuqta2', position: 'above' }],
  },
];

export const SMART_DOT_COMPONENT_PREFIX = 'comp_smartdot_';

export function extractGlyphBaseProductionName(productionName: string): string {
  return productionName.replace(/\.(init|medi|fina|isol)$/, '');
}

export function detectSmartDotFamilyForGlyph(
  glyph: GlyphDefinition,
): SmartDotFamilySpec | null {
  const baseName = extractGlyphBaseProductionName(glyph.productionName);
  return (
    SMART_DOT_FAMILIES.find((fam) => fam.memberBaseNames.includes(baseName)) ?? null
  );
}

export function findSmartDotSpecForGlyph(
  glyph: GlyphDefinition,
): { family: SmartDotFamilySpec; spec: SmartDotLetterSpec } | null {
  const baseName = extractGlyphBaseProductionName(glyph.productionName);
  for (const family of SMART_DOT_FAMILIES) {
    const spec = family.dottedLetters.find(
      (item) =>
        item.baseName === baseName &&
        (!item.forms || item.forms.includes(glyph.form)),
    );
    if (spec) return { family, spec };
  }
  return null;
}

function buildSingleDotContour(
  cx: number,
  cy: number,
  radius: number,
  style: SmartDotStyle,
): string {
  if (style === 'round') {
    const k = radius * 0.55228475;
    return [
      `M ${(cx - radius).toFixed(1)} ${cy.toFixed(1)}`,
      `C ${(cx - radius).toFixed(1)} ${(cy + k).toFixed(1)} ${(cx - k).toFixed(1)} ${(cy + radius).toFixed(1)} ${cx.toFixed(1)} ${(cy + radius).toFixed(1)}`,
      `C ${(cx + k).toFixed(1)} ${(cy + radius).toFixed(1)} ${(cx + radius).toFixed(1)} ${(cy + k).toFixed(1)} ${(cx + radius).toFixed(1)} ${cy.toFixed(1)}`,
      `C ${(cx + radius).toFixed(1)} ${(cy - k).toFixed(1)} ${(cx + k).toFixed(1)} ${(cy - radius).toFixed(1)} ${cx.toFixed(1)} ${(cy - radius).toFixed(1)}`,
      `C ${(cx - k).toFixed(1)} ${(cy - radius).toFixed(1)} ${(cx - radius).toFixed(1)} ${(cy - k).toFixed(1)} ${(cx - radius).toFixed(1)} ${cy.toFixed(1)}`,
      'Z',
    ].join(' ');
  }
  if (style === 'square') {
    const h = radius * 0.86;
    return [
      `M ${(cx - h).toFixed(1)} ${(cy - h).toFixed(1)}`,
      `L ${(cx + h).toFixed(1)} ${(cy - h).toFixed(1)}`,
      `L ${(cx + h).toFixed(1)} ${(cy + h).toFixed(1)}`,
      `L ${(cx - h).toFixed(1)} ${(cy + h).toFixed(1)}`,
      'Z',
    ].join(' ');
  }
  // Traditional calligraphic diamond (nuqta ◇) with CCW winding
  const rx = radius * 1.04;
  const ry = radius * 0.96;
  return [
    `M ${cx.toFixed(1)} ${(cy - ry).toFixed(1)}`,
    `L ${(cx + rx).toFixed(1)} ${cy.toFixed(1)}`,
    `L ${cx.toFixed(1)} ${(cy + ry).toFixed(1)}`,
    `L ${(cx - rx).toFixed(1)} ${cy.toFixed(1)}`,
    'Z',
  ].join(' ');
}

export function buildMasterDotPaths(
  kind: MasterDotKind,
  fontMetrics: FontMetrics,
  style: SmartDotStyle = 'diamond',
  customDotSize?: number,
): string[] {
  const dotSize = Math.max(
    36,
    Math.min(
      Math.round(fontMetrics.unitsPerEm * 0.24),
      Math.round(customDotSize ?? fontMetrics.unitsPerEm * 0.095),
    ),
  );
  const r = dotSize / 2;
  const gap = Math.round(dotSize * 0.24);
  const stepX = dotSize + gap;

  let rawPaths: string[] = [];
  if (kind === 'nuqta1') {
    rawPaths = [buildSingleDotContour(r, r, r, style)];
  } else if (kind === 'nuqta2') {
    rawPaths = [
      buildSingleDotContour(r, r, r, style),
      buildSingleDotContour(r + stepX, r, r, style),
    ];
  } else {
    const rowStepY = Math.round(dotSize * 0.88);
    rawPaths = [
      buildSingleDotContour(r, r, r, style),
      buildSingleDotContour(r + stepX, r, r, style),
      buildSingleDotContour(r + stepX / 2, r + rowStepY, r, style),
    ];
  }

  const rawBounds = computePathsBBox(rawPaths);
  if (!rawBounds) return rawPaths;
  return translatePathData(rawPaths, -rawBounds.minX, -rawBounds.minY);
}

const MASTER_DOT_META: Record<
  MasterDotKind,
  { arabicName: string; transliteration: string; display: string }
> = {
  nuqta1: {
    arabicName: 'نقطة مفردة (مكون)',
    transliteration: 'Nuqta Single Master',
    display: '•',
  },
  nuqta2: {
    arabicName: 'نقطتان (مكون)',
    transliteration: 'Nuqta Double Master',
    display: '••',
  },
  nuqta3: {
    arabicName: 'ثلاث نقاط (مكون)',
    transliteration: 'Nuqta Triple Master',
    display: '⁖',
  },
};

export function buildMasterDotGlyph(
  kind: MasterDotKind,
  fontMetrics: FontMetrics,
  style: SmartDotStyle = 'diamond',
  customDotSize?: number,
): GlyphDefinition {
  const now = new Date().toISOString();
  const pathData = buildMasterDotPaths(kind, fontMetrics, style, customDotSize);
  const rawBox = computePathsBBox(pathData) ?? {
    minX: 0,
    minY: 0,
    maxX: 100,
    maxY: 100,
    width: 100,
    height: 100,
  };
  const bounds: BoundingBox = {
    minX: Math.round(rawBox.minX * 100) / 100,
    minY: Math.round(rawBox.minY * 100) / 100,
    maxX: Math.round(rawBox.maxX * 100) / 100,
    maxY: Math.round(rawBox.maxY * 100) / 100,
    width: Math.max(0, Math.round(rawBox.width * 100) / 100),
    height: Math.max(0, Math.round(rawBox.height * 100) / 100),
  };
  const meta = MASTER_DOT_META[kind];
  const baseMetrics = createDefaultGlyphMetrics(fontMetrics, false);
  const adv = Math.max(80, Math.round(bounds.width + fontMetrics.unitsPerEm * 0.08));
  const lsb = Math.round((adv - bounds.width) / 2);

  return {
    id: `glyph_component_${kind}`,
    productionName: kind,
    category: 'alternates',
    baseChar: meta.display,
    referenceDisplay: meta.display,
    unicode: null,
    baseUnicode: null,
    arabicName: meta.arabicName,
    transliteration: meta.transliteration,
    joiningType: 'non_joining',
    form: 'symbol',
    openTypeFeature: null,
    required: false,
    status: 'ready',
    asset: {
      id: `asset_${kind}_${Date.now().toString(36)}`,
      originalFilename: `${kind}.svg`,
      importedAt: now,
      rawSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.ceil(bounds.width)} ${Math.ceil(bounds.height)}">${pathData.map((d) => `<path d="${d}" />`).join('')}</svg>`,
      normalizedPathData: pathData,
      fillRule: 'nonzero',
      viewBox: {
        x: bounds.minX,
        y: bounds.minY,
        width: Math.max(1, bounds.width),
        height: Math.max(1, bounds.height),
      },
      boundsInFontUnits: bounds,
      warnings: [],
    },
    components: [],
    metrics: {
      ...baseMetrics,
      advanceWidth: adv,
      leftSideBearing: lsb,
      rightSideBearing: adv - lsb - Math.round(bounds.width),
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
    },
    anchors: [],
    guides: [],
    validationIssues: [],
    notes: 'Smart Arabic Dot Master Component',
    updatedAt: now,
  };
}
