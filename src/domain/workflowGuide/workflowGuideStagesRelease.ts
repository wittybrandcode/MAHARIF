import type {
  WorkflowBranchSelection,
  WorkflowStageSpec,
} from './workflowGuideTypes';

export function buildWorkflowStage05MetricsAndArchitecture(
  selection: WorkflowBranchSelection,
): WorkflowStageSpec {
  if (selection.architecture === 'variable_font') {
    return {
      id: 'stage-05-metrics-arch',
      number: '05',
      navLabel: { en: 'Variable Font (4 Axes)', ar: 'المقاييس والخط المتغير' },
      title: {
        en: 'Variable Font Masters & 4 Axes (wght / CNTR / wdth / KASH)',
        ar: 'هندسة الخط المتغير والمحاور الأربعة (wght / CNTR / wdth / KASH)',
      },
      subtitle: {
        en: 'Compile a continuous OpenType Variable Font with Weight, Contrast, Width, and Kashida axes.',
        ar: 'ابنِ ملف خط متغير واحد يدعم محاور السماكة والتباين والعرض والكشيدة المتغيرة.',
      },
      diagram: 'variable_masters',
      branchDimensions: ['architecture'],
      checklist: [
        {
          id: 's5-vf-enable',
          title: {
            en: 'Enable Variable Font (wght 300–900) & Optional Axes',
            ar: 'فعّل الخط المتغير (wght 300–900) والمحاور الإضافية',
          },
          detail: {
            en: 'In Build & Export → Variable Font Setup, click Enable Variable Font (300–900), then optionally toggle Contrast (CNTR), Width (wdth), or Arabic Kashida (KASH).',
            ar: 'في «البناء والتصدير ← إعداد الخط المتغير»، اضغط «تفعيل الخط المتغير (300–900)»، وفعّل حسب الحاجة محاور التباين (CNTR) أو العرض (wdth) أو الكشيدة (KASH).',
          },
        },
        {
          id: 's5-vf-compatibility',
          title: {
            en: 'Verify Master Compatibility & Sync Masters',
            ar: 'تحقق من توافق الأصول ومزامنة الأوزان',
          },
          detail: {
            en: 'Inspect the Master Compatibility panel so every glyph shares matching contour counts and node order across masters, then click Sync Masters after outline edits.',
            ar: 'راجع لوحة توافق الأصول لضمان تطابق عدد المسارات وترتيب العقد بين الأوزان، واضغط «مزامنة الأوزان» بعد أي تعديل.',
          },
        },
        {
          id: 's5-vf-instances',
          title: {
            en: 'Configure Named Instances & Load Live VF Proof',
            ar: 'اضبط الأوزان المسمّاة واختبر المعاينة الحية',
          },
          detail: {
            en: 'Edit Named Instances (Light, Regular, Medium, Bold, Black) in the STAT table and click Load Live VF Proof to test smooth sliders in Preview.',
            ar: 'اضبط الأوزان المسمّاة (Named Instances) ثم اضغط «معاينة الخط المتغير مباشرة» لاختبار التدرّج السلس في شاشة المعاينة.',
          },
        },
      ],
      tools: [
        {
          name: { en: 'Variable Font Setup (4 Axes)', ar: 'إعداد الخط المتغير (4 محاور)' },
          location: { en: 'Build & Export', ar: 'البناء والتصدير' },
          purpose: {
            en: 'Compiles OpenType fvar, STAT, gvar, and HVAR tables for wght, CNTR, wdth, and KASH.',
            ar: 'يجمّع جداول fvar وSTAT وgvar وHVAR لمحاور wght وCNTR وwdth وKASH.',
          },
        },
        {
          name: { en: 'Master Compatibility Audit', ar: 'فحص توافق الأصول' },
          location: { en: 'Build & Export → Variable Font', ar: 'البناء والتصدير ← الخط المتغير' },
          purpose: {
            en: 'Highlights glyphs with mismatched contour or point topology and jumps straight to them.',
            ar: 'يحدد الحروف ذات عدم التطابق في المسارات أو العقد وينقلك مباشرة لإصلاحها.',
          },
        },
        {
          name: { en: 'Named Instances Editor', ar: 'محرر الأوزان المسمّاة' },
          location: { en: 'Build & Export → Variable Font', ar: 'البناء والتصدير ← الخط المتغير' },
          purpose: {
            en: 'Defines preset weight/axis stops exposed in Figma, Illustrator, and CSS.',
            ar: 'يحدد الأوزان الجاهزة التي تظهر للمستخدم في قوائم Figma وIllustrator وCSS.',
          },
        },
      ],
      proTips: [
        {
          en: 'The Arabic Kashida axis (KASH) lets designers stretch connecting stems smoothly without breaking calligraphic contrast.',
          ar: 'محور الكشيدة (KASH) يتيح مدّ الحروف المتصلة بسلاسة متغيرة دون تشويه تباين الخط.',
        },
        {
          en: 'Variable WOFF2 files replace 4–6 static weights with one significantly smaller web payload.',
          ar: 'ملف WOFF2 متغير واحد يغني عن تحميل 4 إلى 6 أوزان ثابتة بحجم أقل بكثير للويب.',
        },
      ],
      pitfalls: [
        {
          en: 'Adding or deleting a single node in one master without matching the others breaks interpolation for that glyph.',
          ar: 'إضافة أو حذف عقدة واحدة في أحد الأوزان دون بقية الأوزان يعطّل التدرّج المتغير لذلك الحرف.',
        },
      ],
      launchTarget: 'build',
      launchLabel: { en: 'Open Variable Setup', ar: 'فتح إعداد الخط المتغير' },
    };
  }

  return {
    id: 'stage-05-metrics-arch',
    number: '05',
    navLabel: { en: 'Metrics & Kerning', ar: 'المقاييس والتقارب' },
    title: {
      en: 'Sidebearing Links, RTL Kerning & Weight Variants',
      ar: 'الهوامش المرتبطة، التقارب العربي، وعائلة الأوزان',
    },
    subtitle: {
      en: 'Balance horizontal rhythm across words and eliminate gaps after non-joining Arabic letters.',
      ar: 'اضبط الإيقاع الأفقي للكلمات وأزل الفراغات الزائدة بعد الحروف غير المتصلة.',
    },
    diagram: 'metrics_kerning',
    branchDimensions: ['architecture'],
    checklist: [
      {
        id: 's5-sidebearings',
        title: {
          en: 'Link Shared Sidebearings (LSB / RSB) Across Families',
          ar: 'اربط الهوامش الجانبية المتشابهة (LSB / RSB)',
        },
        detail: {
          en: 'In Metrics & Kerning → Metrics & Anchors, calibrate global spacing and link sibling sidebearings so Beh, Teh, and Theh stay optically synchronized.',
          ar: 'من «المقاييس والتقارب ← المقاييس والمرتكزات»، اضبط الهوامش الجانبية واربطها بين الحروف المتشابهة (ب/ت/ث، ج/ح/خ) لتحديثها معاً.',
        },
      },
      {
        id: 's5-rtl-kerning',
        title: {
          en: 'Define RTL Kerning Classes & Critical Pairs',
          ar: 'اضبط فئات وأزواج التقارب العربي (RTL Kerning)',
        },
        detail: {
          en: 'Switch to the Kerning tab, group similar shapes into classes (@reh, @dal, @waw, @alef), and tighten optical gaps visually in RTL order.',
          ar: 'انتقل لتبويب «التقارب»، وجمّع الحروف المتشابهة في فئات (@ر، @د، @و، @ا) لتقليص الفراغات البصرية بعد الحروف غير المتصلة.',
        },
      },
      {
        id: 's5-weight-family',
        title: {
          en: 'Generate Extra Weight Variants (Optional)',
          ar: 'ولّد أوزاناً إضافية للعائلة (اختياري)',
        },
        detail: {
          en: 'For Live Spine projects, use the Weight Family Generator in Build & Export to spin off Light, Medium, Bold, or Black companion projects.',
          ar: 'للمشاريع المبنية بالسبلاين الحي، استخدم «مولّد عائلة الأوزان» في البناء والتصدير لاشتقاق أوزان خفيفة وعريضة متناسقة.',
        },
      },
    ],
    tools: [
      {
        name: { en: 'Metrics & Linked Sidebearings', ar: 'المقاييس والهوامش المرتبطة' },
        location: { en: 'Metrics & Kerning → Metrics & Anchors', ar: 'المقاييس والتقارب ← المقاييس والمرتكزات' },
        purpose: {
          en: 'Batch-edits Advance Width, LSB/RSB, and family sidebearing links.',
          ar: 'تعديل عرض الخطوة والهوامش وروابط التزامن بين الحروف المتشابهة.',
        },
      },
      {
        name: { en: 'RTL Class Kerning Editor', ar: 'محرر التقارب العربي والفئات' },
        location: { en: 'Metrics & Kerning → Kerning', ar: 'المقاييس والتقارب ← التقارب' },
        purpose: {
          en: 'Creates OpenType GPOS kern pairs and classes tuned for right-to-left Arabic reading.',
          ar: 'ينشئ أزواج وفئات التقارب العربي في جدول GPOS باتجاه القراءة من اليمين لليسار.',
        },
      },
      {
        name: { en: 'Weight Family Generator', ar: 'مولّد عائلة الأوزان' },
        location: { en: 'Build & Export', ar: 'البناء والتصدير' },
        purpose: {
          en: 'Derives additional static weight projects automatically from Live Spine outlines.',
          ar: 'يشتق مشاريع أوزان ثابتة إضافية تلقائياً من مسارات السبلاين الحي.',
        },
      },
    ],
    proTips: [
      {
        en: 'Always perfect base sidebearings first; kerning should only solve exceptional letter pairs like ر+ا or د+و.',
        ar: 'اضبط الهوامش الأساسية أولاً؛ التقارب يُستخدم فقط للحالات الخاصة مثل (را، دو، وا) لا لتعويض هوامش غير متوازنة.',
      },
    ],
    pitfalls: [
      {
        en: 'Over-kerning connecting medial glyphs causes letters to collide or break joining seams.',
        ar: 'تطبيق تقارب سلبي على حروف متصلة يكسر سلاسة الوصلة ويجعل الحروف تتداخل.',
      },
    ],
    launchTarget: 'kerning',
    launchLabel: { en: 'Open Kerning Editor', ar: 'فتح محرر التقارب' },
    secondaryLaunchTarget: 'metrics',
    secondaryLaunchLabel: { en: 'Metrics & Anchors', ar: 'المقاييس والمرتكزات' },
  };
}

export function buildWorkflowStage06Preview(): WorkflowStageSpec {
  return {
    id: 'stage-06-preview',
    number: '06',
    navLabel: { en: 'Shaping & Preview', ar: 'الربط والمعاينة' },
    title: {
      en: 'HarfBuzz Shaping, Waterfall, Micro-Size & QA Studio',
      ar: 'معاينة HarfBuzz، التدرّج، الأحجام الصغيرة، وتدقيق الوصل',
    },
    subtitle: {
      en: 'Test your compiled font inside all four MAHARIF proofing labs before shipping.',
      ar: 'اختبر الخط المُجمّع فعلياً عبر مختبرات المعاينة الأربعة في محارف قبل الإصدار.',
    },
    diagram: 'harfbuzz_preview',
    checklist: [
      {
        id: 's6-harfbuzz-proof',
        title: {
          en: 'Proof Real HarfBuzz Shaping & OpenType Features',
          ar: 'اختبر الربط الحقيقي في HarfBuzz وخصائص OpenType',
        },
        detail: {
          en: 'In Shaping & Preview → Shaping & Proof, test Joining, Lam-Alef, Tashkeel, and Mixed BiDi suites, and toggle features (calt, liga, dlig, salt, ss01–ss20, swsh, jalt) and languages (ARA/FAR/URD).',
          ar: 'في «الربط والمعاينة ← معاينة التشكيل والربط»، جرّب نصوص الوصل ولام ألف والتشكيل والعربي/اللاتيني، وفعّل خصائص OpenType (calt، liga، dlig، ss01–ss20، swsh، jalt) وأنظمة اللغات.',
        },
      },
      {
        id: 's6-specimen-micro',
        title: {
          en: 'Inspect Waterfall Specimen & Micro-Size Lab',
          ar: 'افحص عينة التدرّج ومختبر الأحجام الصغيرة',
        },
        detail: {
          en: 'Switch to Waterfall & Specimen for headline/paragraph rhythm, then check Micro-Size Lab (11px–18px) to make sure dots and tight counters never clog.',
          ar: 'انتقل إلى «عينة الخط والتدرّج» لفحص توازن الفقرات، ثم «مختبر الأحجام الصغيرة» (11px–18px) لضمان وضوح النقاط والفتحات الدقيقة.',
        },
      },
      {
        id: 's6-shaping-qa',
        title: {
          en: 'Run Shaping QA Studio & Jump Straight to Fixes',
          ar: 'افحص مصفوفة تدقيق الوصل والتشكيل وعالج الخلل فوراً',
        },
        detail: {
          en: 'Open the Shaping QA Studio tab to stress-test joining matrices and click any defective glyph in the proof strip to open it directly in Workspace.',
          ar: 'افتح تبويب «تدقيق الوصل والتشكيل» لفحص مصفوفات الوصل، وانقر على أي حرف به خلل لفتحه مباشرة داخل شاشة الرسم.',
        },
      },
    ],
    tools: [
      {
        name: { en: 'Shaping & Proof (HarfBuzz WASM)', ar: 'معاينة التشكيل والربط (HarfBuzz)' },
        location: { en: 'Shaping & Preview', ar: 'الربط والمعاينة' },
        purpose: {
          en: 'Compiles and shapes live Arabic text with HarfBuzz, interactive OpenType toggles, and VF axis sliders.',
          ar: 'يشغّل محرك HarfBuzz الحقيقي مع مفاتيح خصائص OpenType ومزلقات محاور الخط المتغير.',
        },
      },
      {
        name: { en: 'Waterfall & Specimen', ar: 'عينة الخط والتدرّج' },
        location: { en: 'Shaping & Preview', ar: 'الربط والمعاينة' },
        purpose: {
          en: 'Evaluates optical density and line spacing across display and editorial sizes.',
          ar: 'يقيّم الكثافة البصرية وتباعد الأسطر عبر مقاسات العناوين والنصوص.',
        },
      },
      {
        name: { en: 'Micro-Size Lab & Shaping QA', ar: 'مختبر الأحجام الصغيرة وتدقيق الوصل' },
        location: { en: 'Shaping & Preview', ar: 'الربط والمعاينة' },
        purpose: {
          en: 'Tests UI legibility at small pixel sizes and audits Arabic joining & Tashkeel matrices.',
          ar: 'يختبر مقروئية الواجهات بالأحجام الصغيرة ويدقق مصفوفات الوصل والتشكيل.',
        },
      },
    ],
    proTips: [
      {
        en: 'Customize your default preview sentence and font size once in Studio Preferences → Arabic Preview.',
        ar: 'يمكنك تثبيت نص المعاينة المفضل لديك وحجم الخط الافتراضي من «تفضيلات التطبيق ← معاينة النص العربي».',
      },
    ],
    pitfalls: [
      {
        en: 'Testing only large display sizes hides clogged counters and colliding dots that show up immediately at 14px.',
        ar: 'الاكتفاء بمعاينة الخط بحجم كبير يُخفي تلاصق النقاط وانغلاق الفتحات التي تظهر فوراً عند 14px.',
      },
    ],
    launchTarget: 'preview',
    launchLabel: { en: 'Open Shaping & Preview', ar: 'فتح الربط والمعاينة' },
  };
}

export function buildWorkflowStage07Export(
  selection: WorkflowBranchSelection,
): WorkflowStageSpec {
  const isWeb = selection.exportTarget === 'web_kit_woff2';
  const isSource = selection.exportTarget === 'source_ufo_mft';

  return {
    id: 'stage-07-export',
    number: '07',
    navLabel: { en: 'QA & Export', ar: 'الفحص والتصدير' },
    title: isWeb
      ? {
          en: 'Commercial QA & Webfont Kit Release (WOFF2 + CSS)',
          ar: 'الفحص التجاري وإطلاق حزمة الويب (WOFF2 + CSS)',
        }
      : isSource
        ? {
            en: 'Commercial QA, .mft Archive & UFO v3 Export',
            ar: 'الفحص التجاري وتصدير المصادر (.mft وUFO v3)',
          }
        : {
            en: 'Commercial QA, Foundry Stamp & OTF / TTF Release',
            ar: 'الفحص التجاري، ختم المسبك، وتصدير OTF / TTF',
          },
    subtitle: {
      en: 'Clear commercial audit checks, pick your Foundry Profile, and compile release binaries.',
      ar: 'اجتز الفحص التجاري، واختر بروفايل المسبك، ثم صدّر ملفات الخط النهائية.',
    },
    diagram: 'commercial_export',
    branchDimensions: ['exportTarget'],
    checklist: [
      {
        id: 's7-qa-audit',
        title: {
          en: 'Pass Validation, Auto-Fix & Binary Smoke Audit',
          ar: 'اجتز الفحص التجاري وفحص الملف الثنائي',
        },
        detail: {
          en: 'Review the Validation card in Build & Export, apply Targeted Fixes or Batch Auto-Fix (with Undo), and verify the automated Binary Smoke Audit passes.',
          ar: 'راجع بطاقة «التحقق والجاهزية» في البناء والتصدير، واستخدم الإصلاحات الموجّهة أو الإصلاح التلقائي المجمّع وتأكد من نجاح فحص الملف الثنائي.',
        },
      },
      {
        id: 's7-foundry-stamp',
        title: {
          en: 'Select the Foundry Profile for Export Metadata',
          ar: 'اختر بروفايل المسبك لختم بيانات الخط',
        },
        detail: {
          en: 'Pick a saved Foundry Profile in the Local Font Compiler bar to stamp Copyright, Designer, Vendor ID, and License non-destructively into the compiled font.',
          ar: 'اختر بروفايل المسبك من شريط «مُصرّف الخطوط المحلي» لدمج حقوق الملكية واسم المصمم ومعرّف Vendor ID دون تعديل ملف المشروع.',
        },
      },
      isWeb
        ? {
            id: 's7-deliver-web',
            title: {
              en: 'Export WOFF2 / WOFF & Ready Webfont Kit ZIP',
              ar: 'صدّر WOFF2 وWOFF وحزمة الويب الجاهزة (ZIP)',
            },
            detail: {
              en: 'Enable Remove Overlaps and GPOS, then download WOFF2 (Brotli) or the full Webfont Kit ZIP with @font-face CSS and live HTML test page.',
              ar: 'فعّل إزالة التداخلات وGPOS، ثم حمّل WOFF2 بضغط Brotli أو «حزمة خطوط الويب ZIP» المتضمنة @font-face CSS وصفحة اختبار.',
            },
          }
        : isSource
          ? {
              id: 's7-deliver-source',
              title: {
                en: 'Export .mft Project Archive & UFO v3 Package',
                ar: 'صدّر أرشيف المشروع (.mft) وحزمة المصادر (UFO v3)',
              },
              detail: {
                en: 'Download a portable .mft archive for complete project backup or export a standard UFO v3 package for external font engineering tools.',
                ar: 'حمّل أرشيف .mft الكامل للنسخ الاحتياطي، أو صدّر حزمة UFO v3 القياسية للتبادل مع أدوات هندسة الخطوط الاحترافية.',
              },
            }
          : {
              id: 's7-deliver-desktop',
              title: {
                en: 'Compile OTF / TTF (or VF-TTF) & Print Specimen',
                ar: 'صدّر OTF / TTF (أو VF-TTF) والعينة التجارية',
              },
              detail: {
                en: 'Choose OTF (CFF cubic) or TTF (TrueType), toggle Remove Overlaps & Screen Hinting, download the binary, and export the Commercial Specimen sheet.',
                ar: 'اختر OTF أو TTF (أو الخط المتغير VF-TTF)، وفعّل إزالة التداخلات وتلميح الشاشة، ثم حمّل الملف وصدّر العينة التجارية للخط.',
              },
            },
    ],
    tools: [
      {
        name: { en: 'Local Font Compiler', ar: 'مُصرّف الخطوط المحلي' },
        location: { en: 'Build & Export', ar: 'البناء والتصدير' },
        purpose: {
          en: 'Builds OTF, TTF, WOFF, WOFF2, Webfont Kit ZIP, .mft archive, UFO v3, and Commercial Specimen.',
          ar: 'يبني OTF وTTF وWOFF وWOFF2 وحزمة الويب ZIP وأرشيف .mft وحزمة UFO v3 والعينة التجارية.',
        },
      },
      {
        name: { en: 'Foundry Profile Export Picker', ar: 'مُحدّد بروفايل المسبك عند التصدير' },
        location: { en: 'Build & Export', ar: 'البناء والتصدير' },
        purpose: {
          en: 'Stamps selected foundry/client legal metadata into OpenType name & OS/2 tables on export.',
          ar: 'يختم بيانات المسبك أو العميل المختار في جداول OpenType name وOS/2 عند التصدير.',
        },
      },
      {
        name: { en: 'Commercial QA & Binary Smoke Audit', ar: 'التحقق التجاري وفحص الملف الثنائي' },
        location: { en: 'Build & Export', ar: 'البناء والتصدير' },
        purpose: {
          en: 'Detects blocking errors, offers targeted auto-fixes, and validates compiled binary tables.',
          ar: 'يكشف الأخطاء الحرجة ويوفر إصلاحات موجّهة ويفحص سلامة جداول الملف الثنائي المُصدّر.',
        },
      },
    ],
    proTips: [
      {
        en: 'Enable "Block export on critical errors" in Studio Preferences → Export & QA to prevent releasing broken builds.',
        ar: 'فعّل «منع التصدير عند وجود أخطاء حرجة» في تفضيلات التطبيق لحماية إصداراتك التجارية من أي خلل غير مقصود.',
      },
      {
        en: 'Keep Remove Overlaps enabled on export so variable contours and overlapping joints rasterize cleanly everywhere.',
        ar: 'أبقِ خيار «إزالة التداخلات عند التصدير» مفعلاً لضمان ظهور الوصلات والتقاطعات بنقاء تام في الطباعة والشاشات.',
      },
    ],
    pitfalls: [
      {
        en: 'Skipping the Commercial Specimen and Binary Smoke check can hide missing Vendor ID or broken OS/2 metrics.',
        ar: 'تجاهل فحص الملف الثنائي والعينة التجارية قد يُمرّر نقصاً في معرّف المسبك أو مقاييس OS/2.',
      },
    ],
    launchTarget: 'build',
    launchLabel: { en: 'Open Build & Export', ar: 'فتح البناء والتصدير' },
    secondaryLaunchTarget: 'export_modal',
    secondaryLaunchLabel: { en: 'Quick Export', ar: 'التصدير السريع' },
  };
}
