import {
  HONORIFICS_TEMPLATES,
  QURANIC_BORDERS_TEMPLATES,
} from './ornamentQuranicAndHonorificPacks';
import type { OrnamentTemplatePack, OrnamentTemplateSpec } from './ornamentTypesAndBuilders';
import { TYPOGRAPHY_SYMBOLS_TEMPLATES } from './ornamentTypographyPack';

export const ORNAMENT_TEMPLATE_PACKS: readonly OrnamentTemplatePack[] = [
  {
    id: 'quranic_borders',
    titleEn: 'Quranic & Ornamental Borders',
    titleAr: 'حزمة الأقواس والفواصل الزخرفية',
    descriptionEn:
      'Ornate Quranic parentheses, End of Ayah, Rub El Hizb, Sajdah arch, and geometric dividers.',
    descriptionAr:
      'الأقواس القرآنية المزخرفة، نهاية الآية، ربع الحزب، موضع السجدة، والفواصل الهندسية.',
    category: 'ornaments',
    templates: QURANIC_BORDERS_TEMPLATES,
  },
  {
    id: 'honorifics_ligatures',
    titleEn: 'Honorifics & Calligraphic Ligatures',
    titleAr: 'حزمة التراكيب والتشريفات العربية',
    descriptionEn:
      'Unicode honorific ligatures (Allah, Basmala, ﷺ, ﷻ) plus optional OpenType dlig calligraphic compositions.',
    descriptionAr:
      'تراكيب التشريف المعنونة بـ Unicode (لفظ الجلالة، البسملة، ﷺ، ﷻ) وتراكيب dlig الخطّية الاختيارية.',
    category: 'ornaments',
    templates: HONORIFICS_TEMPLATES,
  },
  {
    id: 'typography_symbols',
    titleEn: 'Arabic Typography & Currency Symbols',
    titleAr: 'حزمة الرموز الطباعية والمالية العربية',
    descriptionEn:
      'Rial currency sign, Arabic number/year/date signs, percent/decimal/thousands separators, and editorial marks.',
    descriptionAr:
      'رمز الريال، علامات العدد والسنة والتاريخ، النسبة المئوية والفواصل العددية والرموز التحريرية.',
    category: 'symbols',
    templates: TYPOGRAPHY_SYMBOLS_TEMPLATES,
  },
] as const;

export const ALL_ORNAMENT_TEMPLATES: readonly OrnamentTemplateSpec[] =
  ORNAMENT_TEMPLATE_PACKS.flatMap((pack) => pack.templates);

export function getOrnamentTemplateById(templateId: string): OrnamentTemplateSpec | null {
  return ALL_ORNAMENT_TEMPLATES.find((t) => t.id === templateId) ?? null;
}
