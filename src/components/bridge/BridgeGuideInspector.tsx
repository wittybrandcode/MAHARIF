import React, { useMemo } from 'react';
import {
  ClipboardText,
  ClockCounterClockwise,
  Info,
  Ruler,
} from '@phosphor-icons/react';
import { computeBridgeArtboardSpec } from '../../domain/bridge/bridgeMath';
import type { BridgeFormat } from '../../domain/bridge/bridgeTypes';
import type { FontProject } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';

export interface BridgeGuideInspectorProps {
  project: FontProject;
  format: BridgeFormat;
  onOpenSnapshots: () => void;
}

export const BridgeGuideInspector: React.FC<BridgeGuideInspectorProps> = ({
  project,
  format,
  onOpenSnapshots,
}) => {
  const { locale } = useUiLocale();
  const isArabic = locale === 'ar';
  const spec = useMemo(() => computeBridgeArtboardSpec(project.metrics), [project.metrics]);

  const steps =
    format === 'illustrator_jsx_kit'
      ? [
          {
            num: '01',
            en: 'Unzip & Run Create Script',
            ar: 'فك الضغط وتشغيل سكريبت الإنشاء',
            descEn:
              'In Illustrator: File -> Scripts -> Other Script -> 01_Create_MAHARIF_Artboards.jsx.',
            descAr:
              'في Illustrator افتح: File -> Scripts -> Other Script واختر 01_Create_MAHARIF_Artboards.jsx.',
          },
          {
            num: '02',
            en: 'Draw Inside _GLYPHS Layer',
            ar: 'ارسم داخل طبقة _GLYPHS',
            descEn:
              'Keep _MAHARIF_GUIDES locked. Artboard width updates Advance Width; dots in _ANCHORS sync GPOS.',
            descAr:
              'اترك _MAHARIF_GUIDES مقفلة. عرض اللوح يحدد Advance Width والنقاط في _ANCHORS تضبط المرتكزات.',
          },
          {
            num: '03',
            en: 'Export & Drop Back Here',
            ar: 'التصدير والإفلات هنا للمزامنة',
            descEn:
              'Run 02_Export_To_MAHARIF.jsx, then drop MAHARIF_Sync_Export into Receive & Sync.',
            descAr:
              'شغّل 02_Export_To_MAHARIF.jsx ثم اسحب مجلد MAHARIF_Sync_Export إلى تبويب الاستقبال والمزامنة.',
          },
        ]
      : [
          {
            num: '01',
            en: 'Open Universal SVG Sheet',
            ar: 'افتح لوحة SVG الشاملة',
            descEn:
              'Open the downloaded .svg directly in Illustrator, Figma, Affinity Designer, or Inkscape.',
            descAr:
              'افتح ملف .svg مباشرة في Illustrator أو Figma أو Affinity Designer أو Inkscape.',
          },
          {
            num: '02',
            en: 'Edit Vectors Inside _GLYPHS',
            ar: 'عدّل المسارات داخل طبقة _GLYPHS',
            descEn:
              'Keep every glyph inside its maharif-cell-* group so 1:1 baseline coordinates stay locked.',
            descAr:
              'أبقِ كل حرف داخل مجموعته maharif-cell-* للحفاظ على تطابق خط الأساس بنسبة 1:1.',
          },
          {
            num: '03',
            en: 'Save SVG & Sync in MAHARIF',
            ar: 'احفظ SVG وأفلته للمزامنة',
            descEn:
              'Save as plain SVG and drop it into Receive & Sync to review the Before/After diff.',
            descAr:
              'احفظ الملف بصيغة SVG عادية وأفلته في تبويب الاستقبال والمزامنة لمراجعة الفروقات.',
          },
        ];

  return (
    <aside
      className="w-full lg:w-[292px] shrink-0 bg-surface-well border-t lg:border-t-0 lg:border-s border-white/[0.06] flex flex-col overflow-y-auto"
      aria-label={isArabic ? 'دليل الجسر وعقد المقاييس' : 'Bridge guide and metric contract'}
    >
      {/* 3-Step Workflow */}
      <div className="p-4 border-b border-white/[0.06]">
        <div className="flex items-center gap-2 mb-3">
          <Info size={14} weight="bold" className="text-ink-secondary" />
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-secondary">
            {isArabic ? 'خطوات العمل السريع' : '3-Step Workflow'}
          </h2>
        </div>

        <ol className="space-y-3">
          {steps.map((s) => (
            <li key={s.num} className="flex items-start gap-2.5">
              <span className="text-[10.5px] font-mono tabular-nums text-accent-primary font-semibold pt-0.5 shrink-0">
                {s.num}
              </span>
              <div className="min-w-0">
                <div className="text-[12px] font-medium text-ink-bright">
                  {isArabic ? s.ar : s.en}
                </div>
                <p className="mt-0.5 text-[11px] text-ink-secondary leading-relaxed">
                  {isArabic ? s.descAr : s.descEn}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      {/* 1:1 Metric Contract */}
      <div className="p-4 border-b border-white/[0.06]">
        <div className="flex items-center gap-2 mb-3">
          <Ruler size={14} weight="bold" className="text-ink-secondary" />
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-secondary">
            {isArabic ? 'عقد المقاييس (1pt = 1u)' : 'Metric Contract (1pt = 1u)'}
          </h2>
        </div>

        <dl className="space-y-1.5 text-[11.5px]">
          {[
            { label: isArabic ? 'وحدات الـ EM' : 'Units Per Em', val: `${project.metrics.unitsPerEm} pt` },
            { label: isArabic ? 'ارتفاع اللوح' : 'Artboard Height', val: `${spec.height} pt` },
            { label: isArabic ? 'خط الأساس من الأعلى' : 'Baseline Y', val: `${spec.baselineFromTop} pt` },
            { label: isArabic ? 'الصاعد (Ascender)' : 'Ascender', val: `${spec.ascender} u` },
            { label: isArabic ? 'الهابط (Descender)' : 'Descender', val: `${spec.descender} u` },
            { label: isArabic ? 'ارتفاع جسم الحرف' : 'Arabic Body', val: `${spec.arabicBodyHeight} u` },
          ].map((row) => (
            <div key={row.label} className="flex items-center justify-between py-0.5">
              <dt className="text-ink-muted">{row.label}</dt>
              <dd dir="ltr" className="font-mono tabular-nums text-ink-primary">{row.val}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* Instant Clipboard Paste Tip */}
      <div className="p-4 border-b border-white/[0.06]">
        <div className="flex items-center gap-2 mb-2">
          <ClipboardText size={14} weight="bold" className="text-accent-primary" />
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-secondary">
            {isArabic ? 'لصق فوري من الحافظة' : 'Instant Clipboard Paste'}
          </h2>
        </div>
        <p className="text-[11px] text-ink-secondary leading-relaxed">
          {isArabic
            ? 'انسخ أي مسار داخل Illustrator (Ctrl+C) والصقه مباشرة داخل محرر الحرف (Ctrl+V). تأكد من تفعيل Include SVG Code في إعدادات الحافظة.'
            : 'Copy any vector path in Illustrator (Ctrl+C) and press Ctrl+V directly inside the Glyph Editor. Enable Preferences -> Clipboard -> Include SVG Code.'}
        </p>
      </div>

      {/* Restore Points Safety Footer */}
      <div className="p-4 mt-auto">
        <button
          type="button"
          onClick={onOpenSnapshots}
          className="w-full h-8 px-3 rounded-none bg-surface-input hover:bg-surface-panel border border-white/[0.08] text-[12px] text-ink-secondary inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <ClockCounterClockwise size={14} />
          {isArabic ? 'نقاط الاستعادة التلقائية' : 'Restore Points & Snapshots'}
        </button>
      </div>
    </aside>
  );
};
