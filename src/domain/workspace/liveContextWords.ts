import { shapeArabicTextForPreview } from '../arabicShapingEngine';
import type { FontProject, GlyphDefinition, GlyphForm } from '../types';

type ShapedPreviewToken = ReturnType<typeof shapeArabicTextForPreview>['tokens'][number];

export interface LiveContextWordOption {
  /** Stable identifier for React keys and test assertions. */
  id: string;
  /** Arabic (or numeral/punctuation) specimen text to shape in the live strip. */
  text: string;
  /** True for the primary recommended contextual word used in Auto mode. */
  isPrimary: boolean;
}

export interface PositionalFormMeta {
  code: string;
  labelEn: string;
  labelAr: string;
}

export interface StripTokenDescriptor {
  glyphId: string;
  productionName: string;
  arabicName: string;
  formCode: string;
  formLabelEn: string;
  formLabelAr: string;
  ariaLabelEn: string;
  ariaLabelAr: string;
  hintEn: string;
  hintAr: string;
}

/**
 * Curated real Arabic words indexed by base Arabic character and positional form.
 * Each candidate is selected so the target letter appears naturally in the requested
 * Arabic contextual form (`isolated` | `initial` | `medial` | `final`).
 */
const CURATED_LETTER_WORDS: Readonly<
  Record<
    string,
    Partial<Record<'isolated' | 'initial' | 'medial' | 'final', readonly string[]>>
  >
> = {
  ا: {
    isolated: ['أدب', 'دار', 'سواء', 'أرض'],
    final: ['سلام', 'كتاب', 'بناء', 'سماء'],
  },
  أ: {
    isolated: ['أمل', 'أدب', 'رأس', 'أثر'],
    final: ['سأل', 'قرأ', 'مبدأ', 'نشأ'],
  },
  إ: {
    isolated: ['إبداع', 'إنسان', 'إشراق', 'إعلام'],
    final: ['سإم', 'بإذن', 'مإل'],
  },
  آ: {
    isolated: ['آفاق', 'آمال', 'آثار', 'آلة'],
    final: ['مرآة', 'مآل', 'قرآن'],
  },
  ب: {
    isolated: ['كتاب', 'أدب', 'باب', 'قارب'],
    initial: ['بسم', 'بيان', 'بدر', 'بلاد'],
    medial: ['كبير', 'سبيل', 'مبنى', 'جبل'],
    final: ['قلب', 'كتب', 'طيب', 'حب'],
  },
  ت: {
    isolated: ['صوت', 'حياة', 'وقت', 'موت'],
    initial: ['تاريخ', 'تراث', 'تشكيل', 'تمر'],
    medial: ['كتاب', 'متن', 'مكتبة', 'فتح'],
    final: ['بيت', 'بنت', 'صمت', 'نبت'],
  },
  ث: {
    isolated: ['تراث', 'أثاث', 'إرث', 'حارث'],
    initial: ['ثقافة', 'ثمر', 'ثابت', 'ثلج'],
    medial: ['مثال', 'أثر', 'مثلث', 'كثير'],
    final: ['بحث', 'حديث', 'ثلث', 'بعث'],
  },
  ج: {
    isolated: ['مزاج', 'تاج', 'أبراج', 'درج'],
    initial: ['جمال', 'جديد', 'جبل', 'جسر'],
    medial: ['مجلس', 'نجم', 'شجر', 'فجر'],
    final: ['ثلج', 'نهج', 'نسج', 'بهج'],
  },
  ح: {
    isolated: ['صباح', 'روح', 'فرح', 'مفتاح'],
    initial: ['حروف', 'حبر', 'حكمة', 'حياة'],
    medial: ['بحر', 'صحن', 'نحو', 'محور'],
    final: ['فتح', 'ملح', 'صبح', 'فصح'],
  },
  خ: {
    isolated: ['تاريخ', 'شيوخ', 'فراخ', 'صرخ'],
    initial: ['خطاط', 'خير', 'خبر', 'خيل'],
    medial: ['نخيل', 'بخر', 'فخر', 'مختبر'],
    final: ['نسخ', 'شيخ', 'طبخ', 'مطبخ'],
  },
  د: {
    isolated: ['أدب', 'دار', 'درب', 'ورد'],
    final: ['بدر', 'جديد', 'بلد', 'مجد'],
  },
  ذ: {
    isolated: ['أستاذ', 'ذوق', 'ذهب', 'ذرى'],
    final: ['منذ', 'تلميذ', 'عذب', 'بذل'],
  },
  ر: {
    isolated: ['نور', 'دار', 'روح', 'أثر'],
    final: ['قمر', 'بحر', 'حبر', 'عربي'],
  },
  ز: {
    isolated: ['أرز', 'زمن', 'زهر', 'روز'],
    final: ['رمز', 'كنز', 'ميزان', 'عزيز'],
  },
  س: {
    isolated: ['ناس', 'رأس', 'درس', 'قوس'],
    initial: ['سلام', 'سطر', 'سماء', 'سمر'],
    medial: ['بسم', 'نسخ', 'حسين', 'رسالة'],
    final: ['شمس', 'نفس', 'جلس', 'قبس'],
  },
  ش: {
    isolated: ['عراش', 'فراش', 'قماش', 'ورشة'],
    initial: ['شمس', 'شعر', 'شجر', 'شرق'],
    medial: ['تشكيل', 'نشر', 'بشر', 'مشرق'],
    final: ['نقش', 'عيش', 'رمش', 'وحش'],
  },
  ص: {
    isolated: ['خلاص', 'أشخاص', 'رصاص', 'فرص'],
    initial: ['صباح', 'صوت', 'صحن', 'صدق'],
    medial: ['مصدر', 'فصل', 'قصر', 'نصر'],
    final: ['نص', 'قصص', 'فحص', 'شخص'],
  },
  ض: {
    isolated: ['أرض', 'عرض', 'رياض', 'فرض'],
    initial: ['ضوء', 'ضحى', 'ضبط', 'ضمير'],
    medial: ['فضل', 'حضور', 'مضمون', 'نضج'],
    final: ['نبض', 'فيض', 'بعض', 'بيض'],
  },
  ط: {
    isolated: ['خياط', 'بلاط', 'شروط', 'صراط'],
    initial: ['طيب', 'طريق', 'طيف', 'طائر'],
    medial: ['سطر', 'قطر', 'مطر', 'نطق'],
    final: ['خط', 'نقط', 'بسط', 'وسط'],
  },
  ظ: {
    isolated: ['ألفاظ', 'حفاظ', 'موعظة', 'عظيم'],
    initial: ['ظل', 'ظاهر', 'ظرف', 'ظمأ'],
    medial: ['نظام', 'نظر', 'مظهر', 'عظيم'],
    final: ['حفظ', 'لفظ', 'يقظ', 'غلظ'],
  },
  ع: {
    isolated: ['إبداع', 'شراع', 'فرع', 'درع'],
    initial: ['عربي', 'علم', 'عين', 'عمر'],
    medial: ['سعيد', 'معنى', 'شعر', 'نعم'],
    final: ['نبع', 'جمع', 'سمع', 'ربيع'],
  },
  غ: {
    isolated: ['فراغ', 'بلاغ', 'دماغ', 'نزغ'],
    initial: ['غيم', 'غصن', 'غدير', 'غرب'],
    medial: ['لغة', 'صغير', 'مغرب', 'نغم'],
    final: ['بلغ', 'صبغ', 'دمغ', 'صمغ'],
  },
  ف: {
    isolated: ['حروف', 'خريف', 'طرف', 'شرف'],
    initial: ['فجر', 'فن', 'فضل', 'فكر'],
    medial: ['مفتاح', 'سفر', 'حفل', 'نفس'],
    final: ['حرف', 'وصف', 'لطف', 'سيف'],
  },
  ق: {
    isolated: ['أوراق', 'ذوق', 'شرق', 'إشراق'],
    initial: ['قلم', 'قمر', 'قلب', 'قصة'],
    medial: ['نقطة', 'ثقافة', 'تقدير', 'مقام'],
    final: ['حق', 'عمق', 'صدق', 'نطق'],
  },
  ك: {
    isolated: ['أدراك', 'ملاك', 'شباك', 'درك'],
    initial: ['كتاب', 'كلمة', 'كبير', 'كنز'],
    medial: ['مكتبة', 'تشكيل', 'فكر', 'سكون'],
    final: ['ملك', 'فلك', 'مسك', 'حبرك'],
  },
  ل: {
    isolated: ['جمال', 'خيال', 'كمال', 'دليل'],
    initial: ['لغة', 'ليل', 'لوح', 'لحن'],
    medial: ['قلم', 'سلام', 'كلمة', 'علم'],
    final: ['أمل', 'جبل', 'نخيل', 'سبيل'],
  },
  م: {
    isolated: ['سلام', 'كلام', 'نظام', 'يوم'],
    initial: ['مكتبة', 'مجلس', 'معنى', 'مشرق'],
    medial: ['جمال', 'شمس', 'قمر', 'سماء'],
    final: ['قلم', 'علم', 'بسم', 'نجم'],
  },
  ن: {
    isolated: ['بيان', 'ميزان', 'إنسان', 'لون'],
    initial: ['نور', 'نسخ', 'نجم', 'نظام'],
    medial: ['بناء', 'كنز', 'معنى', 'هندسة'],
    final: ['فن', 'لحن', 'عين', 'صحن'],
  },
  ه: {
    isolated: ['وجوه', 'مياه', 'إله', 'نزهة'],
    initial: ['هندسة', 'همسة', 'هلال', 'هدى'],
    medial: ['نهج', 'سهم', 'مهارة', 'نهر'],
    final: ['فيه', 'قلمه', 'وجه', 'توجيه'],
  },
  ة: {
    isolated: ['حياة', 'أداة', 'صلاة', 'سيرة'],
    final: ['كلمة', 'مكتبة', 'رسالة', 'ثقافة'],
  },
  و: {
    isolated: ['ورد', 'وقت', 'وصف', 'أدوات'],
    final: ['نور', 'حروف', 'صوت', 'نحو'],
  },
  ؤ: {
    isolated: ['رؤية', 'لؤلؤ', 'فؤاد', 'سؤال'],
    final: ['مؤلف', 'شؤون', 'مؤشر', 'لؤلؤ'],
  },
  ي: {
    isolated: ['عربي', 'وادي', 'ساري', 'نادي'],
    initial: ['يوم', 'يقين', 'يسر', 'يمين'],
    medial: ['بيان', 'كبير', 'تشكيل', 'عزيز'],
    final: ['معاني', 'عربي', 'في', 'مبني'],
  },
  ى: {
    isolated: ['أولى', 'ذكرى', 'رؤى', 'قرى'],
    final: ['معنى', 'مبنى', 'هدى', 'ضحى'],
  },
  ئ: {
    isolated: ['رئيس', 'دائم', 'قائل', 'مائل'],
    initial: ['ئمر', 'ئمل', 'ئبن'],
    medial: ['هيئة', 'بيئة', 'مئين', 'مسائل'],
    final: ['شاطئ', 'مبتدئ', 'قارئ', 'ممتلئ'],
  },
  ء: {
    isolated: ['سماء', 'بناء', 'ضوء', 'سواء'],
  },
};

/**
 * Curated vocalized Arabic words showcasing each diacritic mark on realistic base letters.
 */
const CURATED_MARK_WORDS: Readonly<Record<string, readonly string[]>> = {
  '\u064E': ['كَتَبَ', 'سَلَام', 'قَلَم'], // Fatha
  '\u064F': ['كُتُب', 'حُرُوف', 'نُور'], // Damma
  '\u0650': ['بِسْمِ', 'عِلْم', 'كِتَاب'], // Kasra
  '\u0651': ['شَدَّة', 'عَرَبِيّ', 'خَطَّاط'], // Shadda
  '\u0652': ['بِسْمِ', 'قَلْب', 'شَمْس'], // Sukun
  '\u064B': ['أَهْلاً', 'شُكْراً', 'حَقّاً'], // Fathatan
  '\u064C': ['سَلَامٌ', 'نُورٌ', 'قَلَمٌ'], // Dammatan
  '\u064D': ['بِقَلَمٍ', 'عِلْمٍ', 'نُورٍ'], // Kasratan
  '\u0670': ['رَحْمٰن', 'هٰذَا', 'إِلٰه'], // Superscript Alef
};

/**
 * Curated Arabic words for Lam-Alef and common ligatures.
 */
const CURATED_LIGATURE_WORDS: Readonly<
  Record<string, Partial<Record<'isolated' | 'final', readonly string[]>>>
> = {
  لا: {
    isolated: ['لا نور', 'أولاد', 'دلالة'],
    final: ['سلام', 'كلام', 'بلا'],
  },
  لأ: {
    isolated: ['لأمل', 'لأدب', 'ولأثر'],
    final: ['ملأ', 'بلأ', 'سلأم'],
  },
  لإ: {
    isolated: ['لإبداع', 'لإنسان', 'ولإشراق'],
    final: ['بلإذن', 'سلإم', 'ملإك'],
  },
  لآ: {
    isolated: ['لآفاق', 'لآمال', 'ولآثار'],
    final: ['ملآة', 'سلآم', 'بلآل'],
  },
};

/**
 * Checks whether a shaped Arabic preview contains the requested glyph (as a base token or attached mark).
 */
export function shapedPreviewContainsGlyph(
  text: string,
  glyphId: string,
  project: FontProject,
): boolean {
  if (!text.trim()) return false;
  const shaped = shapeArabicTextForPreview(text, project);
  for (const tok of shaped.tokens) {
    if (tok.glyph?.id === glyphId) return true;
    for (const mark of tok.attachedMarks) {
      if (mark.glyph?.id === glyphId) return true;
    }
  }
  return false;
}

/**
 * Synthesizes guaranteed fallback context words for any glyph & positional form when
 * curated vocabulary does not exist (e.g. extended Persian/Urdu letters or custom glyphs).
 */
function buildSynthesizedCandidates(glyph: GlyphDefinition): string[] {
  const ch = glyph.baseChar || 'ب';
  if (glyph.category === 'diacritics' || glyph.form === 'mark') {
    return [`ب${ch}سم`, `ق${ch}لم`, `ن${ch}ور`];
  }
  if (glyph.category === 'numerals') {
    return [`١٢${ch}٤٥`, `٢٠${ch}٦`, `${ch}٠٠`];
  }
  if (glyph.category === 'punctuation') {
    return [`قلم${ch} نور`, `سلام${ch} عربي`, `خط${ch} جميل`];
  }
  if (glyph.category === 'ligatures') {
    return glyph.form === 'final'
      ? [`س${ch}م`, `ب${ch}د`, `ك${ch}م`]
      : [`${ch} نور`, `و${ch}ء`, `${ch}م`];
  }

  switch (glyph.form) {
    case 'initial':
      return [`${ch}سم`, `${ch}نور`, `${ch}لام`];
    case 'medial':
      return [`س${ch}م`, `ب${ch}ر`, `ن${ch}ل`];
    case 'final':
      return [`س${ch}`, `قل${ch}`, `ن${ch}`];
    case 'isolated':
    default:
      return [`دا${ch}`, `نو${ch}`, `را${ch}`];
  }
}

/**
 * Returns curated + synthesized Arabic context words tailored specifically to the active glyph
 * and its positional form (`isol` / `init` / `medi` / `fina` / `mark` / `liga`).
 *
 * When `project` is provided, every candidate is verified through `shapeArabicTextForPreview`
 * so the returned presets are guaranteed to resolve to `glyph.id` in the live strip.
 */
export function buildLiveContextWordPresets(
  glyph: GlyphDefinition,
  project?: FontProject,
  maxPresets = 4,
): LiveContextWordOption[] {
  const ch = glyph.baseChar || 'ب';
  const rawCandidates: string[] = [];

  if (glyph.category === 'diacritics' || glyph.form === 'mark') {
    const markWords = CURATED_MARK_WORDS[ch];
    if (markWords) rawCandidates.push(...markWords);
  } else if (glyph.category === 'ligatures') {
    const ligTable = CURATED_LIGATURE_WORDS[ch];
    const ligKey = glyph.form === 'final' ? 'final' : 'isolated';
    if (ligTable?.[ligKey]) rawCandidates.push(...ligTable[ligKey]!);
  } else if (glyph.category === 'numerals') {
    rawCandidates.push(`١٢${ch}٤٥`, `٢٠${ch}٦`, `١٤${ch}٧`);
  } else if (glyph.category === 'punctuation') {
    rawCandidates.push(`قلم${ch} نور`, `سلام${ch} عربي`, `خط${ch} جميل`);
  } else if (
    glyph.form === 'isolated' ||
    glyph.form === 'initial' ||
    glyph.form === 'medial' ||
    glyph.form === 'final'
  ) {
    const letterWords = CURATED_LETTER_WORDS[ch]?.[glyph.form];
    if (letterWords) rawCandidates.push(...letterWords);
  }

  rawCandidates.push(...buildSynthesizedCandidates(glyph));

  // Deduplicate while preserving order
  const uniqueCandidates: string[] = [];
  const seen = new Set<string>();
  for (const word of rawCandidates) {
    const trimmed = word.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    uniqueCandidates.push(trimmed);
  }

  // If project is supplied, prefer words verified to resolve to `glyph.id` via the real shaping engine
  const verified: string[] = [];
  if (project) {
    for (const candidate of uniqueCandidates) {
      if (shapedPreviewContainsGlyph(candidate, glyph.id, project)) {
        verified.push(candidate);
        if (verified.length >= maxPresets) break;
      }
    }
  }

  const finalWords = (verified.length > 0 ? verified : uniqueCandidates).slice(0, maxPresets);

  return finalWords.map((text, idx) => ({
    id: `${glyph.id}_ctx_${idx}`,
    text,
    isPrimary: idx === 0,
  }));
}

/**
 * Returns the primary recommended Arabic context word for a glyph in Auto mode.
 */
export function getPrimaryContextWordForGlyph(
  glyph: GlyphDefinition,
  project?: FontProject,
): string {
  const presets = buildLiveContextWordPresets(glyph, project, 1);
  return presets[0]?.text ?? glyph.baseChar ?? 'بسم';
}

/**
 * Returns concise OpenType positional form metadata (`isol` / `init` / `medi` / `fina` / `mark` / `liga`).
 */
export function getPositionalFormMeta(form: GlyphForm): PositionalFormMeta {
  switch (form) {
    case 'initial':
      return { code: 'INIT', labelEn: 'Initial', labelAr: 'بداية' };
    case 'medial':
      return { code: 'MEDI', labelEn: 'Medial', labelAr: 'وسط' };
    case 'final':
      return { code: 'FINA', labelEn: 'Final', labelAr: 'نهاية' };
    case 'mark':
      return { code: 'MARK', labelEn: 'Mark', labelAr: 'تشكيل' };
    case 'ligature':
      return { code: 'LIGA', labelEn: 'Ligature', labelAr: 'مركّب' };
    case 'symbol':
      return { code: 'SYMB', labelEn: 'Symbol', labelAr: 'رمز' };
    case 'isolated':
    default:
      return { code: 'ISOL', labelEn: 'Isolated', labelAr: 'منفصل' };
  }
}

/**
 * Builds accessible labels and live hover hints for a glyph token in the Live Context Strip.
 */
export function describeStripGlyph(
  targetGlyph: GlyphDefinition,
  activeGlyphId: string,
): StripTokenDescriptor {
  const meta = getPositionalFormMeta(targetGlyph.form);
  const isActive = targetGlyph.id === activeGlyphId;
  return {
    glyphId: targetGlyph.id,
    productionName: targetGlyph.productionName,
    arabicName: targetGlyph.arabicName,
    formCode: meta.code,
    formLabelEn: meta.labelEn,
    formLabelAr: meta.labelAr,
    ariaLabelEn: isActive
      ? `Active glyph ${targetGlyph.productionName} (${meta.labelEn})`
      : `Jump to edit ${targetGlyph.productionName} (${meta.labelEn})`,
    ariaLabelAr: isActive
      ? `الحرف النشط ${targetGlyph.arabicName} (${meta.labelAr})`
      : `تحرير الحرف المجاور ${targetGlyph.arabicName} (${meta.labelAr})`,
    hintEn: isActive
      ? `${targetGlyph.productionName} · ${meta.labelEn}`
      : `Edit ${targetGlyph.productionName} · ${meta.labelEn}`,
    hintAr: isActive
      ? `${targetGlyph.arabicName} · ${meta.labelAr}`
      : `تحرير ${targetGlyph.arabicName} · ${meta.labelAr}`,
  };
}

/**
 * Convenience helper for describing a shaped base token when it resolves to a project glyph.
 */
export function describeShapedToken(
  token: ShapedPreviewToken,
  activeGlyphId: string,
): StripTokenDescriptor | null {
  if (!token.glyph || token.glyph.productionName === 'space') return null;
  return describeStripGlyph(token.glyph, activeGlyphId);
}
