import type {
  WorkflowBranchSelection,
  WorkflowStageSpec,
} from './workflowGuideTypes';

export function buildWorkflowStage02Construction(
  selection: WorkflowBranchSelection,
): WorkflowStageSpec {
  if (selection.origin === 'illustrator_bridge') {
    return {
      id: 'stage-02-construction',
      number: '02',
      navLabel: { en: 'Illustrator Bridge', ar: 'جسر Illustrator' },
      title: {
        en: 'Design in Adobe Illustrator & Sync Back 1:1',
        ar: 'التصميم عبر جسر Adobe Illustrator والمزامنة 1:1',
      },
      subtitle: {
        en: 'Export exact UPM artboards from MAHARIF, draw in Illustrator, and sync glyphs & anchors back.',
        ar: 'صدّر ألواحاً هندسية بمقياس 1:1 إلى Illustrator ثم أعد مزامنة الحروف والمرتكزات تلقائياً.',
      },
      diagram: 'illustrator_bridge',
      checklist: [
        {
          id: 's2-bridge-export-kit',
          title: {
            en: 'Generate the 1:1 Illustrator Bridge Kit or SVG Sheet',
            ar: 'ولّد حزمة جسر Illustrator (1pt = 1u) أو لوحة SVG الشاملة',
          },
          detail: {
            en: 'Open AI Bridge → Export, select a scope (18 Core Roots, Arabic Letters, or Custom), and download the JSX Artboard Kit (.zip) with metric guides and anchor layers.',
            ar: 'من تبويب «جسر Illustrator»، اختر النطاق (18 جذراً عربياً أو الحروف أو اختيار مخصص) وحمّل حزمة JSX (.zip) المجهّزة بخطوط المقاييس وطبقة المرتكزات.',
          },
        },
        {
          id: 's2-bridge-draw',
          title: {
            en: 'Draw Outlines & Position Anchors in Illustrator',
            ar: 'ارسم المحارف وضع المرتكزات داخل Illustrator',
          },
          detail: {
            en: 'Run the included JSX script in Illustrator to build calibrated artboards, draw closed vector paths on the glyph layer, and keep baseline & sidebearing guides intact.',
            ar: 'شغّل سكربت JSX داخل Illustrator لإنشاء الألواح المعايرة، وارسم مسارات مغلقة مع احترام خط الأساس وطبقات المرتكزات والهوامش.',
          },
        },
        {
          id: 's2-bridge-sync',
          title: {
            en: 'Switch to Receive & Sync to Import Everything Automatically',
            ar: 'انتقل إلى «استقبال ومزامنة» لاستيراد الحروف تلقائياً',
          },
          detail: {
            en: 'Drop exported artboard files into AI Bridge → Receive, review the diff, and apply with Auto-Fix, Advance Width sync, Anchor import, and optional Arabic Sibling generation.',
            ar: 'اسحب الملفات المصدّرة إلى وضع الاستقبال في الجسر، وراجع المعاينة قبل التطبيق مع خيارات تحديث عرض الخطوة واستيراد المرتكزات والإصلاح التلقائي وتوليد الأشقاء.',
          },
        },
      ],
      tools: [
        {
          name: { en: 'Illustrator JSX Bridge Kit (1:1)', ar: 'حزمة جسر Illustrator (سكربت JSX)' },
          location: { en: 'AI Bridge → Export', ar: 'جسر Illustrator ← تصدير' },
          purpose: {
            en: 'Builds calibrated 1pt = 1u Illustrator artboards with baseline, mark zones, and anchor layers.',
            ar: 'ينشئ ألواح Illustrator معايرة بدقة 1pt = 1u مع خطوط الصاعد والهابط وطبقة المرتكزات.',
          },
        },
        {
          name: { en: 'Universal SVG Sheet', ar: 'لوحة SVG الشاملة' },
          location: { en: 'AI Bridge → Export', ar: 'جسر Illustrator ← تصدير' },
          purpose: {
            en: 'Single multi-glyph SVG blueprint compatible with Illustrator, Figma, Inkscape, or Affinity.',
            ar: 'لوحة SVG مجمّعة متوافقة مع Illustrator وFigma وInkscape وAffinity.',
          },
        },
        {
          name: { en: 'Bridge Sync Workbench', ar: 'منصة الاستقبال والمزامنة' },
          location: { en: 'AI Bridge → Receive', ar: 'جسر Illustrator ← استقبال' },
          purpose: {
            en: 'Analyzes returning files, runs automatic outline cleanup, imports anchors, and updates metrics.',
            ar: 'يحلل الملفات العائدة ويدير الإصلاح التلقائي واستيراد المرتكزات وتحديث المقاييس.',
          },
        },
      ],
      proTips: [
        {
          en: 'Start with the 18 Core Roots scope to test proportions in MAHARIF before drawing the full character set.',
          ar: 'ابدأ بنطاق «18 جذراً عربياً» لاختبار الإيقاع داخل محارف قبل استثمار الوقت في رسم بقية الحروف.',
        },
        {
          en: 'Enable Auto-Fix and Generate Arabic Siblings during sync to save hours of repetitive dotting.',
          ar: 'فعّل خياري «الإصلاح التلقائي» و«توليد الأشقاء العرب» أثناء المزامنة لتوفير ساعات من العمل المتكرر.',
        },
      ],
      pitfalls: [
        {
          en: 'Renaming artboards or moving shapes off the generated artboard grid breaks automatic slot matching.',
          ar: 'تغيير أسماء الألواح (Artboards) أو إخراج المسارات خارج حدودها يعطّل المطابقة التلقائية عند العودة.',
        },
      ],
      launchTarget: 'bridge',
      launchLabel: { en: 'Open AI Bridge', ar: 'فتح جسر Illustrator' },
    };
  }

  if (selection.origin === 'import_svg') {
    return {
      id: 'stage-02-construction',
      number: '02',
      navLabel: { en: 'Import SVG', ar: 'استيراد SVG' },
      title: {
        en: 'Batch SVG Import, Auto-Mapping & Cleanup',
        ar: 'استيراد ملفات SVG، المطابقة التلقائية، والتنظيف',
      },
      subtitle: {
        en: 'Bring existing SVG vectors into Inventory and normalize them to your UPM baseline.',
        ar: 'أدخل ملفات SVG الجاهزة إلى المخزون ووحّد مقياسها ومحاذاة خط الأساس تلقائياً.',
      },
      diagram: 'import_svg_pipeline',
      checklist: [
        {
          id: 's2-svg-prepare',
          title: {
            en: 'Expand Strokes & Name Files by Glyph or Unicode',
            ar: 'حوّل الحدود إلى مسارات وسمّ الملفات بأسماء المحارف',
          },
          detail: {
            en: 'In Illustrator/Figma, expand strokes into closed fills and name files cleanly (e.g., beh.init.svg or U+0628.svg) for instant slot matching.',
            ar: 'حوّل أي حد (Stroke) إلى مسار مغلق قبل التصدير، وسمّ الملفات بالاسم الإنتاجي أو رمز Unicode مثل beh.init.svg للمطابقة الفورية.',
          },
        },
        {
          id: 's2-svg-batch',
          title: {
            en: 'Drop Files into Batch SVG Import in Inventory',
            ar: 'استورد الملفات دفعة واحدة عبر المخزون',
          },
          detail: {
            en: 'Drag multiple .svg files onto Inventory (or click Batch Import) to preview slot assignments, scale to UPM, and align to Baseline Y = 0.',
            ar: 'اسحب ملفات .svg مباشرة إلى شاشة «المخزون» (أو افتح الاستيراد المجمّع) لمراجعة المطابقة وتوحيد المقياس على خط الأساس Y = 0.',
          },
        },
        {
          id: 's2-svg-cleanup',
          title: {
            en: 'Run Batch Auto-Fix & Remove Overlaps',
            ar: 'شغّل الإصلاح التلقائي المجمّع وأزل التداخلات',
          },
          detail: {
            en: 'Run Batch Auto-Fix in Inventory to normalize contour direction and close paths, then merge overlaps in Workspace using Shift+U.',
            ar: 'شغّل «الإصلاح التلقائي المجمّع» في المخزون لضبط اتجاه المسارات وإغلاقها، ثم أزل أي تداخل في شاشة الرسم عبر Shift+U.',
          },
        },
      ],
      tools: [
        {
          name: { en: 'Batch SVG Import', ar: 'الاستيراد المجمّع لملفات SVG' },
          location: { en: 'Inventory', ar: 'المخزون' },
          purpose: {
            en: 'Auto-maps dozens of SVG files to Arabic Unicode and positional slots in one step.',
            ar: 'مطابقة عشرات ملفات SVG تلقائياً مع خانات الحروف والأشكال الموضعية دفعة واحدة.',
          },
        },
        {
          name: { en: 'Batch Auto-Fix (with Undo)', ar: 'الإصلاح التلقائي المجمّع' },
          location: { en: 'Inventory / Build & Export', ar: 'المخزون / البناء والتصدير' },
          purpose: {
            en: 'Fixes contour winding, open paths, and coordinate rounding project-wide safely.',
            ar: 'يصحح اتجاه المسارات والمسارات المفتوحة وتقريب الإحداثيات مع إمكانية التراجع.',
          },
        },
        {
          name: { en: 'Boolean Union / Remove Overlaps', ar: 'الدمج وإزالة التداخلات' },
          shortcut: 'Shift+U',
          location: { en: 'Workspace', ar: 'الرسم' },
          purpose: {
            en: 'Unifies overlapping shapes into clean single-winding OpenType contours.',
            ar: 'يدمج الأشكال المتداخلة في مسار نظيف جاهز لتصدير OpenType.',
          },
        },
      ],
      proTips: [
        {
          en: 'Need live artboard guidelines in Illustrator? Switch to the Illustrator Bridge path in the top bar.',
          ar: 'إذا كنت لا تزال ترسم داخل Illustrator، جرّب مسار «جسر Illustrator» من الأعلى للحصول على ألواح 1:1 جاهزة.',
        },
      ],
      pitfalls: [
        {
          en: 'Unexpanded SVG strokes or stray clipping masks import as open paths that fail font compilation.',
          ar: 'الملفات المحتوية على حدود غير محوّلة (Strokes) أو أقنعة قص تستورد كمسارات مفتوحة تمنع بناء الخط.',
        },
      ],
      launchTarget: 'batch_svg',
      launchLabel: { en: 'Open Batch SVG Import', ar: 'فتح الاستيراد المجمّع لـ SVG' },
      secondaryLaunchTarget: 'inventory',
      secondaryLaunchLabel: { en: 'Inventory', ar: 'المخزون' },
    };
  }

  if (selection.origin === 'import_font') {
    return {
      id: 'stage-02-construction',
      number: '02',
      navLabel: { en: 'Import Font', ar: 'استيراد خط جاهز' },
      title: {
        en: 'Import Existing OTF / TTF / WOFF & Expand',
        ar: 'استيراد خط OTF / TTF / WOFF وتطويره',
      },
      subtitle: {
        en: 'Parse binary fonts with outlines, GSUB shaping, GPOS anchors, and kerning preserved.',
        ar: 'استورد ملفات الخطوط الجاهزة مع الحفاظ على المنحنيات وجداول GSUB وGPOS والتقارب.',
      },
      diagram: 'import_font_binary',
      checklist: [
        {
          id: 's2-font-import',
          title: {
            en: 'Import the Source Binary Font',
            ar: 'استورد ملف الخط المصدري (OTF / TTF / WOFF)',
          },
          detail: {
            en: 'Open Import Font from Welcome or Projects to convert the binary into a fully editable MAHARIF project with metrics and OpenType tables intact.',
            ar: 'اختر «استيراد خط جاهز» من الشاشة الترحيبية أو المشاريع لتحويله إلى مشروع قابل للتحرير مع المقاييس وجداول OpenType.',
          },
        },
        {
          id: 's2-font-snapshot',
          title: {
            en: 'Save a Baseline Snapshot & Audit Missing Slots',
            ar: 'احفظ لقطة أمان وراجع الخانات الناقصة في المخزون',
          },
          detail: {
            en: 'Create a Project Snapshot before major edits, then filter Inventory by status to spot missing Arabic forms, marks, or numerals.',
            ar: 'أنشئ لقطة للمشروع (Snapshot) قبل التعديل، ثم استعرض المخزون لاكتشاف الخانات العربية أو التشكيل الناقص.',
          },
        },
        {
          id: 's2-font-merge-latin',
          title: {
            en: 'Refine Outlines or Merge a Companion Latin Font',
            ar: 'حسّن المنحنيات أو ادمج خطاً لاتينياً مرافقاً',
          },
          detail: {
            en: 'Edit Bezier nodes (N) directly in Workspace, and use Merge Latin Font from Inventory if your Arabic typeface needs matched Latin glyphs.',
            ar: 'عدّل العقد (N) داخل شاشة الرسم، واستخدم «دمج خط لاتيني» من المخزون إذا أردت إضافة حروف لاتينية متناسقة مع الخط.',
          },
        },
      ],
      tools: [
        {
          name: { en: 'Binary Font Importer', ar: 'مستورد الخطوط الثنائية' },
          location: { en: 'Welcome / Projects', ar: 'الترحيب / المشاريع' },
          purpose: {
            en: 'Extracts CFF/glyf outlines, GSUB features, GPOS anchors, and kerning pairs.',
            ar: 'يستخرج المنحنيات وجداول الربط GSUB والمرتكزات والتقارب GPOS.',
          },
        },
        {
          name: { en: 'Merge Latin Font', ar: 'دمج خط لاتيني' },
          location: { en: 'Inventory', ar: 'المخزون' },
          purpose: {
            en: 'Imports Latin glyphs and scales them harmoniously to your Arabic baseline and UPM.',
            ar: 'يدمج الحروف اللاتينية مع مواءمة المقياس وخط الأساس مع خطك العربي.',
          },
        },
        {
          name: { en: 'Project Snapshots', ar: 'لقطات المشروع (Snapshots)' },
          location: { en: 'Projects / AI Bridge', ar: 'المشاريع / الجسر' },
          purpose: {
            en: 'Creates instant restore points before bulk edits or auto-fixes.',
            ar: 'ينشئ نقاط استعادة فورية قبل التعديلات الجذرية أو الإصلاحات الشاملة.',
          },
        },
      ],
      proTips: [
        {
          en: 'Always verify that your license permits modifying or expanding an existing commercial font file.',
          ar: 'تأكد دائماً من امتلاكك حق التعديل القانوني قبل تطوير أو إعادة تصدير أي خط تجاري قائم.',
        },
      ],
      pitfalls: [
        {
          en: 'Imported TrueType fonts often have high point density; simplify curves gently before enabling Variable Font interpolation.',
          ar: 'خطوط TTF المستوردة قد تحوي عقداً كثيرة؛ نظّف المنحنيات قبل تفعيل التدرّج المتغير (Variable Font).',
        },
      ],
      launchTarget: 'import_font',
      launchLabel: { en: 'Import Font File', ar: 'استيراد خط OTF / TTF' },
    };
  }

  // Draw in MAHARIF — 3 Real Drawing Engines: Live Spine (W), Qalam Brush (Q), Bezier (P/N)
  if (selection.drawingStyle === 'qalam_brush') {
    return {
      id: 'stage-02-construction',
      number: '02',
      navLabel: { en: 'Qalam Brush (Q)', ar: 'فرشاة القلم (Q)' },
      title: {
        en: 'Calligraphic Drawing with Qalam Brush (Q)',
        ar: 'الرسم الخطّي الحر بأداة فرشاة القلم (Q)',
      },
      subtitle: {
        en: 'Sketch authentic Arabic strokes with calibrated reed-pen angle and project-wide style sync.',
        ar: 'ارسم ضربات خط عربي طبيعية بزاوية قصبة مضبوطة ومزامنة فورية لنمط القلم عبر المشروع.',
      },
      diagram: 'draw_qalam',
      branchDimensions: ['drawingStyle'],
      checklist: [
        {
          id: 's2-qalam-setup',
          title: {
            en: 'Calibrate Qalam Width & Nib Angle (Q)',
            ar: 'اضبط عرض القصبة وزاوية القلم (Q)',
          },
          detail: {
            en: 'Press Q in Workspace to activate the Qalam Brush, configure nib angle (e.g., 35°–45°) and stroke thickness, then sync the Qalam style across the project.',
            ar: 'اضغط Q داخل شاشة الرسم لتفعيل فرشاة القلم، واضبط زاوية القصبة (35°–45°) وسماكتها ثم زامن نمط القلم على مستوى المشروع.',
          },
        },
        {
          id: 's2-qalam-draw',
          title: {
            en: 'Draw Core Letterforms & Check Optical Thickness (M)',
            ar: 'ارسم الحروف الأساسية وقِس السماكات البصرية (M)',
          },
          detail: {
            en: 'Draw fluid strokes along the baseline, toggle Wireframe (Shift+W) to inspect structure, and use the Optical Caliper (M) to verify stem consistency.',
            ar: 'ارسم الحروف بانسيابية على خط الأساس، وفعّل وضع الأسلاك (Shift+W) وأداة القياس البصري (M) للتأكد من اتساق السماكات.',
          },
        },
        {
          id: 's2-qalam-polish',
          title: {
            en: 'Merge Overlapping Strokes & Refine Nodes (N)',
            ar: 'ادمج الضربات المتداخلة وهذّب العقد (N)',
          },
          detail: {
            en: 'Select intersecting brush strokes and press Shift+U to remove overlaps cleanly, then fine-tune outer curves with the Node Editor (N).',
            ar: 'حدّد الضربات المتداخلة واضغط Shift+U لإزالة التداخلات، ثم هذّب المنحنيات النهائية بأداة العقد (N).',
          },
        },
      ],
      tools: [
        {
          name: { en: 'Qalam Brush Tool', ar: 'أداة فرشاة القلم (Qalam)' },
          shortcut: 'Q',
          location: { en: 'Workspace', ar: 'الرسم' },
          purpose: {
            en: 'Freehand calligraphic drawing with consistent reed-pen angle and project style sync.',
            ar: 'رسم خطّي حر بزاوية قصبة ثابتة مع مزامنة إعدادات القلم عبر المشروع.',
          },
        },
        {
          name: { en: 'Optical Caliper', ar: 'أداة القياس البصري' },
          shortcut: 'M',
          location: { en: 'Workspace', ar: 'الرسم' },
          purpose: {
            en: 'Measures exact stem widths and distances in font units directly on canvas.',
            ar: 'تقيس سماكة الأذرع والمسافات بدقة وحدات الخط مباشرة على اللوحة.',
          },
        },
        {
          name: { en: 'Boolean Union / Remove Overlaps', ar: 'الدمج وإزالة التداخلات' },
          shortcut: 'Shift+U',
          location: { en: 'Workspace', ar: 'الرسم' },
          purpose: {
            en: 'Fuses overlapping calligraphic strokes into a clean closed OpenType contour.',
            ar: 'توحّد الضربات المتداخلة في مسار مغلق نظيف خالٍ من التقاطعات.',
          },
        },
      ],
      proTips: [
        {
          en: 'Use Sync Project Qalam Style so every new glyph inherits your exact nib angle and thickness.',
          ar: 'استفد من مزامنة نمط القلم للمشروع لضمان ثبات زاوية القصبة وسماكتها في كل الحروف.',
        },
        {
          en: 'Hold Space to preview solid black fills at any moment while refining strokes.',
          ar: 'اضغط مطولاً على Space لمعاينة الكتلة السوداء الصافية للحرف أثناء التهذيب.',
        },
      ],
      pitfalls: [
        {
          en: 'Leaving overlapping brush strokes unmerged creates hollow counter artifacts in some PDF viewers.',
          ar: 'ترك ضربات القلم متداخلة دون دمج قد يسبب فراغات بيضاء غير مرغوبة في بعض عارضات PDF.',
        },
      ],
      launchTarget: 'workspace',
      launchLabel: { en: 'Open Workspace (Q)', ar: 'فتح شاشة الرسم (Q)' },
    };
  }

  if (selection.drawingStyle === 'bezier_nodes') {
    return {
      id: 'stage-02-construction',
      number: '02',
      navLabel: { en: 'Bezier Drawing (P/N)', ar: 'رسم بيزييه (P/N)' },
      title: {
        en: 'Precision Cubic Bezier, Shapes & Booleans',
        ar: 'الرسم المتجهي الدقيق بمنحنيات بيزييه والأشكال',
      },
      subtitle: {
        en: 'Construct geometric, Kufi, or editorial outlines with full control over nodes, handles, and curvature.',
        ar: 'ابنِ خطوطاً كوفية أو هندسية أو تحريرية بتحكم كامل في العقد والمقابض والانحناء.',
      },
      diagram: 'draw_bezier',
      branchDimensions: ['drawingStyle'],
      checklist: [
        {
          id: 's2-bezier-pen',
          title: {
            en: 'Plot Extrema Nodes with Pen (P) & Shapes (R)',
            ar: 'ارسم نقاط الذروة بالقلم (P) والأشكال الهندسية (R)',
          },
          detail: {
            en: 'Press P to place on-curve nodes at horizontal and vertical extrema, or use Shapes (R) for geometric rectangles, circles, and Arabic diamond dots.',
            ar: 'استخدم القلم (P) لوضع العقد عند الذروات الأفقية والرأسية، وأداة الأشكال (R) للمستطيلات والدوائر والنقاط المعينية العربية.',
          },
        },
        {
          id: 's2-bezier-nodes',
          title: {
            en: 'Sculpt Handles (N), Slice (K) & Inspect Curvature',
            ar: 'عدّل المقابض (N) واقطع المسارات (K) وافحص الانحناء',
          },
          detail: {
            en: 'Use Node Editor (N) to balance smooth/corner handles, Knife (K) to split contours, and toggle Curvature Comb & Wireframe (Shift+W) to spot kinks.',
            ar: 'استعمل أداة العقد (N) لموازنة المقابض والسكين (K) للقطع، وفعّل مشط الانحناء ووضع الأسلاك (Shift+W) لكشف أي انكسار في المنحنى.',
          },
        },
        {
          id: 's2-bezier-booleans',
          title: {
            en: 'Unify Shapes (Shift+U) & Measure Stems (M)',
            ar: 'ادمج الأشكال (Shift+U) وقِس السماكات (M)',
          },
          detail: {
            en: 'Apply Boolean Union / Remove Overlaps (Shift+U), verify stem widths with Optical Caliper (M), and toggle Grid (G) and Snap (S) for geometric precision.',
            ar: 'وحّد الأشكال المتقاطعة عبر Shift+U، وتأكد من تساوي السماكات بالقياس البصري (M) مع الشبكة (G) والالتقاط (S).',
          },
        },
      ],
      tools: [
        {
          name: { en: 'Pen & Node Tools', ar: 'أداتا القلم والعقد' },
          shortcut: 'P / N',
          location: { en: 'Workspace', ar: 'الرسم' },
          purpose: {
            en: 'Create cubic Bezier contours and edit smooth, symmetric, or corner handles.',
            ar: 'إنشاء منحنيات بيزييه التكعيبية وضبط العقد الناعمة والمتناظرة والزوايا.',
          },
        },
        {
          name: { en: 'Geometric Shapes & Knife', ar: 'الأشكال الهندسية والسكين' },
          shortcut: 'R / K',
          location: { en: 'Workspace', ar: 'الرسم' },
          purpose: {
            en: 'Draw rectangles, ellipses, Arabic diamond dots, and slice paths cleanly.',
            ar: 'رسم المستطيلات والدوائر والنقاط المعينية العربية وتقطيع المسارات بدقة.',
          },
        },
        {
          name: { en: 'Boolean Union & Optical Caliper', ar: 'الدمج البولياني والقياس البصري' },
          shortcut: 'Shift+U / M',
          location: { en: 'Workspace', ar: 'الرسم' },
          purpose: {
            en: 'Merge overlapping outlines and measure exact stem widths in font units.',
            ar: 'دمج المسارات المتداخلة وقياس سماكات الأذرع بوحدات الخط.',
          },
        },
        {
          name: { en: 'Wireframe & Solid Preview', ar: 'وضع الأسلاك والمعاينة الصافية' },
          shortcut: 'Shift+W / Space',
          location: { en: 'Workspace', ar: 'الرسم' },
          purpose: {
            en: 'Toggle pure contour outlines or hold Space to inspect the solid black letterform.',
            ar: 'التبديل إلى خطوط الهيكل أو الضغط المطول على Space لمعاينة الكتلة السوداء.',
          },
        },
      ],
      proTips: [
        {
          en: 'Fewer nodes produce smoother curves and make Variable Font interpolation dramatically easier.',
          ar: 'تقليل عدد العقد يمنحك منحنيات أنعم ويجعل التوافق بين أوزان الخط المتغير أسهل بكثير.',
        },
      ],
      pitfalls: [
        {
          en: 'Crossing Bezier handles past each other creates hidden loops that break rasterization at small sizes.',
          ar: 'تقاطع مقابض بيزييه يولّد عقداً مخفية تشوّه الحرف في الأحجام الصغيرة.',
        },
      ],
      launchTarget: 'workspace',
      launchLabel: { en: 'Open Workspace (P)', ar: 'فتح شاشة الرسم (P)' },
    };
  }

  // Default: Draw in MAHARIF -> Live Variable Spine (W)
  return {
    id: 'stage-02-construction',
    number: '02',
    navLabel: { en: 'Live Spine (W)', ar: 'السبلاين الحي (W)' },
    title: {
      en: 'Non-Destructive Drawing with Live Spine (W)',
      ar: 'الرسم غير التدميري بأداة السبلاين الحي (W)',
    },
    subtitle: {
      en: 'Design from an editable centerline with variable width, nib angle, and instant family weight scaling.',
      ar: 'صمّم من مسار مركزي حي بعرض متغير وزاوية قصبة مع قابلية تغيير سماكة الخط بالكامل لاحقاً.',
    },
    diagram: 'draw_live_spine',
    branchDimensions: ['drawingStyle'],
    checklist: [
      {
        id: 's2-spine-draw',
        title: {
          en: 'Draw Core Letter Skeletons with Live Spine (W)',
          ar: 'ارسم هيكل الحرف بأداة السبلاين الحي (W)',
        },
        detail: {
          en: 'Press W in Workspace to draw a clean centerline, then adjust width stops, nib angle, and Tarwis/chisel terminals without baking outlines prematurely.',
          ar: 'اضغط W داخل شاشة الرسم لرسم المسار المركزي، وعدّل سماكة كل نقطة وزاوية القصبة والترويسة دون تجميد المسار مبكراً.',
        },
      },
      {
        id: 's2-spine-scale',
        title: {
          en: 'Balance Project Weight & Inspect Filled Silhouette',
          ar: 'وازن سماكة المشروع وعاين الكتلة الحية',
        },
        detail: {
          en: 'Hold Space for solid black preview, measure stems with Optical Caliper (M), and use Scale Project Live Spines Weight to tune weight across all glyphs together.',
          ar: 'اضغط Space مطولاً لمعاينة السواد الصافي، وقِس السماكات بأداة M، وعدّل سماكة جميع مسارات السبلاين في المشروع دفعة واحدة عند الحاجة.',
        },
      },
      {
        id: 's2-spine-expand',
        title: {
          en: 'Keep Live Spines for Weight Variants or Expand to Bezier',
          ar: 'احتفظ بالسبلاين لتوليد الأوزان أو حوّله لبيزييه عند التهذيب',
        },
        detail: {
          en: 'Keep spines live if you plan to generate Light/Bold weight variants in Build & Export; expand only when manual Bezier sculpting (N) is needed.',
          ar: 'أبقِ المسارات حية إذا كنت ستولّد عائلة أوزان تلقائياً من «البناء والتصدير»، أو حوّلها إلى بيزييه للتهذيب اليدوي بالعقد (N).',
        },
      },
    ],
    tools: [
      {
        name: { en: 'Live Variable Spine', ar: 'أداة السبلاين الحي' },
        shortcut: 'W',
        location: { en: 'Workspace', ar: 'الرسم' },
        purpose: {
          en: 'Draws editable strokes with variable thickness profiles, nib angles, and calligraphic terminals.',
          ar: 'يرسم مسارات حية بسماكة متغيرة وزاوية قصبة ونهايات خطّية قابلة للتعديل.',
        },
      },
      {
        name: { en: 'Scale Project Live Spines Weight', ar: 'تعديل سماكة السبلاين للمشروع' },
        location: { en: 'Workspace Inspector', ar: 'لوحة الخصائص في الرسم' },
        purpose: {
          en: 'Adjusts stroke weight uniformly across every Live Spine glyph in the project.',
          ar: 'يعدّل سماكة جميع الحروف المرسومة بالسبلاين الحي دفعة واحدة.',
        },
      },
      {
        name: { en: 'Optical Caliper & Preview', ar: 'القياس البصري والمعاينة الصافية' },
        shortcut: 'M / Space',
        location: { en: 'Workspace', ar: 'الرسم' },
        purpose: {
          en: 'Verify optical stem consistency in font units and preview solid black silhouettes.',
          ar: 'التحقق من اتساق سماكات الحروف بوحدات الخط ومعاينة الكتلة السوداء.',
        },
      },
    ],
    proTips: [
      {
        en: 'Live Spine projects unlock one-click Weight Variant generation (Light, Medium, Bold, Black) in Build & Export.',
        ar: 'المشاريع المصممة بالسبلاين الحي تتيح لك توليد أوزان إضافية (خفيف، متوسط، عريض) بنقرة واحدة في «البناء والتصدير».',
      },
    ],
    pitfalls: [
      {
        en: 'Expanding Live Spines too early sacrifices global weight adjustments—expand only for final micro-sculpting.',
        ar: 'تحويل السبلاين إلى مسار جامد مبكراً يفقدك ميزة تعديل السماكة الشامل؛ أجّله لمرحلة التهذيب النهائي.',
      },
    ],
    launchTarget: 'workspace',
    launchLabel: { en: 'Open Workspace (W)', ar: 'فتح شاشة الرسم (W)' },
  };
}
