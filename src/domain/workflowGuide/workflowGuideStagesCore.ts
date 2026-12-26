import type { WorkflowStageSpec } from './workflowGuideTypes';

export function buildWorkflowStage01Foundation(): WorkflowStageSpec {
  return {
    id: 'stage-01-foundation',
    number: '01',
    navLabel: { en: 'Foundation & Metrics', ar: 'التأسيس والمقاييس' },
    title: {
      en: 'Foundry Profile, UPM Grid & Arabic Metrics',
      ar: 'بروفايل المسبك، وحدة UPM، والمقاييس العربية',
    },
    subtitle: {
      en: 'Set your foundry identity and vertical proportions before drawing the first curve.',
      ar: 'اضبط هوية المسبك والنسب الرأسية للخط قبل رسم أول منحنى.',
    },
    diagram: 'foundation_metrics',
    checklist: [
      {
        id: 's1-foundry-profile',
        title: {
          en: 'Create a Foundry Profile in Studio Preferences',
          ar: 'أنشئ بروفايل المسبك في تفضيلات التطبيق',
        },
        detail: {
          en: 'Open Preferences (Ctrl+,) → Foundry Profiles to save designer, foundry, 4-char Vendor ID, and license for automatic project prefill and non-destructive export stamping.',
          ar: 'من تفضيلات التطبيق (Ctrl+,) ← بروفايلات المسبك، احفظ المصمم والمسبك ومعرّف Vendor ID والترخيص لتعبئة المشاريع والتصدير تلقائياً.',
        },
      },
      {
        id: 's1-metric-template',
        title: {
          en: 'Pick a Metric Template & UPM Resolution',
          ar: 'اختر قالب المقاييس ودقة UPM',
        },
        detail: {
          en: 'In New Project, choose Naskh Editorial (1000 UPM, body +560), Kufi Geometric (1000 UPM, body +620), Display Modern (2048 UPM), or Custom Metrics.',
          ar: 'في نافذة مشروع جديد، اختر نسخ تحريري (1000 UPM، جسم +560) أو كوفي هندسي (1000 UPM، جسم +620) أو حديث عالي الدقة (2048 UPM) أو مقاييس مخصصة.',
        },
      },
      {
        id: 's1-coverage-preset',
        title: {
          en: 'Select Arabic Character Set Coverage',
          ar: 'حدّد نطاق تغطية المحارف العربية',
        },
        detail: {
          en: 'Choose Standard Arabic, Extended Arabic, or Full Arabic Editorial to scaffold positional forms, Tashkeel marks, numerals, and mandatory Lam-Alef ligatures.',
          ar: 'اختر العربية القياسية أو العربية الموسعة أو التحرير العربي الكامل لتوليد خانات الأشكال الموضعية والتشكيل والأرقام وتراكيب لام ألف تلقائياً.',
        },
      },
    ],
    tools: [
      {
        name: { en: 'Foundry Profiles', ar: 'بروفايلات المسبك' },
        shortcut: 'Ctrl+,',
        location: { en: 'Studio Preferences', ar: 'تفضيلات التطبيق' },
        purpose: {
          en: 'Store multiple foundry or client identities and choose the active profile on export.',
          ar: 'حفظ عدة هويات لمسابك وعملاء مختلفين والاختيار بينها عند التصدير.',
        },
      },
      {
        name: { en: 'New Project Templates', ar: 'قوالب المشروع الجديد' },
        location: { en: 'Welcome / Projects', ar: 'الترحيب / المشاريع' },
        purpose: {
          en: 'Configures Ascender, Descender, Arabic Body Height, and top/bottom mark zones.',
          ar: 'تهيئة الصاعد والهابط وارتفاع الجسم العربي ونطاقي التشكيل العلوي والسفلي.',
        },
      },
      {
        name: { en: 'Geometry Defaults', ar: 'افتراضيات الرسم والهندسة' },
        shortcut: 'Ctrl+,',
        location: { en: 'Studio Preferences', ar: 'تفضيلات التطبيق' },
        purpose: {
          en: 'Configure integer coordinate rounding, snapping tolerances, and grid spacing.',
          ar: 'ضبط تقريب الإحداثيات لأعداد صحيحة وحساسية التقاط الشبكة.',
        },
      },
    ],
    proTips: [
      {
        en: 'Keep top and bottom mark zones clear of Ascender/Descender extremes so Tashkeel never clips in browsers.',
        ar: 'اترك هامشاً واضحاً في نطاقي التشكيل العلوي والسفلي حتى لا تُقص الحركات في المتصفحات وتطبيقات التصميم.',
      },
      {
        en: 'Enable integer coordinate rounding in Preferences to produce cleaner OTF/TTF outlines with smaller file sizes.',
        ar: 'فعّل «تقريب الإحداثيات لأعداد صحيحة» في التفضيلات للحصول على ملفات خط أنظف وأصغر حجماً.',
      },
    ],
    pitfalls: [
      {
        en: 'Changing UPM after drawing dozens of glyphs forces rescaling; pick 1000 or 2048 UPM before starting.',
        ar: 'تغيير وحدة UPM بعد رسم عشرات الحروف يتطلب إعادة التحجيم؛ احسم اختيار 1000 أو 2048 منذ البداية.',
      },
    ],
    launchTarget: 'new_project',
    launchLabel: { en: 'New Font Project', ar: 'إنشاء مشروع خط جديد' },
    secondaryLaunchTarget: 'preferences_foundry',
    secondaryLaunchLabel: { en: 'Foundry Profiles', ar: 'بروفايلات المسبك' },
  };
}

export function buildWorkflowStage03ArabicSystem(): WorkflowStageSpec {
  return {
    id: 'stage-03-arabic-system',
    number: '03',
    navLabel: { en: 'Arabic System & Dots', ar: 'النظام العربي والمكوّنات' },
    title: {
      en: 'Roots, Siblings, Smart Dots & Ligatures',
      ar: 'الجذور، توليد الأشقاء، مكوّنات النقاط، والتراكيب',
    },
    subtitle: {
      en: 'Build core Arabic shapes once, then scale systematically across the full script.',
      ar: 'صمّم الجذور العربية الأساسية مرة واحدة ثم وسّعها تلقائياً على بقية المحارف.',
    },
    diagram: 'arabic_joining_components',
    checklist: [
      {
        id: 's3-generate-siblings',
        title: {
          en: 'Draw Core Roots, then Auto-Generate Arabic Siblings',
          ar: 'ارسم الجذور الأساسية ثم ولّد الأشقاء العرب تلقائياً',
        },
        detail: {
          en: 'Filter Inventory by Core Roots, design base families (Beh, Hah, Seen, Sad, Ain), then run Generate Arabic Siblings to populate dotted relatives automatically.',
          ar: 'فعّل مرشّح الجذور في المخزون، ارسم العائلات الأساسية (ب، ح، س، ص، ع)، ثم شغّل «توليد الأشقاء العرب» لبناء الحروف المنقوطة آلياً.',
        },
      },
      {
        id: 's3-smart-dots-joining',
        title: {
          en: 'Link Smart Dot Components & Unify Joining Seams',
          ar: 'اربط مكوّنات النقاط الذكية ووحّد سماكة الوصلات',
        },
        detail: {
          en: 'Apply Smart Dot Components so editing one dot updates every letter, and verify consistent entry/exit height across Isolated, Initial, Medial, and Final forms.',
          ar: 'استخدم مكوّنات النقاط الذكية لتحديث جميع النقاط من مصدر واحد، وتأكد من تطابق ارتفاع وسماكة الوصلة بين أشكال البداية والوسط والنهاية.',
        },
      },
      {
        id: 's3-ligatures-alternates',
        title: {
          en: 'Complete Lam-Alef, Alternates & Ornament Packs',
          ar: 'أكمل تراكيب لام ألف والبدائل وقوالب الزخارف',
        },
        detail: {
          en: 'Design mandatory Lam-Alef ligatures (rlig), add custom stylistic or contextual alternates (calt, ss01–ss20, swsh, jalt), or insert ready Arabic ornament templates.',
          ar: 'ارسم تراكيب لام ألف الإجبارية (rlig)، وأضف خانات البدائل السياقية أو الزخرفية (calt، ss01–ss20، swsh، jalt) أو أدرج قوالب الزخارف من المخزون.',
        },
      },
    ],
    tools: [
      {
        name: { en: 'Generate Arabic Siblings', ar: 'توليد الأشقاء العرب تلقائياً' },
        location: { en: 'Inventory', ar: 'المخزون' },
        purpose: {
          en: 'Derives Teh, Theh, Jeem, Khah, Sheen, Dad, Ghain, etc. from your core root glyphs.',
          ar: 'يشتق الحروف المتشابهة (ت، ث، ج، خ، ش، ض، غ…) تلقائياً من الجذور المرسومة.',
        },
      },
      {
        name: { en: 'Smart Dot Components', ar: 'مكوّنات النقاط الذكية' },
        location: { en: 'Workspace', ar: 'الرسم' },
        purpose: {
          en: 'Links shared single, double, and triple dots as live reusable components.',
          ar: 'ربط النقطة المفردة والمزدوجة والثلاثية كمكوّنات حية مشتركة عبر الخط.',
        },
      },
      {
        name: { en: 'Add Custom Alternate & Templates', ar: 'إضافة بديل مخصص وقوالب الزخارف' },
        location: { en: 'Inventory', ar: 'المخزون' },
        purpose: {
          en: 'Add contextual/stylistic alternate slots or insert Arabic ornament template packs.',
          ar: 'إضافة خانات بدائل سياقية وجمالية أو إدراج حزم قوالب الزخارف العربية.',
        },
      },
    ],
    proTips: [
      {
        en: 'Use the Multi-Glyph Tab Bar (Ctrl+Tab) to flip between Initial, Medial, and Final forms while matching connection thickness.',
        ar: 'استخدم تبويبات المحارف (Ctrl+Tab) للتنقل السريع بين أشكال البداية والوسط والنهاية ومطابقة سماكة خط الوصل.',
      },
      {
        en: 'Need bilingual Latin support? Use Merge Latin Font from Inventory to pair a matching Latin typeface into your project.',
        ar: 'لإضافة حروف لاتينية متناسقة، استخدم خيار «دمج خط لاتيني» من شاشة المخزون.',
      },
    ],
    pitfalls: [
      {
        en: 'Leaving a microscopic horizontal gap between Initial and Medial forms causes visible cracks in PDFs and browsers.',
        ar: 'ترك فجوة مجهرية بين نهاية الحرف الأولي وبداية الوسطي يظهر كشق أبيض واضح في المتصفحات وملفات PDF.',
      },
    ],
    launchTarget: 'inventory',
    launchLabel: { en: 'Open Inventory', ar: 'فتح المخزون' },
  };
}

export function buildWorkflowStage04Anchors(): WorkflowStageSpec {
  return {
    id: 'stage-04-anchors',
    number: '04',
    navLabel: { en: 'Tashkeel Anchors', ar: 'المرتكزات والتشكيل' },
    title: {
      en: 'GPOS Anchors, Mark Cloud & Ligature Marks',
      ar: 'مرتكزات التشكيل والربط المتصل (GPOS)',
    },
    subtitle: {
      en: 'Position top, bottom, and cursive anchors accurately across bases, marks, and ligatures.',
      ar: 'اضبط مرتكزات التشكيل العلوية والسفلية ومرتكزات الربط المتصل على الحروف والتراكيب.',
    },
    diagram: 'gpos_anchors',
    checklist: [
      {
        id: 's4-batch-anchors',
        title: {
          en: 'Auto-Place Recommended Anchors Across the Project',
          ar: 'أضف المرتكزات الموصى بها تلقائياً للمشروع',
        },
        detail: {
          en: 'In Metrics & Kerning → Metrics & Anchors, run batch anchor placement to generate top/bottom on bases, _top/_bottom on marks, and entry/exit on cursive forms.',
          ar: 'من «المقاييس والتقارب ← المقاييس والمرتكزات»، شغّل إضافة المرتكزات الموصى بها لتوزيع top/bottom على الحروف و_top/_bottom على التشكيل وentry/exit للربط.',
        },
      },
      {
        id: 's4-mark-cloud',
        title: {
          en: 'Refine Anchor Positions with Live Mark Cloud',
          ar: 'اضبط مواضع المرتكزات باستخدام سحابة التشكيل',
        },
        detail: {
          en: 'Switch to the Anchor Tool (A) in Workspace and toggle Mark Cloud to preview Fatha, Damma, Kasra, and Shadda stacked live above and below each glyph.',
          ar: 'فعّل أداة المرتكزات (A) داخل شاشة الرسم مع «سحابة التشكيل» لمعاينة الفتحة والضمة والكسرة والشدة مركّبة مباشرة فوق الحرف وأسفله.',
        },
      },
      {
        id: 's4-mkmk-ligature',
        title: {
          en: 'Verify MarkToMark Stacking & MarkToLigature Components',
          ar: 'تحقق من تكديس الشدة ومرتكزات التراكيب (MarkToLigature)',
        },
        detail: {
          en: 'Ensure Shadda carries both _top and top for MarkToMark stacking, and assign separate component anchors (0 and 1) on Lam-Alef ligatures.',
          ar: 'تأكد من وجود مرتكزات التكديس (mkmk) على الشدة لتعلوها الحركات، وخصّص مرتكزاً منفصلاً لكل مكوّن داخل تركيب «لا» عبر MarkToLigature.',
        },
      },
    ],
    tools: [
      {
        name: { en: 'Anchor Tool', ar: 'أداة المرتكزات' },
        shortcut: 'A',
        location: { en: 'Workspace', ar: 'الرسم' },
        purpose: {
          en: 'Place and drag top, bottom, _top, _bottom, entry, and exit anchors directly on canvas.',
          ar: 'إضافة وتحريك مرتكزات top وbottom و_top و_bottom وentry وexit مباشرة على اللوحة.',
        },
      },
      {
        name: { en: 'Live Mark Cloud', ar: 'سحابة التشكيل الحية' },
        location: { en: 'Workspace', ar: 'الرسم' },
        purpose: {
          en: 'Renders translucent Tashkeel marks attached to the glyph’s active anchors in real time.',
          ar: 'تعرض علامات التشكيل مركّبة بشفافية على مرتكزات الحرف لحظياً أثناء التحريك.',
        },
      },
      {
        name: { en: 'Anchors Readiness Matrix', ar: 'مصفوفة جاهزية المرتكزات' },
        location: { en: 'Metrics & Kerning → Metrics & Anchors', ar: 'المقاييس والتقارب ← المقاييس والمرتكزات' },
        purpose: {
          en: 'Audits missing anchors across all drawn glyphs and inserts recommended defaults in one click.',
          ar: 'تكشف المحارف الناقصة للمرتكزات وتضيف المرتكزات الموصى بها دفعة واحدة.',
        },
      },
    ],
    proTips: [
      {
        en: 'For tall letters like Alef and Lam, place the top anchor above the optical center of the stem rather than the bounding-box midpoint.',
        ar: 'في الحروف الطويلة كالألف واللام، ضع المرتكز العلوي فوق المركز البصري للعمود لا في منتصف الصندوق الهندسي.',
      },
      {
        en: 'Diacritic marks must keep Advance Width = 0 so they attach via GPOS without pushing adjacent letters apart.',
        ar: 'يجب أن يبقى عرض الخطوة (Advance Width) لعلامات التشكيل مساوياً للصفر حتى لا تُحدث فراغاً بين الحروف.',
      },
    ],
    pitfalls: [
      {
        en: 'Putting a single top anchor on Lam-Alef causes marks meant for Lam and Alef to collide on top of each other.',
        ar: 'وضع مرتكز علوي واحد فقط على تركيب «لا» يؤدي إلى تصادم حركة اللام مع حركة الألف فوق بعضهما.',
      },
    ],
    launchTarget: 'metrics',
    launchLabel: { en: 'Open Metrics & Anchors', ar: 'فتح المقاييس والمرتكزات' },
    secondaryLaunchTarget: 'workspace',
    secondaryLaunchLabel: { en: 'Anchor Tool (A)', ar: 'أداة المرتكزات (A)' },
  };
}
