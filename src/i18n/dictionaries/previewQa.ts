import { defineDictionary } from './types';

export const previewQaDictionary = defineDictionary({
  shapingPreview: { en: 'Shaping & Preview', ar: 'الربط والمعاينة' },
  arabicShapingQa: { en: 'Arabic Shaping QA', ar: 'فحص الربط العربي' },
  kashidaSeamMatrix: { en: 'Kashida Seam Matrix', ar: 'مصفوفة التحام الكشيدة' },
  markStackingMatrix: { en: 'Mark Stacking Matrix', ar: 'مصفوفة تراكب الحركات' },
  collisionScanner: { en: 'Collision Scanner', ar: 'فاحص التصادمات' },
  smallSizeProof: { en: 'Small-Size Proof', ar: 'اختبار المقاسات الصغيرة' },
  fontProof: { en: 'Font Proof', ar: 'بروفة الخط' },
  specimen: { en: 'Specimen', ar: 'عينة الخط' },
  pass: { en: 'Pass', ar: 'سليم' },
  warn: { en: 'Warning', ar: 'تنبيه' },
  fail: { en: 'Issue', ar: 'خلل' },
  critical: { en: 'Critical', ar: 'حرج' },
  opticalBalance: { en: 'Optical Balance', ar: 'موازنة بصرية' },
});
