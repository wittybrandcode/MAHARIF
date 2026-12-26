import type {
  WorkflowArchitectureMode,
  WorkflowBranchChoice,
  WorkflowBranchSelection,
  WorkflowDrawingStyle,
  WorkflowExportTarget,
  WorkflowOriginPath,
  WorkflowPresetTrack,
} from './workflowGuideTypes';

export const DEFAULT_WORKFLOW_BRANCH_SELECTION: WorkflowBranchSelection = {
  origin: 'draw_in_studio',
  drawingStyle: 'live_spine',
  architecture: 'static_font',
  exportTarget: 'desktop_otf_ttf',
};

export const WORKFLOW_PRESET_TRACKS: readonly WorkflowPresetTrack[] = [
  {
    id: 'scratch_calligraphic',
    title: {
      en: 'Draw in MAHARIF',
      ar: 'الرسم في محارف',
    },
    subtitle: {
      en: 'Live Spine, Qalam brush, or Bezier drawing',
      ar: 'السبلاين الحي، فرشاة القلم، أو بيزييه',
    },
    selection: {
      origin: 'draw_in_studio',
      drawingStyle: 'live_spine',
      architecture: 'static_font',
      exportTarget: 'desktop_otf_ttf',
    },
  },
  {
    id: 'illustrator_bridge_sync',
    title: {
      en: 'Illustrator Bridge',
      ar: 'جسر Illustrator',
    },
    subtitle: {
      en: '1:1 JSX artboard kit + two-way sync',
      ar: 'حزمة ألواح 1:1 ومزامنة مباشرة',
    },
    selection: {
      origin: 'illustrator_bridge',
      drawingStyle: 'bezier_nodes',
      architecture: 'static_font',
      exportTarget: 'desktop_otf_ttf',
    },
  },
  {
    id: 'svg_vector_pipeline',
    title: {
      en: 'Import SVG Files',
      ar: 'استيراد SVG',
    },
    subtitle: {
      en: 'Batch SVG import + auto-map & cleanup',
      ar: 'استيراد مجمّع ومطابقة تلقائية وتنظيف',
    },
    selection: {
      origin: 'import_svg',
      drawingStyle: 'bezier_nodes',
      architecture: 'static_font',
      exportTarget: 'desktop_otf_ttf',
    },
  },
  {
    id: 'refine_existing_font',
    title: {
      en: 'Edit Existing Font',
      ar: 'تطوير خط جاهز',
    },
    subtitle: {
      en: 'Import OTF / TTF / WOFF & expand',
      ar: 'استيراد OTF / TTF / WOFF وتطويره',
    },
    selection: {
      origin: 'import_font',
      drawingStyle: 'bezier_nodes',
      architecture: 'static_font',
      exportTarget: 'web_kit_woff2',
    },
  },
];

export const ORIGIN_PATH_CHOICES: readonly WorkflowBranchChoice<WorkflowOriginPath>[] = [
  {
    value: 'draw_in_studio',
    label: { en: 'Draw in MAHARIF', ar: 'الرسم في محارف' },
    summary: {
      en: 'Design directly using Live Spine (W), Qalam Brush (Q), or Pen & Bezier tools (P/N).',
      ar: 'ارسم مباشرة داخل شاشة الرسم بالسبلاين الحي (W) أو فرشاة القلم (Q) أو بيزييه (P/N).',
    },
  },
  {
    value: 'illustrator_bridge',
    label: { en: 'Illustrator Bridge', ar: 'جسر Illustrator' },
    summary: {
      en: 'Export 1:1 metric artboards (JSX kit or SVG sheet) to Illustrator and sync artwork back.',
      ar: 'صدّر ألواحاً هندسية 1:1 إلى Adobe Illustrator وأعد مزامنة الحروف والمرتكزات تلقائياً.',
    },
  },
  {
    value: 'import_svg',
    label: { en: 'Import SVG', ar: 'استيراد SVG' },
    summary: {
      en: 'Drop existing SVG outlines into Inventory for automatic Unicode slot mapping.',
      ar: 'اسحب ملفات SVG جاهزة إلى المخزون لمطابقتها تلقائياً مع خانات الحروف.',
    },
  },
  {
    value: 'import_font',
    label: { en: 'Existing Font', ar: 'خط جاهز' },
    summary: {
      en: 'Import an OTF, TTF, or WOFF binary preserving outlines, GSUB shaping, and GPOS tables.',
      ar: 'استورد ملف OTF أو TTF أو WOFF مع الحفاظ على المنحنيات وجداول GSUB وGPOS.',
    },
  },
];

export const DRAWING_STYLE_CHOICES: readonly WorkflowBranchChoice<WorkflowDrawingStyle>[] = [
  {
    value: 'live_spine',
    label: { en: 'Live Spine (W)', ar: 'السبلاين الحي (W)' },
    summary: {
      en: 'Non-destructive centerline with variable width, nib angle, and global weight scaling.',
      ar: 'مسار مركزي حي بعرض متغير وزاوية قصبة مع تعديل السماكة الشامل للمشروع.',
    },
  },
  {
    value: 'qalam_brush',
    label: { en: 'Qalam Brush (Q)', ar: 'فرشاة القلم (Q)' },
    summary: {
      en: 'Freehand Arabic calligraphy brush with project-wide nib style sync.',
      ar: 'رسم خطّي حر بزاوية قصبة وعرض مخصص مع مزامنة نمط القلم عبر المشروع.',
    },
  },
  {
    value: 'bezier_nodes',
    label: { en: 'Bezier Pen (P / N)', ar: 'بيزييه دقيق (P / N)' },
    summary: {
      en: 'Cubic vector contours, geometric shapes (R), knife (K), and boolean union (Shift+U).',
      ar: 'منحنيات متجهية دقيقة وأشكال هندسية (R) وسكين (K) ودمج بولياني (Shift+U).',
    },
  },
];

export const ARCHITECTURE_MODE_CHOICES: readonly WorkflowBranchChoice<WorkflowArchitectureMode>[] = [
  {
    value: 'static_font',
    label: { en: 'Static Font & Family', ar: 'خط ثابت وعائلة أوزان' },
    summary: {
      en: 'Focus on sidebearing links, RTL class kerning, and generating weight variants.',
      ar: 'ضبط الهوامش المرتبطة وفئات التقارب العربي وتوليد أوزان إضافية عند الحاجة.',
    },
  },
  {
    value: 'variable_font',
    label: { en: 'Variable Font (4 Axes)', ar: 'خط متغير (4 محاور)' },
    summary: {
      en: 'Continuous wght (300–900) plus optional CNTR, wdth, and KASH axes in one binary.',
      ar: 'سماكة متصلة (wght 300–900) مع خيار التباين (CNTR) والعرض (wdth) والكشيدة (KASH).',
    },
  },
];

export const EXPORT_TARGET_CHOICES: readonly WorkflowBranchChoice<WorkflowExportTarget>[] = [
  {
    value: 'desktop_otf_ttf',
    label: { en: 'Desktop (OTF / TTF)', ar: 'سطح المكتب (OTF / TTF)' },
    summary: {
      en: 'Compile OTF (CFF), TTF, or Variable VF-TTF with Foundry metadata and print specimen.',
      ar: 'بناء OTF أو TTF أو خط متغير VF-TTF مع ختم المسبك وتصدير عينة تجارية.',
    },
  },
  {
    value: 'web_kit_woff2',
    label: { en: 'Webfont Kit (WOFF2)', ar: 'حزمة الويب (WOFF2)' },
    summary: {
      en: 'Brotli-compressed WOFF2 + WOFF with ready-to-deploy @font-face CSS ZIP kit.',
      ar: 'ملفات WOFF2 بضغط Brotli وحزمة ويب ZIP تتضمن كود CSS وصفحة اختبار.',
    },
  },
  {
    value: 'source_ufo_mft',
    label: { en: 'Sources (.mft / UFO v3)', ar: 'المصادر (.mft / UFO v3)' },
    summary: {
      en: 'Archive editable .mft project backups or export UFO v3 source packages.',
      ar: 'حفظ أرشيف المشروع القابل للتحرير (.mft) أو تصدير حزمة المصادر القياسية UFO v3.',
    },
  },
];
