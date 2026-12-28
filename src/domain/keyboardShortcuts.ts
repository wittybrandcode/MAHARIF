export type ShortcutCategoryId = 'tools' | 'canvas' | 'editing' | 'navigation';

export interface KeyboardShortcutEntry {
  id: string;
  category: ShortcutCategoryId;
  keys: readonly string[];
  labelEn: string;
  labelAr: string;
  descriptionEn: string;
  descriptionAr: string;
}

export interface ShortcutCategoryMeta {
  id: ShortcutCategoryId;
  titleEn: string;
  titleAr: string;
}

export const SHORTCUT_CATEGORIES: readonly ShortcutCategoryMeta[] = [
  { id: 'tools', titleEn: 'Drawing & Vector Tools', titleAr: 'أدوات الرسم والمتجهات' },
  { id: 'canvas', titleEn: 'Grid, Snap & Viewport', titleAr: 'الشبكة والالتقاط واللوحة' },
  { id: 'editing', titleEn: 'Editing & Precision Nudge', titleAr: 'التحرير والإزاحة الدقيقة' },
  { id: 'navigation', titleEn: 'Studio Navigation & Help', titleAr: 'التنقل والمساعدة' },
] as const;

export const KEYBOARD_SHORTCUTS: readonly KeyboardShortcutEntry[] = [
  // ─── Tools ──────────────────────────────────────────────────────────────
  {
    id: 'tool-select',
    category: 'tools',
    keys: ['V'],
    labelEn: 'Select & Transform',
    labelAr: 'التحديد والتحويل',
    descriptionEn: 'Select contours, move, scale, and transform glyph shapes.',
    descriptionAr: 'تحديد المسارات وتحريكها وتغيير حجمها وتحويلها.',
  },
  {
    id: 'tool-node',
    category: 'tools',
    keys: ['N'],
    labelEn: 'Node & Bezier Tool',
    labelAr: 'أداة النقاط ومنحنيات بيزييه',
    descriptionEn: 'Edit on-curve anchor nodes, handles, smooth/corner types.',
    descriptionAr: 'تعديل نقاط المنحنى ومقابض التحكم ونوع النقاط.',
  },
  {
    id: 'tool-pen',
    category: 'tools',
    keys: ['P'],
    labelEn: 'Pen Tool',
    labelAr: 'أداة القلم',
    descriptionEn: 'Plot precise cubic Bezier outlines point by point.',
    descriptionAr: 'رسم مسارات بيزييه الدقيقة نقطة بنقطة.',
  },
  {
    id: 'tool-spine',
    category: 'tools',
    keys: ['W'],
    labelEn: 'Live Variable Spine',
    labelAr: 'السبلاين الحي متغير السماكة',
    descriptionEn: 'Draw and edit variable-width Arabic calligraphic strokes.',
    descriptionAr: 'رسم وتعديل المسارات الخطية العربية متغيرة السماكة والنهايات.',
  },
  {
    id: 'tool-calligraphy',
    category: 'tools',
    keys: ['Q'],
    labelEn: 'Calligraphy Qalam Brush',
    labelAr: 'فرشاة القلم الخطي',
    descriptionEn: 'Sketch freehand calligraphic strokes with adjustable nib angle and contrast.',
    descriptionAr: 'رسم خطوط عربية حرة بزاوية قصب وتباين قابلين للتعديل.',
  },
  {
    id: 'tool-shapes',
    category: 'tools',
    keys: ['R'],
    labelEn: 'Geometric Shapes',
    labelAr: 'الأشكال الهندسية',
    descriptionEn: 'Insert rectangles, ellipses, and Arabic diamond dots directly on canvas.',
    descriptionAr: 'إدراج المستطيلات والدوائر ونقاط المعين العربية مباشرة على اللوحة.',
  },
  {
    id: 'tool-knife',
    category: 'tools',
    keys: ['K'],
    labelEn: 'Knife Cut Tool',
    labelAr: 'أداة السكين',
    descriptionEn: 'Slice contours cleanly across any straight line.',
    descriptionAr: 'قص المسارات وتقسيمها بخط مستقيم دقيق.',
  },
  {
    id: 'tool-anchor',
    category: 'tools',
    keys: ['A'],
    labelEn: 'Anchor Placement',
    labelAr: 'أداة المرتكزات',
    descriptionEn: 'Place and adjust mark, mkmk, and cursive entry/exit anchors.',
    descriptionAr: 'وضع وتعديل مرتكزات التشكيل والربط المتصل.',
  },
  {
    id: 'tool-caliper',
    category: 'tools',
    keys: ['M'],
    labelEn: 'Optical Caliper / Measure',
    labelAr: 'أداة القياس البصري',
    descriptionEn: 'Measure stem thickness, distances, and angles in font units.',
    descriptionAr: 'قياس سماكة السيقان والمسافات والزوايا بوحدات الخط.',
  },
  {
    id: 'tool-hand',
    category: 'tools',
    keys: ['H'],
    labelEn: 'Hand / Pan Canvas',
    labelAr: 'أداة اليد / تحريك اللوحة',
    descriptionEn: 'Pan freely across the glyph stage (or hold Space anytime).',
    descriptionAr: 'تحريك لوحة الرسم بحرية (أو بالضغط المستمر على Space).',
  },

  // ─── Canvas, Grid & Snap ────────────────────────────────────────────────
  {
    id: 'canvas-grid',
    category: 'canvas',
    keys: ['G'],
    labelEn: 'Toggle Grid',
    labelAr: 'إظهار / إخفاء الشبكة',
    descriptionEn: 'Show or hide the 4-tier zoom-adaptive integer grid (down to 1u).',
    descriptionAr: 'إظهار أو إخفاء الشبكة المتكيفة بأربع طبقات حتى دقة 1u.',
  },
  {
    id: 'canvas-snap',
    category: 'canvas',
    keys: ['S'],
    labelEn: 'Toggle Snapping',
    labelAr: 'تفعيل / إيقاف الالتقاط',
    descriptionEn: 'Enable or disable smart snapping to grid, metrics, guides, and anchors.',
    descriptionAr: 'تفعيل أو إيقاف الالتقاط للشبكة والخطوط المرجعية والمرشدات.',
  },
  {
    id: 'canvas-bypass-snap',
    category: 'canvas',
    keys: ['Hold', 'Alt'],
    labelEn: 'Temporarily Bypass Snap',
    labelAr: 'تجاوز الالتقاط مؤقتاً',
    descriptionEn: 'Move nodes or shapes freely without snapping while holding Alt.',
    descriptionAr: 'تحريك النقاط والأشكال بحرية تامة أثناء الضغط المستمر على Alt.',
  },
  {
    id: 'canvas-fit',
    category: 'canvas',
    keys: ['0'],
    labelEn: 'Fit Glyph in View',
    labelAr: 'ملاءمة الحرف في الشاشة',
    descriptionEn: 'Center and fit the active glyph and metrics comfortably in viewport.',
    descriptionAr: 'توسيط وملاءمة الحرف والخطوط المرجعية داخل مساحة العرض.',
  },
  {
    id: 'canvas-zoom-100',
    category: 'canvas',
    keys: ['1'],
    labelEn: 'Reset Zoom to 100%',
    labelAr: 'إعادة التكبير إلى 100%',
    descriptionEn: 'Reset the stage magnification to calibrated 1:1 studio zoom.',
    descriptionAr: 'إعادة مستوى التكبير إلى النسبة المعايرة 1:1.',
  },
  {
    id: 'canvas-zoom-step',
    category: 'canvas',
    keys: ['+', '/', '-'],
    labelEn: 'Zoom In / Out',
    labelAr: 'تكبير / تصغير اللوحة',
    descriptionEn: 'Step canvas magnification smoothly in or out.',
    descriptionAr: 'تكبير أو تصغير عرض اللوحة بخطوات متدرجة.',
  },
  {
    id: 'canvas-wireframe',
    category: 'canvas',
    keys: ['Shift', 'W'],
    labelEn: 'Toggle Wireframe Outline',
    labelAr: 'عرض الهيكل الخطي (Wireframe)',
    descriptionEn: 'Switch between filled ink view and crisp contour wireframe.',
    descriptionAr: 'التبديل بين التعبئة الكاملة وعرض المسارات الخطية الفارغة.',
  },
  {
    id: 'canvas-pan-space',
    category: 'canvas',
    keys: ['Hold', 'Space'],
    labelEn: 'Quick Pan',
    labelAr: 'تحريك سريع للوحة',
    descriptionEn: 'Hold Space and drag with the mouse to pan from any active tool.',
    descriptionAr: 'اضغط باستمرار على Space واسحب لتحريك اللوحة من أي أداة.',
  },
  {
    id: 'canvas-focus-mode',
    category: 'canvas',
    keys: ['Tab'],
    labelEn: 'Focus / Zen Mode',
    labelAr: 'وضع التركيز الكامل',
    descriptionEn: 'Temporarily hide toolbars and inspector to give ~95% of the workspace to the canvas.',
    descriptionAr: 'إخفاء الأشرطة والمفتش مؤقتاً لمنح مساحة الرسم أقصى اتساع ممكن مع استمرار الاختصارات.',
  },

  // ─── Editing & Nudge ────────────────────────────────────────────────────
  {
    id: 'edit-undo',
    category: 'editing',
    keys: ['Ctrl', 'Z'],
    labelEn: 'Undo',
    labelAr: 'تراجع',
    descriptionEn: 'Revert the last geometry, anchor, or metric change.',
    descriptionAr: 'التراجع عن آخر تعديل في المسارات أو النقاط أو القياسات.',
  },
  {
    id: 'edit-redo',
    category: 'editing',
    keys: ['Ctrl', 'Shift', 'Z'],
    labelEn: 'Redo',
    labelAr: 'إعادة',
    descriptionEn: 'Reapply a previously undone change.',
    descriptionAr: 'إعادة تطبيق آخر خطوة تم التراجع عنها.',
  },
  {
    id: 'edit-copy-paste',
    category: 'editing',
    keys: ['Ctrl', 'C', '/', 'V'],
    labelEn: 'Copy & Paste Contours',
    labelAr: 'نسخ ولصق المسارات',
    descriptionEn: 'Copy selected contours and paste across glyphs (Ctrl+Shift+V in place).',
    descriptionAr: 'نسخ المسارات المحددة ولصقها بين الحروف (Ctrl+Shift+V في نفس الموضع).',
  },
  {
    id: 'edit-select-all',
    category: 'editing',
    keys: ['Ctrl', 'A'],
    labelEn: 'Select All',
    labelAr: 'تحديد الكل',
    descriptionEn: 'Select all visible nodes or contours in the current glyph.',
    descriptionAr: 'تحديد جميع النقاط أو المسارات الظاهرة في الحرف الحالي.',
  },
  {
    id: 'edit-nudge',
    category: 'editing',
    keys: ['←', '↑', '↓', '→'],
    labelEn: 'Precision Nudge (1u / 10u)',
    labelAr: 'إزاحة دقيقة (1u / 10u)',
    descriptionEn: 'Nudge selection by 1 unit, or hold Shift for 10-unit jumps.',
    descriptionAr: 'تحريك التحديد بمقدار وحدة واحدة، أو 10 وحدات مع الضغط على Shift.',
  },
  {
    id: 'edit-duplicate',
    category: 'editing',
    keys: ['Ctrl', 'D'],
    labelEn: 'Duplicate Selection',
    labelAr: 'تكرار التحديد',
    descriptionEn: 'Duplicate selected contours, live spines, or components.',
    descriptionAr: 'نسخ فوري للمسارات أو السبلاينات أو المكوّنات المحددة.',
  },
  {
    id: 'edit-union',
    category: 'editing',
    keys: ['Shift', 'U'],
    labelEn: 'Union / Remove Overlaps',
    labelAr: 'دمج المسارات وإزالة التداخل',
    descriptionEn: 'Boolean-unite overlapping contours cleanly into a single outline.',
    descriptionAr: 'دمج المسارات المتداخلة بعملية بوليانية إلى مسار نظيف واحد.',
  },
  {
    id: 'edit-delete',
    category: 'editing',
    keys: ['Delete'],
    labelEn: 'Delete Selection',
    labelAr: 'حذف التحديد',
    descriptionEn: 'Remove selected nodes, contours, anchors, or guides.',
    descriptionAr: 'حذف النقاط أو المسارات أو المرتكزات أو المرشدات المحددة.',
  },

  // ─── Navigation & Help ──────────────────────────────────────────────────
  {
    id: 'nav-command-palette',
    category: 'navigation',
    keys: ['Ctrl', 'K'],
    labelEn: 'Command Palette & Glyph Switcher',
    labelAr: 'لوحة الأوامر والتبديل السريع للحروف',
    descriptionEn: 'Jump instantly to any Arabic glyph, studio section, or export command.',
    descriptionAr: 'الانتقال الفوري لأي حرف عربي أو قسم أو أمر تصدير.',
  },
  {
    id: 'nav-cycle-tabs',
    category: 'navigation',
    keys: ['Ctrl', 'Tab'],
    labelEn: 'Cycle Open Glyph Tabs',
    labelAr: 'التنقل بين تبويبات الحروف المفتوحة',
    descriptionEn: 'Switch forward or backward (Ctrl+Shift+Tab) between open glyph tabs.',
    descriptionAr: 'التبديل للأمام أو الخلف (Ctrl+Shift+Tab) بين الحروف المفتوحة.',
  },
  {
    id: 'nav-close-tab',
    category: 'navigation',
    keys: ['Alt', 'W'],
    labelEn: 'Close Active Glyph Tab',
    labelAr: 'إغلاق تبويب الحرف الحالي',
    descriptionEn: 'Close the active glyph tab; reopen anytime with Ctrl+Shift+T.',
    descriptionAr: 'إغلاق التبويب الحالي مع إمكانية إعادته عبر Ctrl+Shift+T.',
  },
  {
    id: 'nav-step-glyph',
    category: 'navigation',
    keys: ['[', '/', ']'],
    labelEn: 'Previous / Next Glyph',
    labelAr: 'الحرف السابق / التالي',
    descriptionEn: 'Step backward or forward through the font glyph inventory.',
    descriptionAr: 'الانتقال المباشر إلى الحرف السابق أو التالي في مخزون الخط.',
  },
  {
    id: 'nav-preferences',
    category: 'navigation',
    keys: ['Ctrl', ','],
    labelEn: 'Studio Preferences',
    labelAr: 'تفضيلات الاستوديو العامة',
    descriptionEn: 'Open global MAHARIF preferences (canvas nudge, handles, autosave, shortcuts).',
    descriptionAr: 'فتح مركز تفضيلات التطبيق العامة (التحريك الدقيق، حجم النقاط، الحفظ التلقائي، الاختصارات).',
  },
  {
    id: 'nav-shortcuts-help',
    category: 'navigation',
    keys: ['?'],
    labelEn: 'Keyboard Shortcuts Guide',
    labelAr: 'دليل اختصارات لوحة المفاتيح',
    descriptionEn: 'Open or close this searchable shortcuts reference modal.',
    descriptionAr: 'فتح أو إغلاق نافذة مرجع اختصارات لوحة المفاتيح القابلة للبحث.',
  },
  {
    id: 'nav-escape',
    category: 'navigation',
    keys: ['Esc'],
    labelEn: 'Cancel / Close Dialog',
    labelAr: 'إلغاء / إغلاق النافذة',
    descriptionEn: 'Cancel active drawing path, clear selection, or close open modals.',
    descriptionAr: 'إلغاء الرسم الجاري أو إلغاء التحديد أو إغلاق النوافذ المفتوحة.',
  },
] as const;

export function filterKeyboardShortcuts(
  query: string,
  locale: 'en' | 'ar',
): KeyboardShortcutEntry[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [...KEYBOARD_SHORTCUTS];

  return KEYBOARD_SHORTCUTS.filter((item) => {
    const primaryLabel = locale === 'ar' ? item.labelAr : item.labelEn;
    const secondaryLabel = locale === 'ar' ? item.labelEn : item.labelAr;
    const desc = locale === 'ar' ? item.descriptionAr : item.descriptionEn;
    const keysStr = item.keys.join(' ').toLowerCase();
    return (
      primaryLabel.toLowerCase().includes(normalized) ||
      secondaryLabel.toLowerCase().includes(normalized) ||
      desc.toLowerCase().includes(normalized) ||
      keysStr.includes(normalized)
    );
  });
}
