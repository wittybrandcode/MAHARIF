import type { FontProject, GlyphDefinition, KerningClass, KerningPair } from './types';

export interface ArabicKerningTemplate {
  id: string;
  labelArabic: string;
  labelArabicCompact: string;
  labelLatin: string;
  rightProductionName: string;
  rightFallbackName?: string;
  leftProductionName: string;
  leftFallbackName?: string;
  contextWord: string;
  suggestedValue: number;
  note: string;
  noteAr: string;
}

export const ARABIC_KERNING_TEMPLATES: ArabicKerningTemplate[] = [
  {
    id: 'reh_alef',
    labelArabic: 'ر + ا',
    labelArabicCompact: 'را',
    labelLatin: 'Reh + Alef',
    rightProductionName: 'reh',
    leftProductionName: 'alef',
    contextWord: 'راجي',
    suggestedValue: -45,
    note: 'Tucks Alef stem over the descending curve of Reh.',
    noteAr: 'تقريب عمود الألف فوق انحناء ذيل الراء.',
  },
  {
    id: 'waw_alef',
    labelArabic: 'و + ا',
    labelArabicCompact: 'وا',
    labelLatin: 'Waw + Alef',
    rightProductionName: 'waw',
    leftProductionName: 'alef',
    contextWord: 'واحد',
    suggestedValue: -40,
    note: 'Tucks Alef closer to Waw tail curve.',
    noteAr: 'تقريب الألف نحو انحناء ذيل الواو.',
  },
  {
    id: 'dal_alef',
    labelArabic: 'د + ا',
    labelArabicCompact: 'دا',
    labelLatin: 'Dal + Alef',
    rightProductionName: 'dal',
    leftProductionName: 'alef',
    contextWord: 'دار',
    suggestedValue: -35,
    note: 'Closes open gap after non-left-joining Dal.',
    noteAr: 'تقليص الفراغ المفتوح بعد الدال غير المتصلة.',
  },
  {
    id: 'lam_alef_pair',
    labelArabic: 'ل + ا',
    labelArabicCompact: 'لا',
    labelLatin: 'Lam + Alef',
    rightProductionName: 'lam.init',
    rightFallbackName: 'lam',
    leftProductionName: 'alef.fina',
    leftFallbackName: 'alef',
    contextWord: 'لا',
    suggestedValue: -30,
    note: 'Harmonizes Lam-Alef pair spacing when unligated or custom-kerned.',
    noteAr: 'موازنة المسافة بين اللام والألف في التركيب الحر.',
  },
  {
    id: 'alef_hamza_waw',
    labelArabic: 'أ + و',
    labelArabicCompact: 'أو',
    labelLatin: 'Alef Hamza + Waw',
    rightProductionName: 'alefHamzaAbove',
    rightFallbackName: 'alef',
    leftProductionName: 'waw',
    contextWord: 'أوراق',
    suggestedValue: -30,
    note: 'Balances Alef Hamza vertical stem beside Waw bowl.',
    noteAr: 'موازنة عمود الألف المهموزة بجانب رأس الواو.',
  },
  {
    id: 'alef_lam',
    labelArabic: 'ا + ل',
    labelArabicCompact: 'ال',
    labelLatin: 'Alef + Lam',
    rightProductionName: 'alef',
    leftProductionName: 'lam.init',
    leftFallbackName: 'lam',
    contextWord: 'الدار',
    suggestedValue: -45,
    note: 'Vertical stem pairing at start of definite article "ال".',
    noteAr: 'توازن عمودي الألف واللام في بداية «ال» التعريف.',
  },
  {
    id: 'dal_reh',
    labelArabic: 'د + ر',
    labelArabicCompact: 'در',
    labelLatin: 'Dal + Reh',
    rightProductionName: 'dal',
    leftProductionName: 'reh',
    contextWord: 'درهم',
    suggestedValue: -55,
    note: 'Reh descender sweeps neatly under Dal elbow.',
    noteAr: 'تداخل ذيل الراء بسلاسة أسفل مرفق الدال.',
  },
  {
    id: 'reh_meem',
    labelArabic: 'ر + م',
    labelArabicCompact: 'رم',
    labelLatin: 'Reh + Meem',
    rightProductionName: 'reh',
    leftProductionName: 'meem.init',
    leftFallbackName: 'meem',
    contextWord: 'رمضان',
    suggestedValue: -50,
    note: 'Balances visual space between sub-baseline Reh and Meem.',
    noteAr: 'موازنة الفراغ البصري بين الراء والميم البادئة.',
  },
  {
    id: 'lamalef_meem',
    labelArabic: 'لا + م',
    labelArabicCompact: 'لام',
    labelLatin: 'Lam-Alef + Meem',
    rightProductionName: 'lam_alef',
    leftProductionName: 'meem.init',
    leftFallbackName: 'meem',
    contextWord: 'لامس',
    suggestedValue: -35,
    note: 'Tightens diagonal Lam-Alef exit before initial letters.',
    noteAr: 'تضييق مخرج اللام ألف المائل قبل الحروف البادئة.',
  },
  {
    id: 'zain_waw',
    labelArabic: 'ز + و',
    labelArabicCompact: 'زو',
    labelLatin: 'Zain + Waw',
    rightProductionName: 'zain',
    leftProductionName: 'waw',
    contextWord: 'زورق',
    suggestedValue: -45,
    note: 'Avoids excessive whitespace between two curved tails.',
    noteAr: 'منع اتساع الفراغ بين ذيلي الزاي والواو.',
  },
  {
    id: 'thal_alef',
    labelArabic: 'ذ + ا',
    labelArabicCompact: 'ذا',
    labelLatin: 'Thal + Alef',
    rightProductionName: 'thal',
    leftProductionName: 'alef',
    contextWord: 'ذاك',
    suggestedValue: -35,
    note: 'Balances Thal upper dot clearance beside Alef stem.',
    noteAr: 'موازنة فراغ نقطة الذال بجوار عمود الألف.',
  },
];

export interface ResolvedKerningTemplate {
  template: ArabicKerningTemplate;
  rightGlyph: GlyphDefinition;
  leftGlyph: GlyphDefinition;
  currentValue: number | null;
}

export function normalizeKerningValue(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-2000, Math.min(2000, Math.round(value)));
}

export function normalizeClassTag(name: string): string {
  const trimmed = name.trim().replace(/^@+/, '');
  return trimmed ? `@${trimmed}` : '';
}

export function makeKerningPairId(rightGlyph: string, leftGlyph: string): string {
  return `kern_${rightGlyph}__${leftGlyph}`;
}

export function findKerningPair(
  pairs: KerningPair[],
  rightGlyph: string,
  leftGlyph: string,
): KerningPair | undefined {
  return pairs.find(
    (p) => p.rightGlyph === rightGlyph && p.leftGlyph === leftGlyph,
  );
}

export function upsertKerningPair(
  pairs: KerningPair[],
  rightGlyph: string,
  leftGlyph: string,
  value: number,
): KerningPair[] {
  const right = rightGlyph.trim();
  const left = leftGlyph.trim();
  if (!right || !left) return pairs;
  const cleanValue = normalizeKerningValue(value);
  const existingIdx = pairs.findIndex(
    (p) => p.rightGlyph === right && p.leftGlyph === left,
  );

  if (existingIdx >= 0) {
    return pairs.map((p, idx) =>
      idx === existingIdx ? { ...p, value: cleanValue } : p,
    );
  }

  return [
    {
      id: makeKerningPairId(right, left),
      rightGlyph: right,
      leftGlyph: left,
      value: cleanValue,
    },
    ...pairs,
  ];
}

export function removeKerningPair(pairs: KerningPair[], pairId: string): KerningPair[] {
  return pairs.filter((p) => p.id !== pairId);
}

export function upsertKerningClass(
  classes: KerningClass[],
  rawName: string,
  members: string[],
  id?: string,
): KerningClass[] {
  const name = normalizeClassTag(rawName);
  if (!name) return classes;
  const uniqueMembers = Array.from(
    new Set(members.map((m) => m.trim()).filter(Boolean)),
  );
  const targetIdx = classes.findIndex((c) => (id ? c.id === id : c.name === name));
  if (targetIdx >= 0) {
    return classes.map((c, idx) =>
      idx === targetIdx ? { ...c, name, members: uniqueMembers } : c,
    );
  }
  return [
    ...classes,
    {
      id: id ?? `kclass_${name.slice(1)}_${Date.now().toString(36)}`,
      name,
      members: uniqueMembers,
    },
  ];
}

export function removeKerningClass(
  classes: KerningClass[],
  classId: string,
): KerningClass[] {
  return classes.filter((c) => c.id !== classId);
}

export type PairKerningResolver = (
  rightProductionName: string,
  leftProductionName: string,
) => number;

/**
 * Builds an O(1)-fast kerning resolver honoring OpenType GPOS lookup precedence:
 * 1. Exact glyph + glyph
 * 2. Exact glyph + @class
 * 3. @class + exact glyph
 * 4. @class + @class
 */
export function buildKerningLookup(
  kerningPairs: KerningPair[] = [],
  kerningClasses: KerningClass[] = [],
): PairKerningResolver {
  if (kerningPairs.length === 0) {
    return () => 0;
  }

  const exactMap = new Map<string, number>();
  const classPairs: KerningPair[] = [];

  for (const pair of kerningPairs) {
    if (!pair.rightGlyph.startsWith('@') && !pair.leftGlyph.startsWith('@')) {
      exactMap.set(`${pair.rightGlyph}|${pair.leftGlyph}`, pair.value);
    } else {
      classPairs.push(pair);
    }
  }

  const memberToClasses = new Map<string, string[]>();
  if (classPairs.length > 0 && kerningClasses.length > 0) {
    for (const cls of kerningClasses) {
      const tag = normalizeClassTag(cls.name);
      if (!tag) continue;
      for (const member of cls.members) {
        const list = memberToClasses.get(member);
        if (list) list.push(tag);
        else memberToClasses.set(member, [tag]);
      }
    }
  }

  return (rightName: string, leftName: string): number => {
    const exact = exactMap.get(`${rightName}|${leftName}`);
    if (exact !== undefined) return exact;

    if (classPairs.length === 0) return 0;

    const rightClasses = memberToClasses.get(rightName) ?? [];
    const leftClasses = memberToClasses.get(leftName) ?? [];

    // Tier 2: exact right + @leftClass
    for (const pair of classPairs) {
      if (pair.rightGlyph === rightName && leftClasses.includes(pair.leftGlyph)) {
        return pair.value;
      }
    }
    // Tier 3: @rightClass + exact left
    for (const pair of classPairs) {
      if (rightClasses.includes(pair.rightGlyph) && pair.leftGlyph === leftName) {
        return pair.value;
      }
    }
    // Tier 4: @rightClass + @leftClass
    for (const pair of classPairs) {
      if (rightClasses.includes(pair.rightGlyph) && leftClasses.includes(pair.leftGlyph)) {
        return pair.value;
      }
    }
    return 0;
  };
}

export function resolvePairKerning(
  rightProductionName: string,
  leftProductionName: string,
  kerningPairs: KerningPair[] = [],
  kerningClasses: KerningClass[] = [],
): number {
  return buildKerningLookup(kerningPairs, kerningClasses)(
    rightProductionName,
    leftProductionName,
  );
}

export function resolveArabicTemplates(
  project: FontProject,
): ResolvedKerningTemplate[] {
  const byName = new Map(project.glyphs.map((g) => [g.productionName, g]));
  const pairs = project.kerningPairs ?? [];
  const results: ResolvedKerningTemplate[] = [];

  for (const tpl of ARABIC_KERNING_TEMPLATES) {
    const rightGlyph =
      byName.get(tpl.rightProductionName) ??
      (tpl.rightFallbackName ? byName.get(tpl.rightFallbackName) : undefined);
    const leftGlyph =
      byName.get(tpl.leftProductionName) ??
      (tpl.leftFallbackName ? byName.get(tpl.leftFallbackName) : undefined);
    if (!rightGlyph || !leftGlyph) continue;
    const existing = findKerningPair(
      pairs,
      rightGlyph.productionName,
      leftGlyph.productionName,
    );
    results.push({
      template: tpl,
      rightGlyph,
      leftGlyph,
      currentValue: existing ? existing.value : null,
    });
  }
  return results;
}

/**
 * Generates an OpenType AFDKO `feature kern` snippet ready for FontTools / fontmake compilation.
 */
export function buildKerningFeaturesSnippet(
  kerningPairs: KerningPair[] = [],
  kerningClasses: KerningClass[] = [],
): string {
  const lines: string[] = [];

  for (const cls of kerningClasses) {
    if (cls.members.length === 0) continue;
    const tag = normalizeClassTag(cls.name);
    lines.push(`${tag} = [${cls.members.join(' ')}];`);
  }
  if (lines.length > 0) lines.push('');

  const tier1: KerningPair[] = [];
  const tier2: KerningPair[] = [];
  const tier3: KerningPair[] = [];
  const tier4: KerningPair[] = [];

  for (const p of kerningPairs) {
    const rCls = p.rightGlyph.startsWith('@');
    const lCls = p.leftGlyph.startsWith('@');
    if (!rCls && !lCls) tier1.push(p);
    else if (!rCls && lCls) tier2.push(p);
    else if (rCls && !lCls) tier3.push(p);
    else tier4.push(p);
  }

  // Fallback resolver excluding Tier 1 so we know whether an explicit 0u exact pair cancels a class rule
  const lowerTierResolver = buildKerningLookup([...tier2, ...tier3, ...tier4], kerningClasses);

  const orderedRules: KerningPair[] = [
    ...tier1.filter((p) => p.value !== 0 || lowerTierResolver(p.rightGlyph, p.leftGlyph) !== 0),
    ...tier2.filter((p) => p.value !== 0),
    ...tier3.filter((p) => p.value !== 0),
    ...tier4.filter((p) => p.value !== 0),
  ];

  lines.push('feature kern {');
  lines.push('  script arab;');
  lines.push('  lookup arab_kern {');
  if (orderedRules.length === 0) {
    lines.push('    # No non-zero Arabic kerning pairs defined yet');
  } else {
    for (const pair of orderedRules) {
      lines.push(`    pos ${pair.rightGlyph} ${pair.leftGlyph} ${pair.value};`);
    }
  }
  lines.push('  } arab_kern;');
  lines.push('} kern;');

  return lines.join('\n');
}
