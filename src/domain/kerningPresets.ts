import { splitIntoBidiRuns, type BidiRun } from './bidiRuns';
import { findKerningPair, upsertKerningPair } from './kerningEngine';
import type { FontProject, GlyphDefinition, KerningPair } from './types';

export type KerningPresetPackId = 'non_connecting' | 'arabic_numerals' | 'arabic_punctuation';

export interface KerningPresetPairSpec {
  rightProductionName: string;
  rightFallbackName?: string;
  leftProductionName: string;
  leftFallbackName?: string;
  suggestedValue: number;
  contextWord: string;
  labelArabic: string;
  noteEn: string;
  noteAr: string;
}

export interface KerningPresetPackDefinition {
  id: KerningPresetPackId;
  titleEn: string;
  titleAr: string;
  descriptionEn: string;
  descriptionAr: string;
  pairs: readonly KerningPresetPairSpec[];
}

export const KERNING_PRESET_PACKS: readonly KerningPresetPackDefinition[] = [
  {
    id: 'non_connecting',
    titleEn: 'Non-Connecting Gaps',
    titleAr: 'الحروف غير المتصلة',
    descriptionEn: 'Right-joining letters (ا د ذ ر ز و) before initial/isolated shapes.',
    descriptionAr: 'ضبط الفراغ بعد (ا د ذ ر ز و) أمام حروف البداية والانفصال.',
    pairs: [
      { rightProductionName: 'alef', leftProductionName: 'lam.init', leftFallbackName: 'lam', suggestedValue: -45, contextWord: 'الدار', labelArabic: 'ا ← ل', noteEn: 'Definite article stem pairing', noteAr: 'توازن اللام بعد الألف' },
      { rightProductionName: 'dal', leftProductionName: 'reh', suggestedValue: -55, contextWord: 'درهم', labelArabic: 'د ← ر', noteEn: 'Reh tail tucks under Dal', noteAr: 'دخول ذيل الراء أسفل الدال' },
      { rightProductionName: 'dal', leftProductionName: 'alef', suggestedValue: -35, contextWord: 'دار', labelArabic: 'د ← ا', noteEn: 'Tightens gap after Dal', noteAr: 'تقليص الفراغ بعد الدال' },
      { rightProductionName: 'thal', leftProductionName: 'alef', suggestedValue: -35, contextWord: 'ذاك', labelArabic: 'ذ ← ا', noteEn: 'Dot clearance beside Alef', noteAr: 'موازنة نقطة الذال مع الألف' },
      { rightProductionName: 'reh', leftProductionName: 'meem.init', leftFallbackName: 'meem', suggestedValue: -50, contextWord: 'رمضان', labelArabic: 'ر ← م', noteEn: 'Balances Reh descender before Meem', noteAr: 'توازن الراء مع الميم' },
      { rightProductionName: 'reh', leftProductionName: 'beh.init', leftFallbackName: 'beh', suggestedValue: -40, contextWord: 'ربط', labelArabic: 'ر ← ب', noteEn: 'Closes open gap after Reh', noteAr: 'تقارب الراء والباء' },
      { rightProductionName: 'zain', leftProductionName: 'waw', suggestedValue: -45, contextWord: 'زورق', labelArabic: 'ز ← و', noteEn: 'Evens curved tail spacing', noteAr: 'توازن ذيل الزاي والواو' },
      { rightProductionName: 'waw', leftProductionName: 'alef', suggestedValue: -40, contextWord: 'واحد', labelArabic: 'و ← ا', noteEn: 'Tucks Alef near Waw tail', noteAr: 'تقارب الواو والألف' },
      { rightProductionName: 'waw', leftProductionName: 'noon.init', leftFallbackName: 'noon', suggestedValue: -35, contextWord: 'ونور', labelArabic: 'و ← ن', noteEn: 'Smooth rhythm after Waw', noteAr: 'إيقاع متوازن بعد الواو' },
      { rightProductionName: 'waw', leftProductionName: 'dal', suggestedValue: -35, contextWord: 'وداد', labelArabic: 'و ← د', noteEn: 'Balances two rounded bowls', noteAr: 'توازن استدارة الواو والدال' },
    ],
  },
  {
    id: 'arabic_numerals',
    titleEn: 'Arabic ↔ Numerals',
    titleAr: 'عربي ↔ أرقام',
    descriptionEn: 'Balances spacing between Arabic letters and Arabic-Indic digits (٠-٩).',
    descriptionAr: 'توازن المسافة بين الحروف العربية والأرقام الهندية/العربية (٠-٩).',
    pairs: [
      { rightProductionName: 'alef', leftProductionName: 'oneArabic', suggestedValue: -20, contextWord: 'ا١٤٤٧', labelArabic: 'ا ← ١', noteEn: 'Parallel vertical stems', noteAr: 'توازن عمود الألف مع الرقم ١' },
      { rightProductionName: 'alef', leftProductionName: 'fourArabic', suggestedValue: -25, contextWord: 'عام ٤', labelArabic: 'ا ← ٤', noteEn: 'Avoids wide top gap', noteAr: 'تقليص الفراغ العلوي' },
      { rightProductionName: 'reh', leftProductionName: 'oneArabic', suggestedValue: -35, contextWord: 'ر١٢', labelArabic: 'ر ← ١', noteEn: 'Digit sits over Reh curve', noteAr: 'توازن الرقم ١ بعد الراء' },
      { rightProductionName: 'reh', leftProductionName: 'twoArabic', suggestedValue: -30, contextWord: 'ر٢٠', labelArabic: 'ر ← ٢', noteEn: 'Smooth transition into 2', noteAr: 'انتقال بصري ناعم إلى ٢' },
      { rightProductionName: 'dal', leftProductionName: 'zeroArabic', suggestedValue: -25, contextWord: 'د٠٥', labelArabic: 'د ← ٠', noteEn: 'Tightens gap before dot zero', noteAr: 'تقارب الدال مع الصفر' },
      { rightProductionName: 'waw', leftProductionName: 'sevenArabic', suggestedValue: -30, contextWord: 'و٧', labelArabic: 'و ← ٧', noteEn: 'V-shape balances Waw tail', noteAr: 'موازنة الرقم ٧ بعد الواو' },
      { rightProductionName: 'zeroArabic', leftProductionName: 'alef', suggestedValue: -20, contextWord: '٠ا', labelArabic: '٠ ← ا', noteEn: 'Balances dot zero beside Alef', noteAr: 'توازن الصفر بجانب الألف' },
      { rightProductionName: 'oneArabic', leftProductionName: 'beh', suggestedValue: -15, contextWord: '١ب', labelArabic: '١ ← ب', noteEn: 'Clean transition after 1', noteAr: 'مسافة نظيفة بعد الرقم ١' },
      { rightProductionName: 'fourArabic', leftProductionName: 'lam', suggestedValue: -20, contextWord: '٤ل', labelArabic: '٤ ← ل', noteEn: 'Matches diagonal slope', noteAr: 'مواءمة انحناء ٤ مع اللام' },
      { rightProductionName: 'sixArabic', leftProductionName: 'waw', suggestedValue: -25, contextWord: '٦و', labelArabic: '٦ ← و', noteEn: 'Prevents gap after angled 6', noteAr: 'منع اتساع الفراغ بعد ٦' },
    ],
  },
  {
    id: 'arabic_punctuation',
    titleEn: 'Arabic ↔ Punctuation',
    titleAr: 'عربي ↔ ترقيم وأقواس',
    descriptionEn: 'Pairs letters and digits with Arabic comma, semicolon, question mark, and guillemets.',
    descriptionAr: 'ضبط الحروف مع الفاصلة والفاصلة المنقوطة وعلامة الاستفهام والأقواس «».',
    pairs: [
      { rightProductionName: 'reh', leftProductionName: 'commaArabic', suggestedValue: -45, contextWord: 'نور،', labelArabic: 'ر ← ،', noteEn: 'Pulls comma under Reh tail', noteAr: 'سحب الفاصلة قرب ذيل الراء' },
      { rightProductionName: 'waw', leftProductionName: 'commaArabic', suggestedValue: -45, contextWord: 'ضوء،', labelArabic: 'و ← ،', noteEn: 'Avoids floating comma', noteAr: 'منع ابتعاد الفاصلة بعد الواو' },
      { rightProductionName: 'dal', leftProductionName: 'commaArabic', suggestedValue: -35, contextWord: 'بعد،', labelArabic: 'د ← ،', noteEn: 'Balanced end-of-word pause', noteAr: 'وقفة متوازنة بعد الدال' },
      { rightProductionName: 'reh', leftProductionName: 'period', suggestedValue: -45, contextWord: 'دار.', labelArabic: 'ر ← .', noteEn: 'Tucks period close to Reh', noteAr: 'تقريب النقطة من الراء' },
      { rightProductionName: 'waw', leftProductionName: 'period', suggestedValue: -45, contextWord: 'نحو.', labelArabic: 'و ← .', noteEn: 'Closes space before period', noteAr: 'تقليص الفراغ قبل النقطة' },
      { rightProductionName: 'alef', leftProductionName: 'questionArabic', suggestedValue: -20, contextWord: 'هل؟', labelArabic: 'ا ← ؟', noteEn: 'Harmonizes stem & question mark', noteAr: 'توازن الألف وعلامة الاستفهام' },
      { rightProductionName: 'reh', leftProductionName: 'semicolonArabic', suggestedValue: -35, contextWord: 'أمر؛', labelArabic: 'ر ← ؛', noteEn: 'Brings semicolon closer', noteAr: 'تقريب الفاصلة المنقوطة' },
      { rightProductionName: 'guillemetRight', leftProductionName: 'alef', suggestedValue: -25, contextWord: '«ألف»', labelArabic: '» ← ا', noteEn: 'Opening Arabic quote spacing', noteAr: 'مسافة علامة الاقتباس الافتتاحية' },
      { rightProductionName: 'alef', leftProductionName: 'guillemetLeft', suggestedValue: -25, contextWord: '«نور»', labelArabic: 'ا ← «', noteEn: 'Closing Arabic quote spacing', noteAr: 'مسافة علامة الاقتباس الختامية' },
      { rightProductionName: 'emDash', leftProductionName: 'alef', suggestedValue: -20, contextWord: '— ألف', labelArabic: '— ← ا', noteEn: 'Clean dash offset before Alef', noteAr: 'توازن الشرطة الطويلة قبل الألف' },
    ],
  },
];

export interface ResolvedKerningPresetPair {
  spec: KerningPresetPairSpec;
  rightGlyph: GlyphDefinition;
  leftGlyph: GlyphDefinition;
  currentValue: number | null;
  bidiRuns: BidiRun[];
}

export interface ResolvedKerningPresetPack {
  pack: KerningPresetPackDefinition;
  items: ResolvedKerningPresetPair[];
  configuredCount: number;
  missingCount: number;
}

export function resolveKerningPresetPack(
  project: FontProject,
  packId: KerningPresetPackId,
): ResolvedKerningPresetPack {
  const pack = KERNING_PRESET_PACKS.find((p) => p.id === packId) ?? KERNING_PRESET_PACKS[0];
  const byName = new Map(project.glyphs.map((g) => [g.productionName, g]));
  const pairs = project.kerningPairs ?? [];
  const items: ResolvedKerningPresetPair[] = [];

  for (const spec of pack.pairs) {
    const rightGlyph =
      byName.get(spec.rightProductionName) ??
      (spec.rightFallbackName ? byName.get(spec.rightFallbackName) : undefined);
    const leftGlyph =
      byName.get(spec.leftProductionName) ??
      (spec.leftFallbackName ? byName.get(spec.leftFallbackName) : undefined);
    if (!rightGlyph || !leftGlyph) continue;
    const existing = findKerningPair(pairs, rightGlyph.productionName, leftGlyph.productionName);
    items.push({
      spec,
      rightGlyph,
      leftGlyph,
      currentValue: existing ? existing.value : null,
      bidiRuns: splitIntoBidiRuns(spec.contextWord, 'rtl'),
    });
  }

  const configuredCount = items.filter((i) => i.currentValue !== null).length;
  return {
    pack,
    items,
    configuredCount,
    missingCount: items.length - configuredCount,
  };
}

export function applyKerningPresetPack(
  existingPairs: KerningPair[],
  resolvedPack: ResolvedKerningPresetPack,
  options: { overwriteExisting?: boolean } = {},
): { nextPairs: KerningPair[]; addedCount: number; updatedCount: number } {
  let nextPairs = existingPairs;
  let addedCount = 0;
  let updatedCount = 0;

  for (const item of resolvedPack.items) {
    const already = findKerningPair(
      nextPairs,
      item.rightGlyph.productionName,
      item.leftGlyph.productionName,
    );
    if (already && !options.overwriteExisting) continue;
    nextPairs = upsertKerningPair(
      nextPairs,
      item.rightGlyph.productionName,
      item.leftGlyph.productionName,
      item.spec.suggestedValue,
    );
    if (already) updatedCount += 1;
    else addedCount += 1;
  }

  return { nextPairs, addedCount, updatedCount };
}
