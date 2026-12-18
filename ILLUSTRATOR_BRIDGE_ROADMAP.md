# خارطة طريق جسر Adobe Illustrator وبرامج المتجهات — محارف (`MAHARIF Illustrator Bridge Roadmap`)

> **الغرض من هذه الوثيقة:** تصميم وتنفيذ نظام **جسر احترافي متكامل وثنائي الاتجاه (`Round-Trip Bridge`)** بين **محارف (`MAHARIF`)** و**Adobe Illustrator** (مع دعم مدمج لبرامج **Figma / Affinity Designer / Inkscape**) كـ **تبويب رئيسي مستقل** ونواة هندسية منفصلة تحفظ الإحداثيات وخط الأساس والهوامش والمرتكزات بدقة **`1pt = 1 Font Unit`** دون أي خادم خارجي أو تعقيد تثبيت.

---

## 1. الرؤية المعمارية: لماذا «تبويب رئيسي مستقل» (`AI Bridge`)؟

الخطأ الشائع في أدوات الخطوط هو حشر استيراد وتصدير Illustrator داخل نافذة منبثقة صغيرة (`Modal`) تخنق المصمم وتمنعه من رؤية **الكراسة الفعلية** أو مراجعة **الفروقات (`Diff`)** قبل دمجها في مشروعه.

في **محارف**، سيُبنى الجسر كنظام معماري مستقل من طبقتين:
1. **نواة منطقية معزولة (`src/domain/bridge/*`):** مسؤولة عن رياضيات الإحداثيات (`1pt = 1u`)، توليد سكريبتات ExtendScript المتوافقة مع معيار **ES3** لـ Adobe Illustrator، توليد/قراءة الكراسة الموحدة (`Universal SVG Sheet`)، محرك المقارنة غير المدمّر (`Diff & Sync Engine`)، وقارئ الحافظة الفوري (`Clipboard SVG Bridge`).
2. **تبويب رئيسي مخصص في الشريط العلوي (`id: 'bridge'`):**
   * **الاسم في الواجهة:** `AI Bridge` / `جسر Illustrator` (وفي الشاشات المضغوطة `1280px`: `Bridge` / `الجسر`) ضمن مجموعة **التصميم والرسم (`Authoring`)** بين `المخزون` و`الرسم`.
   * **المسؤولية الواضحة:** محطة تحكم واحدة لإعداد الكراسة ومعاينتها وتنزيل حزمة Illustrator، ثم استقبال المجلد/الحزمة المصدّرة ومعاينة التعديلات بصرياً (`قبل / بعد`) قبل تطبيقها على المشروع أو الماستر المتغير بنقرة واحدة مع نقطة استرجاع تلقائية (`Snapshot`).
   * **نقاط وصول سريعة مساندة:**
     * لصق فوري **`Ctrl+V` / `Cmd+V`** من Illustrator مباشرة داخل شاشة `Workspace` لتعديل حرف واحد في ثانية.
     * أمر سريع داخل لوحة الأوامر (`Ctrl+K`) + بطاقة دخول سريع في `WelcomeScreen` وزر ربط هادئ في `Inventory`.

---

## 2. العقد الرياضي والهندسي للجسر (`1:1 Coordinate & Metric Contract`)

لضمان عدم ضياع خط الأساس أو تغيّر مقاس الحرف أو قصّ الهوامش عند التنقل بين **Illustrator ⇄ محارف**، يُعتمد العقد الرياضي الصارم التالي:

### 2.1 تحويل الإحداثيات (`Font Space ⇄ Artboard Space`)
* **المقياس الموحّد:** **`1 pt` في Illustrator = `1 Font Unit` في محارف** (لخط `1000 UPM`، يكون ارتفاع جسم الحرف `560pt`، والصاعد `820pt`، والهابط `-260pt`).
* **هندسة اللوح (`Artboard Geometry`) لكل حرف:**
  * `topPad = Math.round(unitsPerEm * 0.12)` (هامش تنفّس علوي فوق الصاعد/منطقة التشكيل العلوية).
  * `bottomPad = Math.round(unitsPerEm * 0.12)` (هامش تنفّس سفلي أسفل الهابط/منطقة التشكيل السفلية).
  * `artboardTopFontY = Math.max(ascender, topMarkZone) + topPad`
  * `artboardBottomFontY = Math.min(descender, bottomMarkZone) - bottomPad`
  * `artboardHeightPt = artboardTopFontY - artboardBottomFontY`
  * `baselineSvgY = artboardTopFontY` *(المسافة الثابتة بالـ `pt` من أعلى اللوح إلى خط الأساس `Baseline = 0`)*
  * `artboardWidthPt = Math.max(glyph.metrics.advanceWidth, minArtboardWidth)` *(عرض اللوح يساوي `Advance Width` مباشرة!)*
* **التحويل العكسي الدقيق عند الاستيراد:**
  * `fontX = svgX`
  * `fontY = baselineSvgY - svgY`
  * `advanceWidth = Math.round(artboardWidthPt)` *(إلا إذا اختار المستخدم الحفاظ على العرض القديم في محارف)*
  * **دقة الدوران الكامل (`Round-Trip Drift`):** هامش خطأ لا يتجاوز **`≤ 0.5 Font Unit`** عند التصدير وإعادة الاستيراد.

### 2.2 بروتوكول الطبقات القياسي داخل ملف Adobe Illustrator
ينشئ سكريبت الكراسة أربع طبقات نظيفة ومنظّمة تلقائياً:
| الطبقة | الحالة | الدور الهندسي |
| :--- | :---: | :--- |
| **`_MAHARIF_GUIDES`** | مقفلة / لا تُطبع | خطوط مرجعية (`Baseline`، `Ascender`، `Descender`، `Arabic Body`، `Mark Zones`) + الحرف الشبح + اسم الخانة (`beh.init`) ورمز Unicode. |
| **`_GLYPHS`** | نشطة للرسم | يرسم فيها المصمم المسارات المتجهية للحروف (أو تعديل المسارات المصدّرة أصلاً من محارف في وضع `Round-Trip`). |
| **`_ANCHORS`** | اختيارية | نقاط دائرية صغيرة مسمّاة (`top`، `bottom`، `entry`، `exit`) تتحوّل تلقائياً عند العودة إلى **مرتكزات GPOS حقيقية** للتشكيل والربط المائل! |
| **`_METRICS`** | اختيارية | خطان عموديان اختياريان (`LSB` / `RSB`) لمن يفضل تعديل الهوامش داخل لوح ثابت العرض بدلاً من تغيير عرض اللوح (`Artboard Width`). |

### 2.3 ملف البيان المعياري (`maharif-bridge.v1.json`)
تُرفق الحزمة المصدّرة من محارف ومن سكريبت Illustrator بملف JSON موثّق بالنسخة:
```json
{
  "schema": "maharif-bridge/v1",
  "projectId": "proj_...",
  "projectName": "Noor Naskh",
  "masterId": "master_regular",
  "masterLabel": "Regular (wght=400, CNTR=0)",
  "unitsPerEm": 1000,
  "artboard": {
    "height": 1400,
    "baselineFromTop": 980,
    "ascender": 820,
    "descender": -260,
    "arabicBodyHeight": 560
  },
  "glyphs": [
    {
      "glyphId": "beh_init",
      "productionName": "beh.init",
      "unicode": null,
      "artboardIndex": 4,
      "advanceWidth": 300,
      "svgFile": "glyphs/beh.init.svg",
      "anchors": [{ "name": "bottom", "x": 150, "y": -140 }],
      "sourceHash": "sha256:..."
    }
  ]
}
```
> **فائدة `sourceHash`:** عند إعادة المجلد من Illustrator، يقارن محارف بصمة كل حرف تلقائياً؛ فلا يلمس الحروف التي لم تُعدّل، ويعرض في واجهة `Diff` الحروف **الجديدة** و**المعدّلة** فقط!

---

## 3. محركات التبادل الثلاثة الموحدة (`3 Interop Engines`)

1. **المحرك الأول — حزمة سكريبتات Adobe Illustrator (`.zip`):**
   * **`01_Create_MAHARIF_Artboards.jsx`:** سكريبت ExtendScript نقي متوافق **100% مع معيار ES3** (يعمل على كل إصدارات Illustrator من CS6 إلى CC 2025+ على Windows وmacOS بدون تثبيت إضافات). يدعم **4 نطاقات ذكية**:
     1. **كراسة الجذور الـ 18 فقط (~58 لوحاً):** الأسرع للعربية؛ يرسم المصمم الجذور في Illustrator، ثم يولّد محارف الشقيقات والنقاط تلقائياً.
     2. **الكراسة الكاملة (154+ لوحاً):** مع تقسيم تلقائي إلى صفحات آمنة عند تجاوز حد `100` لوح في الإصدارات القديمة.
     3. **كراسة مخصصة (فئة أو حروف محددة):** مثلاً اللام ألف والتراكيب أو التشكيل فقط.
     4. **كراسة التعديل الثنائي (`Round-Trip`):** تصدير الحروف المرسومة حالياً في محارف (أو ماستر معين من الخط المتغير مثل `Bold` أو `High Contrast`) كمسارات قابلة للتعديل داخل Illustrator ثم إرجاعها.
   * **`02_Export_To_MAHARIF.jsx`:** يمر على كل Artboard يحتوي رسماً في `_GLYPHS`، يحافظ على `viewBox` اللوح الكامل (لمنع قصّ Illustrator للفراغات)، يستخرج إحداثيات `_ANCHORS` وعرض اللوح (`Advance Width`)، ينبّه أو يحوّل الـ `Strokes` المفتوحة اختيارياً، ويخرج مجلداً جاهزاً (`maharif-bridge.v1.json` + مجلد `glyphs/*.svg`) يُسحب مباشرة إلى محارف.
   * **`README_HOW_TO_USE.txt`:** دليل ثنائي اللغة مختصر في 4 أسطر.

2. **المحرك الثاني — الكراسة الموحّدة بلا سكريبتات (`Universal MAHARIF SVG Sheet`):**
   * ملف `SVG` واحد منظم على شكل شبكة خلايا (`Cells`) تحمل وسم `data-maharif-glyph="beh.init"` و`data-baseline-y` داخل `<metadata>`.
   * يُفتح مباشرة في **Illustrator أو Figma أو Affinity Designer أو Inkscape** دون تشغيل أي سكريبت، ويُحفظ ثم يُسحب إلى محارف فتتوزع كل الحروف على خاناتها تلقائياً.

3. **المحرك الثالث — جسر الحافظة الفوري (`Instant Clipboard Paste — Ctrl+V`):**
   * يعمل مباشرة داخل شاشة `Workspace`: ينسخ المصمم الحرف في Illustrator (`Ctrl+C`) ويلصقه في محارف (`Ctrl+V`).
   * يكتشف محارف كود `SVG` في الحافظة تلقائياً، ويدعم وضعين:
     * **لصق 1:1 من الكراسة:** إذا تضمّن النسخ إطار المرجع أو `viewBox` مطابق للوح.
     * **محاذاة ذكية على خط الأساس (`Smart Baseline Fit`):** لأي شكل منسوخ من ملف Illustrator حرّ، مع دعم التراجع الفوري (`Ctrl+Z`).

---

## 4. تصميم شاشة التبويب الجديد (`BridgeWorkspaceView`)

تلتزم الشاشة التزاماً كاملاً بدستور التصميم المعتمد في `DESIGN_EXCELLENCE_ROADMAP.md` (`#0F1115` مسرح العرض، `#14171D` خلفية، `#171B22` أشرطة جانبية، `#1A1E26` بطاقات، فواصل `white/[0.07]`، وبؤرة خضراء `#8CC63F` واحدة فقط لكل وضع):

```text
┌──────────────────────────────────────────────────────────────────────────────────┐
│ StudioShell Top Bar:  [المشاريع] [المخزون] [جسر Illustrator] [الرسم] [المقاييس] ... │
├────────────────────┬────────────────────────────────────────┬────────────────────┤
│ شريط الإعداد (290px)│         المسرح المركزي (#0F1115)        │ لوحة التوجيه (300px)│
│  #171B22           │                                        │  #171B22           │
│                    │  [ معمارية الكراسة ] [ استقبال ومزامنة ]  │                    │
│ 1) وضع التبادل:     │                                        │ دليل التشغيل السريع │
│  • حزمة .jsx (AI)  │  (في وضع الكراسة):                      │  1. نزّل الحزمة     │
│  • SVG Sheet عام   │  معاينة حية تفاعلية لشبكة الألواح       │  2. شغّل السكريبت   │
│                    │  بخطوط Baseline/Ascender/Descender     │  3. أسقط المجلد هنا │
│ 2) نطاق الكراسة:    │  والمسارات الحالية (Round-Trip)        │                    │
│  • 18 جذراً (~58)  │                                        │ عقد المقاييس 1:1    │
│  • الكاملة (154+)  │  (في وضع الاستقبال والمزامنة):          │  UPM: 1000          │
│  • المرسومة فقط     │  منطقة سحب وإفلات (.zip / مجلد / SVG)   │  1pt = 1 unit       │
│  • فئة محددة       │  + شبكة مقارنة بصرية (قبل / بعد)        │  Baseline Y: 980pt  │
│                    │  مع تحديد انتقائي لكل حرف               │  الألواح: 58 لوحاً   │
│ 3) الماستر الهدف:   │  + خيارات:                             │                    │
│  • Regular / Bold  │   [x] إصلاح تلقائي (Pre-Flight Fix)    │ آخر مزامنة / أمان   │
│                    │   [x] تحديث Advance Width من الألواح    │  • إنشاء Snapshot   │
│ 4) خيارات اللوح:    │   [x] استيراد مرتكزات طبقة _ANCHORS    │    تلقائياً قبل الدمج│
│  [x] تضمين المسارات │   [ ] توليد الشقيقات المنقوطة تلقائياً  │                    │
│  [x] طبقة المرتكزات │                                        │                    │
│                    │       [ ★ تنزيل حزمة Illustrator ]      │                    │
│                    │   أو  [ ★ تطبيق المزامنة (18 حرفاً) ]   │                    │
└────────────────────┴────────────────────────────────────────┴────────────────────┘
```

---

## 5. المصفوفة التنفيذية المرحلية (`Master Execution Matrix — B0 → B6`)

| المرحلة | النطاق الهندسي والتصميمي | الأولوية | المخاطرة | المخرج القابل للقياس والتحقق | الحالة |
| :---: | :--- | :---: | :---: | :--- | :---: |
| **B0** | العقد الرياضي والبيان (`bridgeContract`, `bridgeMath`, `bridgeHash`) | قصوى | منخفض | تحويل إحداثيات `1:1` + مخطط `maharif-bridge.v1.json` + اختبارات دقة `≤ 0.5u` | `[ ]` |
| **B1** | مولّد سكريبتات ExtendScript ES3 وحزمة Illustrator (`.zip`) | قصوى | متوسط | توليد `01_Create_MAHARIF_Artboards.jsx` و`02_Export_To_MAHARIF.jsx` صالحين لـ ES3 | `[ ]` |
| **B2** | محرك الكراسة الموحّدة بلا سكريبتات (`Universal SVG Sheet`) | عالية | منخفض | تصدير واستيراد ملف `SVG` واحد متعدد الخلايا متوافق مع Illustrator / Figma / Inkscape | `[ ]` |
| **B3** | مستورد الجسر غير المدمّر ومحرك المقارنة (`Bridge Diff & Sync Engine`) | قصوى | متوسط | قراءة `.zip`/مجلد/`SVG Sheet` + استخراج `Advance Width` و`_ANCHORS` + `Snapshot` تلقائي | `[ ]` |
| **B4** | التبويب الرئيسي المستقل (`BridgeWorkspaceView` + `StudioShell`) | قصوى | منخفض | تبويب `جسر Illustrator` متكامل في `EN/AR` بمعايير D0–D6 مع معاينة الكراسة وشبكة Diff | `[ ]` |
| **B5** | جسر الحافظة الفوري (`Ctrl+V` في `Workspace`) ودعم ماسترز الخط المتغير | عالية | متوسط | لصق مباشر من Illustrator داخل لوحة الرسم + مزامنة انتقائية لماسترز `wght` / `CNTR` | `[ ]` |
| **B6** | التحصين، فحص صيغة ES3، وتدقيق Chromium الشامل (`Zero-Regression Gate`) | قصوى | منخفض | اختبارات Round-Trip + فحص `EN/AR` (`1440×900` و`1280×800`) + `tsc/build` و`100%` اختبارات | `[ ]` |

---

## 6. التفصيل الهندسي لكل مرحلة (`Detailed Phase Blueprints`)

### المرحلة B0 — العقد الرياضي ونواة الإحداثيات (`Bridge Contract & Math`)
**الملفات المستهدفة:**
* `src/domain/bridge/bridgeTypes.ts`
* `src/domain/bridge/bridgeMath.ts`
* `src/domain/bridge/bridgeSelection.ts` *(تصفية الحروف حسب النطاق: 18 جذراً / الكاملة / المرسومة / فئة محددة)*
* `src/domain/bridge/bridgeMath.test.ts`

**المهام:**
* `[ ]` **B0.1:** تعريف `BridgeManifestV1`, `BridgeScope`, `BridgeArtboardLayout`, `BridgeSyncPreviewItem`, `BridgeSyncOptions`.
* `[ ]` **B0.2:** كتابة دالتَي `fontPathToArtboardSvgPath` و`artboardSvgPathToFontPath` بدقة عائمة مع تقريب مضبوط وتحويل `Y-up ⇄ Y-down`.
* `[ ]` **B0.3:** بناء مولّد بصمة سريعة وحتمية (`computeGlyphGeometryFingerprint`) لكشف الحروف المعدّلة فقط عند العودة.
* `[ ]` **B0.4:** اختبارات وحدة تؤكد ثبات `Round-Trip` بفرق `≤ 0.5 Font Unit` على مسارات منحنية (`C`, `Q`, `Z`) ومرتكزات وعرض تقدم (`Advance Width`).

---

### المرحلة B1 — مولّد سكريبتات ExtendScript ES3 وحزمة `.zip`
**الملفات المستهدفة:**
* `src/domain/bridge/jsxEs3Serializer.ts` *(تضمين آمن للبيانات داخل ES3 بدون الاعتماد على `JSON.parse/stringify` الغائب في ExtendScript!)*
* `src/domain/bridge/jsxCreateArtboardsGenerator.ts`
* `src/domain/bridge/jsxExportToMaharifGenerator.ts`
* `src/domain/bridge/illustratorKitBuilder.ts` *(تجميع `.zip` عبر `JSZip` الموجود بالفعل)*
* `src/domain/bridge/illustratorKitBuilder.test.ts`

**المهام:**
* `[ ]` **B1.1 — توافق ES3 الصارم:** توليد سكريبتات خالية تماماً من `const/let`, arrow functions, template literals, `Array.map`, أو `JSON` (مع دالة `serializeJsonEs3` مدمجة داخل سكريبت التصدير).
* `[ ]` **B1.2 — `01_Create_MAHARIF_Artboards.jsx`:**
  * إنشاء مستند بنظام `Points` (`1pt = 1u`) وإضافة الألواح بشبكة مرتّبة (من اليمين لليسار للحروف العربية!)، مع تقسيم تلقائي آمن إذا تجاوز العدد `100` لوح في الإصدارات القديمة.
  * رسم خطوط `Baseline`, `Ascender`, `Descender`, `Arabic Body`, `Top/Bottom Marks` واسم الخانة والحرف الشبح داخل طبقة `_MAHARIF_GUIDES` المقفلة.
  * في وضع `Round-Trip`: تحويل مسارات الحروف المرسومة حالياً في محارف إلى `PathItems` / `CompoundPathItems` حقيقية داخل طبقة `_GLYPHS` مع الحفاظ على المنحنيات التكعيبية (`leftDirection` / `rightDirection`)، ووضع المرتكزات الحالية على `_ANCHORS`.
* `[ ]` **B1.3 — `02_Export_To_MAHARIF.jsx`:**
  * قراءة جميع الألواح، تجاهل الفارغة، التحقق اختيارياً من `Outline Stroke` للمسارات المفتوحة، وتصدير كل لوح مع `ExportOptionsSVG` (`coordinatePrecision = 3`, حفظ حدود اللوح `artboardRange` لمنع قص الفراغ).
  * استخراج إحداثيات أي عناصر داخل `_ANCHORS` وعرض كل Artboard كـ `advanceWidth`، وكتابة `maharif-bridge.v1.json` في مجلد التصدير.
* `[ ]` **B1.4 — اختبار نحوي آلي للسكريبت المُولّد:** اختبار وحدة يتحقق من خلوّ السكريبتين من أي بنية ES6+ ومن صحة إغلاق الأقواس والـ UTF-8 ومن تضمين كل بيانات المشروع.

---

### المرحلة B2 — الكراسة الموحّدة بلا سكريبتات (`Universal SVG Sheet`)
**الملفات المستهدفة:**
* `src/domain/bridge/svgSheetGenerator.ts`
* `src/domain/bridge/svgSheetParser.ts`
* `src/domain/bridge/svgSheet.test.ts`

**المهام:**
* `[ ]` **B2.1:** توليد ملف `SVG` واحد منظم في شبكة خلايا (`<g id="maharif-cell-beh_init" data-glyph-id="..." data-advance="..." data-baseline-y="...">`) بطبقتين (`_MAHARIF_GUIDES` و`_GLYPHS`) ووسم `<metadata>` يحمل عقد المقاييس.
* `[ ]` **B2.2:** كتابة المحلل العكسي (`parseUniversalSvgSheet`) الذي يقرأ الملف المعدّل من Illustrator أو Figma أو Inkscape أو Affinity، يفكّ تحويلات المجموعات (`transform` matrix)، ويحول كل خلية إلى مسارات نظيفة على خط الأساس.
* `[ ]` **B2.3:** اختبارات `Round-Trip` كاملة (توليد Sheet ← تعديل مسار داخل خلية ← قراءة Sheet ← مطابقة الإحداثيات).

---

### المرحلة B3 — محرك المقارنة والمزامنة غير المدمّر (`Bridge Diff & Sync Engine`)
**الملفات المستهدفة:**
* `src/domain/bridge/bridgeSyncImporter.ts`
* `src/domain/bridge/bridgeSyncImporter.test.ts`

**المهام:**
* `[ ]` **B3.1 — قارئ متعدد المدخلات:** يدعم إسقاط ملف `.zip`، أو مجلد (`webkitdirectory` / `DataTransferItem` files)، أو ملف `maharif-bridge.v1.json` + SVGs، أو ملف `Universal SVG Sheet`.
* `[ ]` **B3.2 — تحليل الفروقات (`Visual Diff Staging`):** تصنيف كل حرف إلى `new` (جديد) / `modified` (معدّل) / `unchanged` (بلا تغيير) / `warning` (مسار مفتوح أو فارغ أو عدم تطابق `UPM`).
* `[ ]` **B3.3 — تطبيق آمن غير مدمّر (`applyBridgeSyncToProject`):**
  * إنشاء **نقطة استرجاع تلقائية (`Snapshot`)** باسم `"Before Illustrator Sync"` قبل تعديل أي حرف.
  * تحديث المسارات المحددة فقط، مع خيارات مستقلة لـ: تحديث `Advance Width`، استيراد `_ANCHORS`، تشغيل `Pre-Flight Auto-Fix` (`batchAutoFix`), وتوليد الشقيقات المنقوطة (`generateArabicSiblings`) للحروف الجذرية المستوردة.
  * عدم المساس بأزواج التقارب (`Kerning`) أو بيانات المشروع أو الحروف غير المختارة.

---

### المرحلة B4 — التبويب الرئيسي المستقل (`BridgeWorkspaceView`)
**الملفات المستهدفة:**
* `src/domain/types.ts` *(إضافة `'bridge'` إلى `NavigationSection`)*
* `src/i18n/uiLocale.ts` *(ترجمات `Bridge` / `جسر Illustrator` وجميع نصوص الشاشة)*
* `src/components/StudioShell.tsx` *(إضافة التبويب الرئيسي في الشريط العلوي مع الحفاظ على انسيابية `1280px`)*
* `src/components/BridgeWorkspaceView.tsx`
* `src/components/bridge/BridgeConfigSidebar.tsx`
* `src/components/bridge/BridgeBlueprintPreview.tsx`
* `src/components/bridge/BridgeSyncWorkbench.tsx`
* `src/components/bridge/BridgeGuideInspector.tsx`
* `src/App.tsx` + `src/components/CommandPaletteModal.tsx` + `src/components/WelcomeScreen.tsx`

**المهام:**
* `[ ]` **B4.1:** دمج التبويب الرئيسي في `StudioShell` و`App.tsx` مع تحميل كسول (`React.lazy`) للحفاظ على خفة الحزمة الأساسية.
* `[ ]` **B4.2:** بناء معاينة الكراسة الحية (`BridgeBlueprintPreview`) على مسرح `#0F1115` تعرض الألواح الفعلية بخطوط المقاييس وعداد الألواح والماستر النشط.
* `[ ]` **B4.3:** بناء منصة الاستقبال والمقارنة البصرية (`BridgeSyncWorkbench`) ببطاقات `قبل / بعد` واضحة، اختيار الكل/تصفية المعدّل فقط، وزر تطبيق أخضر واحد.
* `[ ]` **B4.4:** إضافة مدخل سريع في `CommandPalette` (`Ctrl+K`) و`WelcomeScreen`.

---

### المرحلة B5 — جسر الحافظة الفوري (`Ctrl+V`) وماسترز الخط المتغير
**الملفات المستهدفة:**
* `src/domain/bridge/clipboardSvgParser.ts`
* `src/domain/bridge/clipboardSvgParser.test.ts`
* `src/components/GlyphWorkspaceView.tsx` *(ربط حدث `paste` عند عدم التركيز داخل حقل نصي)*
* `src/domain/bridge/bridgeSyncImporter.ts` *(دعم مزامنة ماستر محدد في `project.variableFont.masters`)*

**المهام:**
* `[ ]` **B5.1 — لصق `Ctrl+V` من Illustrator مباشرة في `Workspace`:**
  * اكتشاف `image/svg+xml` أو `<svg ...>` في الحافظة تلقائياً.
  * تطبيق المسار على الحرف المفتوح حالياً (إما بوضع `1:1` إذا طابق إطار الكراسة، أو بمحاذاة ذكية على `Baseline`) مع إشعار زجاجي أنيق (`Toast`) يتيح التبديل السريع بين الوضعين أو التراجع الفوري (`Ctrl+Z`).
* `[ ]` **B5.2 — دعم الخطوط المتغيرة (`Variable Masters Round-Trip`):**
  * إمكانية تصدير كراسة لماستر محدد (مثلاً `Bold 700` أو `High Contrast`) وتعديله في Illustrator ثم مزامنته مباشرة داخل نفس الماستر، مع تشغيل فحص التوافق الطوبولوجي (`masterCompatibility`) بعد المزامنة وإبراز أي حرف يحتاج توحيد عدد النقاط.

---

### المرحلة B6 — التحصين وبوابة الاعتماد النهائية (`Hardening & Visual QA Gate`)
**المهام:**
* `[ ]` **B6.1 — اختبارات شاملة (`Unit + Round-Trip + ES3 Safety`):**
  * تغطية كاملة بـ `node:test` للرياضيات، توليد `.jsx`، `SVG Sheet`، `Diff/Sync`، الحافظة، والماسترز المتغيرة.
* `[ ]` **B6.2 — تدقيق بصري حي في Chromium (`EN/AR` على `1440×900` و`1280×800`):**
  * التحقق من أن إضافة التبويب السابع (`AI Bridge` / `جسر Illustrator`) تحافظ على **`0px` تجاوز أفقي** و**`0` التفاف نصي** في الشريط العلوي عند `1280×800` باللغتين العربية والإنجليزية.
  * التحقق من تدفق التصدير (توليد الحزمة ومعاينة الكراسة) وتدفق الاستقبال (إسقاط `SVG Sheet` ومراجعة شاشة `Diff` وتطبيق المزامنة) بصفر أخطاء Console.
* `[ ]` **B6.3 — بوابة الصفر تراجع (`Zero-Regression`):**
  * نجاح `100%` لجميع الاختبارات القديمة والجديدة + `tsc --noEmit` (`lint_applet`) + `vite build` (`compile_applet`).

---

## 7. مصفوفة المخاطر التقنية وخطط التخفيف (`Risk Mitigation Matrix`)

| المخاطرة التقنية | الأثر المحتمل | خطة التخفيف الهندسية المدمجة |
| :--- | :---: | :--- |
| **بيئة ExtendScript القديمة (ES3) في Illustrator** | فشل تشغيل السكريبت بأخطاء صيغة عند استخدام `let/const/JSON` | عزل مولّد ES3 بمسلسل بيانات مخصص + اختبار وحدة آلي يمنع أي صيغة ES6+ داخل `.jsx` |
| **حد الألواح في إصدارات Illustrator القديمة (100 لوح)** | خطأ عند إنشاء الكراسة الكاملة (154+ لوحاً) على إصدار قديم | تقسيم تلقائي داخل `01_Create_MAHARIF_Artboards.jsx` إلى مستندين متسلسلين إذا تجاوز العدد الحد المدعوم |
| **قصّ Illustrator للفراغات حول SVG (`Crop to Bounds`)** | ضياع `Baseline` و`LSB/RSB` | فرض تصدير `Artboard` كامل عبر `artboardRange` وتضمين `viewBox` اللوح ومقاسه داخل `maharif-bridge.v1.json` |
| **الخطوط المفتوحة (`Strokes`) والمنحنيات المركبة** | تشوّه الحرف عند تحويله لخط OpenType | تفعيل تنبيه/تحويل اختياري داخل سكريبت التصدير + تمرير تلقائي عبر محرك `batchAutoFix` في محارف |
| **الكتابة فوق تعديلات المصمم عن طريق الخطأ** | فقدان مسارات أو أزواج تقارب (`Kerning`) أو مرتكزات | شاشة `Visual Diff` انتقائية + إنشاء `Snapshot` استرجاع تلقائي قبل تطبيق أي مزامنة |
| **ازدحام الشريط العلوي بإضافة التبويب السابع عند `1280px`** | التفاف نصي أو ضيق في `StudioShell` | استخدام التسمية المضغوطة الذكية (`Bridge` / `الجسر`) عند `< 1440px` مع اختبار Chromium إلزامي على `1280×800` |

---

## 8. بوابة الإطلاق النهائية (`Bridge Exit Gate`)

لا تُغلق هذه الخارطة إلا بتحقق الشروط التالية مجتمعة:
* `[ ]` إغلاق المراحل **B0 ← B6** بنسبة `100%`.
* `[ ]` توليد حزمة Adobe Illustrator (`.zip` تحتوي سكريبتَي ES3 صالحين + `maharif-bridge.v1.json`) وتوليد/استيراد `Universal SVG Sheet` بدقة `Round-Trip ≤ 0.5u`.
* `[ ]` شاشة التبويب الرئيسي `BridgeWorkspaceView` مكتملة باللغتين (`EN/AR`) بمعايير التصميم `D0–D6` وبصفر تجاوز أفقي عند `1280×800` و`1440×900`.
* `[ ]` عمل اللصق الفوري `Ctrl+V` من Illustrator داخل `Workspace` ودعم مزامنة ماسترز الخط المتغير مع حفظ `Snapshot` تلقائي قبل كل مزامنة.
* `[ ]` نجاح `100%` لاختبارات الوحدة الجديدة والقديمة + `tsc --noEmit` + `vite build` + فحص Chromium حي بصفر أخطاء Console.

---

## 9. سجل التقدم التنفيذي (`Execution Log`)

| المرحلة | تاريخ البدء | تاريخ الإغلاق | نتيجة الفحص والاختبارات | ملاحظات الاعتماد |
| :---: | :---: | :---: | :---: | :--- |
| **B0** | — | — | — | — |
| **B1** | — | — | — | — |
| **B2** | — | — | — | — |
| **B3** | — | — | — | — |
| **B4** | — | — | — | — |
| **B5** | — | — | — | — |
| **B6** | — | — | — | — |
