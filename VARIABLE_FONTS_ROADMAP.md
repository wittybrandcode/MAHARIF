# خارطة طريق نظام الخطوط المتغيرة — محارف (MAHARIF Variable Fonts Roadmap)

> **الغرض من هذه الوثيقة:** خطة هندسية وتصميمية متكاملة (من البنية الرياضية حتى جداول OpenType الثنائية والواجهة) لبناء **نظام خطوط متغيرة حقيقية (`TrueType OpenType Variable Fonts — fvar / gvar / HVAR / STAT / avar / GPOS VarStore`)** داخل استوديو **محارف (MAHARIF)**، مستفيداً من الميزة الفريدة للتطبيق وهي **محرك السبلاين الحي (`Live Variable Spines`)** لحل أصعب مشكلة في صناعة الخطوط العربية المتغيرة: **توافق الطوبولوجيا (`Master Compatibility`) وثبات التشكيل العربي عبر جميع الأوزان**.

---

## 1. الرؤية الهندسية والميزة التنافسية (`Architectural Vision`)

في برامج الخطوط التقليدية (`Glyphs`, `FontLab`, `RoboFont`)، يقضي المصمم العربي شهوراً في رسم كل وزن (`Light`, `Regular`, `Bold`, `Black`) يدوياً ومطابقة عدد وترتيب النقاط واتجاه المسارات في كل حرف حتى ينجح الاستيفاء (`Interpolation`).

في **محارف**، نمتلك ميزة هيكلية نادرة جاهزة بالفعل في الشيفرة الحالية:
* محرك **السبلاين الحي** (`src/domain/vector/liveSpineEngine.ts` + `liveSpineSync.ts`) يولّد المسار الكامل من هيكل مركزي واحد (`nodes` + `widthStops` + `nibAngleDeg` + `startCapConfig/endCapConfig`).
* محرك **TrueType الثنائي** (`src/domain/sfnt/ttfOutlineWriter.ts` + `sfntContainer.ts`) وضاغط **`WOFF2` Brotli** (`src/domain/sfnt/woff2Codec.ts`) يبنيان ملفات SFNT محلياً داخل المتصفح.
* محرك **`HarfBuzz WASM`** (`src/services/localHarfBuzzShaper.ts`) يتيح اختبار التشكيل والربط العربي للخط المتغير فعلياً عند أي إحداثي وزن (`wght = 300..900`).

### نمطا العمل المدعومان (`Dual-Mode Variable Authoring`)
1. **الوضع التلقائي الفوري (`Auto-Spine Variable Mode`):** تفعيل «الخط المتغير» بنقرة واحدة لأي مشروع يعتمد على السبلاين الحي؛ يولّد النظام تلقائياً ماسترز متوافقة رياضياً (`Light 300` ← `Regular 400` ← `Bold 700` ← `Black 900`) مع إعادة توازن تلقائي للهوامش والمراسي دون أي جهد يدوي.
2. **وضع التحكم الاحترافي بالماسترز (`Pro Multi-Master Override Mode`):** يتيح للمصمم التبديل بين الماسترز داخل مساحة الرسم لتعديل أي عقدة أو سماكة أو مرساة تشكيل أو زوج تقارب خاص بوزن معيّن (مثل توسيع التجويف الداخلي للعين والميم في `Black 900`) مع فحص توافق فوري (`Master Compatibility Guard`).

---

## 2. البنية الطبقية للاعتمادية (`Bottom-Up Architecture`)

```text
[V0: نموذج البيانات + DesignSpace + مخطط Zod + أرشيف .mft]
                         │
                         ▼
[V1: محرك التوافق الطوبولوجي + قفل التقطيع التربيعي + الاستيفاء الرياضي]
                         │  (يضمن تطابق عدد/ترتيب النقاط بين الماسترز 100%)
                         ▼
[V2: مُولّد الماسترز من السبلاين الحي + موازنة الهوامش والمراسي والتقارب المتغير]
                         │  (يضمن عدم تداخل التشكيل العربي في Bold/Black)
                         ▼
[V3: كاتب جداول OpenType 1.9 الثنائية (fvar / avar / STAT / gvar / HVAR / MVAR / name)]
                         │  (بناء ملف TrueType Variable Font حقيقي + WOFF2)
                         ▼
[V4: تغييرات GPOS المتغيرة (GDEF ItemVariationStore + VariationIndex للمراسي والتقارب)]
                         │  (التشكيل والربط العربي يتكيّف حياً مع تغيّر الوزن)
                         ▼
[V5: واجهة الاستوديو (مبدّل الماسترز + شريط الوزن الحي + HarfBuzz Variation Proof + التصدير)]
                         │
                         ▼
[V6: المحور العربي المخصص (KASH الكشيدة / CNTR تباين القلم) + بوابة الإطلاق النهائية]
```

---

## 3. المصفوفة التنفيذية الرئيسية (`Master Variable Fonts Matrix`)

| المرحلة | النظام المستهدف | الأولوية | مستوى المخاطرة | المخرج القابل للاختبار | الحالة |
| :---: | :--- | :---: | :---: | :--- | :---: |
| **V0** | نموذج `DesignSpace` والماسترز وترقية المخطط وأرشيف `.mft` | قصوى | متوسط | حفظ/استرجاع المحاور والماسترز والـ Instances مع توافق خلفي 100% | `[x]` |
| **V1** | محرك التوافق الطوبولوجي وقفل تحويل `Cubic→Quadratic` والاستيفاء | قصوى | مرتفع جداً | محرك استيفاء نقي يضمن تطابق النقاط وراية `OVERLAP_SIMPLE` | `[x]` |
| **V2** | توليد ماسترز السبلاين الحي ومزامنة الهوامش والمراسي العربية | قصوى | مرتفع | توليد `300/400/700/900` متوافقة من أي مشروع سبلاين حي مع عدم انكسار وصلات الكشيدة | `[x]` |
| **V3** | مُصرّف الجداول الثنائية (`fvar`, `avar`, `STAT`, `gvar`, `HVAR`, `MVAR`, `name`) | قصوى | مرتفع جداً | تصدير ملف `.ttf` و`.woff2` متغير حقيقي يشتغل في المتصفح و`opentype.js` | `[x]` |
| **V4** | متغيرات `GPOS` العربية (`GDEF VarStore` للمراسي `mark/mkmk/curs` والتقارب `kern`) | عالية | مرتفع | بقاء التشكيل والربط العربي دقيقاً دون تصادم من `wght=300` حتى `900` | `[x]` |
| **V5** | واجهة العمل والمعاينة الحية واختبار `HarfBuzz WASM` والتصدير | عالية | متوسط | شريط تمرير وزن حي + مبدّل ماسترز + بوابة فحص `Variable Smoke Gate` | `[x]` |
| **V6** | محور عربي ثانٍ (`CNTR` التباين أو `KASH` الكشيدة) + التحصين النهائي | متوسطة | متوسط | دعم متعدّد المحاور (`2-Axis VF`) وفحص شامل EN/AR بالمتصفح الحقيقي | `[x]` |

---

## 4. التفصيل الهندسي لكل مرحلة (`Detailed Phase Blueprints`)

---

### المرحلة V0 — نموذج البيانات (`DesignSpace`, `Axes`, `Masters`, `Instances`) والتخزين

**الهدف الهندسي:** تصميم بنية بيانات نظيفة داخل `FontProject` تدعم الخطوط المتغيرة بشكل اختياري غير مُعطّل للمشاريع الثابتة القائمة (`100% Backward Compatible`).

**الملفات المستهدفة:**
* `src/domain/types.ts`, `src/domain/schemas.ts`, `src/domain/serialization.ts`
* `src/domain/mftPackage.ts`, `src/domain/projectFactory.ts`
* **ملف جديد:** `src/domain/variable/variableTypes.ts`

**نموذج البيانات المقترح:**
```ts
export interface VariationAxis {
  tag: 'wght' | 'wdth' | 'CNTR' | 'KASH' | string; // 4-char OpenType tag
  nameEn: string;
  nameAr: string;
  minValue: number;      // e.g. 300
  defaultValue: number;  // e.g. 400
  maxValue: number;      // e.g. 900
  axisMap?: Array<{ userValue: number; designValue: number }>; // for avar
}

export interface FontMasterLayer {
  glyphId: string;
  normalizedPathData?: string[];
  liveSpines?: LiveSpineStroke[];
  advanceWidth: number;
  leftSideBearing: number;
  anchors: Anchor[];
}

export interface FontMaster {
  id: string;
  nameEn: string;
  nameAr: string;
  location: Record<string, number>; // e.g. { wght: 700 }
  isDefault: boolean;
  sourceMode: 'auto_spine' | 'manual_override';
  spineWeightMultiplier?: number;   // e.g. 0.72 / 1.0 / 1.38 / 1.62
  metrics: FontMetrics;             // ascender/descender/capHeight/xHeight per master
  glyphLayers: Record<string, FontMasterLayer>; // sparse overrides; default falls back to glyph
  kerningDeltas?: Record<string, number>;       // pairKey -> delta at this master
}

export interface NamedVariationInstance {
  id: string;
  nameEn: string;        // e.g. 'Light', 'Regular', 'Medium', 'SemiBold', 'Bold', 'Black'
  nameAr: string;
  postScriptSuffix: string;
  coordinates: Record<string, number>;
  weightClass: number;   // 300..900
}

export interface VariableFontConfig {
  enabled: boolean;
  axes: VariationAxis[];
  masters: FontMaster[];
  instances: NamedVariationInstance[];
  activeMasterId: string | null;
  previewCoordinates: Record<string, number>;
}
```

**قائمة المهام (`Checklist`):**
* `[x]` **V0.1 — تعريف أنواع `VariableFontConfig`:** إضافتها كحقل اختياري `variableFont?: VariableFontConfig` على `FontProject` دون كسر أي مشروع قائم.
* `[x]` **V0.2 — تحديث `Zod Schemas` وترحيل النسخ (`PROJECT_SCHEMA_VERSION`):** التحقق الصارم من قيود المحاور (`min < default <= max`، ووسم 4 أحرف ASCII، ووجود ماستر افتراضي واحد بالضبط عند التفعيل).
* `[x]` **V0.3 — حفظ واستعادة كاملة داخل `.mft` و`IndexedDB` واللقطات (`Snapshots`):** ضمان جولة حفظ واسترجاع كاملة (`Round-Trip`) بدون فقدان أي طبقة ماستر أو إحداثي.

**معايير القبول (`Exit Criteria`):**
* المشاريع القديمة (قبل V0) تُفتح تلقائياً بدون أخطاء، وأرشيف `.mft` يحفظ ويستعيد `variableFont` بدقة 100%.

---

### المرحلة V1 — التوافق الطوبولوجي وقفل تحويل المنحنيات والاستيفاء الرياضي (`Topology Lock & Interpolation`)

**الهدف الهندسي:** حل أعقد مشكلة هندسية في الخطوط المتغيرة: ضمان أن كل محرف يملك نفس عدد المسارات ونفس عدد وترتيب النقاط التربيعية (`On-Curve / Off-Curve`) عبر جميع الماسترز قبل حساب فروقات `gvar`.

**الملفات المستهدفة:**
* **ملف جديد:** `src/domain/variable/masterCompatibility.ts`
* **ملف جديد:** `src/domain/variable/synchronizedQuadConverter.ts`
* **ملف جديد:** `src/domain/variable/variationMath.ts`
* `src/domain/sfnt/ttfOutlineWriter.ts`

**المشكلة الدقيقة التي تعالجها هذه المرحلة:**
1. **مصيدة التقطيع التكيّفي (`Adaptive Cubic→Quadratic Trap`):** الدالة الحالية `convertCubicToQuadratic(seg, tolerance)` تختار عدد تقسيمات `n` حسب انحناء كل منحنى على حدة؛ في `Light` قد يختار `n=2` وفي `Black` يختار `n=3` فينكسر جدول `gvar` فوراً!
   * **الحل:** بناء `convertMasterCubicsSynchronized(masterContours[], tolerance)` الذي يحسب `chosenN = max(n_m0, n_m1, ..., n_mk)` لكل قطعة مكعبة مناظرة، ثم يطبّق نفس `chosenN` بالضبط على جميع الماسترز، ما يضمن تطابق عدد النقاط والرايات (`onCurve`) بنسبة 100%.
2. **مصيدة الدمج البولياني (`Boolean Union Trap`):** تشغيل `unionNormalizedPaths` على كل ماستر بشكل مستقل يغيّر عدد نقاط التقاطع بين الأوزان ويدمّر التوافق!
   * **الحل القياسي في OpenType 1.8+:** في وضع الخط المتغير، نُبقي المسارات المتوافقة غير مدمجة مع تعيين راية TrueType القياسية **`OVERLAP_SIMPLE (0x40)`** على أول نقطة في جدول `glyf` (وهي الآلية المعتمدة رسمياً في Google Fonts وApple وDirectWrite وFreeType للخطوط المتغيرة).
3. **الرياضيات المعيارية للمناطق (`OpenType Region Scalar Math`):**
   * تطبيع إحداثي المحور إلى `[-1.0 .. 0.0 .. +1.0]` وفق مواصفة OpenType (`min ← default → max` + دعم `avar`).
   * حساب المشتقات التزايدية (`Intermediate Regions` / `Delta Solving`) عندما يوجد أكثر من ماستر على نفس الجانب من الافتراضي (مثل `Regular 400 → Bold 700 → Black 900` عبر `Tuple Variation Regions`).

**قائمة المهام (`Checklist`):**
* `[x]` **V1.1 — فاحص ومصلح التوافق الطوبولوجي (`checkGlyphMasterCompatibility`):** كشف اختلاف عدد المسارات، عدد النقاط، اتجاه اللف (`winding`)، ونقطة البداية (`start point`) مع إصلاح تلقائي للاتجاه ونقطة البداية عند الإمكان.
* `[x]` **V1.2 — محوّل تربيعي متزامن (`convertMasterCubicsSynchronized`):** تحويل متزامن لمنحنيات الماسترز بقفل `chosenN` + إرجاع مصفوفة نقاط متوافقة مع راية `OVERLAP_SIMPLE` في `ttfOutlineWriter.ts`.
* `[x]` **V1.3 — محرك الاستيفاء وحساب الفروقات (`solveMasterDeltas` & `interpolateAtLocation`):** دعم ماسترين (`Light + Bold`) و3 ماسترز (`Light + Regular + Bold`) و4 ماسترز (`Light + Regular + Bold + Black`) مع دعم الاستيفاء المتعدد المحاور (`Multi-axis bilinear/tent scalars`).
* `[x]` **V1.4 — التعامل الآمن مع المحارف غير المتوافقة أو الثابتة (`Graceful Static Fallback`):** المحارف المرسومة كـ SVG يدوي بدون ماستر ثانوي (أو النقاط الثابتة) تُصدّر تلقائياً بفروقات صفرية (`0 deltas`) أو عبر تسميك بصري متوافق الطوبولوجيا، دون تعطيل بناء الخط أبداً.

**معايير القبول (`Exit Criteria`):**
* اختبارات وحدة تثبت أن استيفاء أي محرف عند موقع أي ماستر يعيد إحداثيات ذلك الماستر بخطأ `≤ 1u` (دقة التقريب الصحيح لـ TrueType)، وأن عدد النقاط التربيعية متطابق `100%` عبر جميع الماسترز.

---

### المرحلة V2 — مُولّد الماسترز من السبلاين الحي وموازنة الهوامش والمراسي (`Auto-Spine Master Engine`)

**الهدف الهندسي:** تحويل ميزة «مولّد الأوزان» الحالية (`cloneProjectWithScaledSpines`) إلى محرك ماسترز متوافق هندسياً يولّد تلقائياً ماسترز `Light (300)` و`Bold (700)` و`Black (900)` داخل نفس المشروع وبنفس الطوبولوجيا بالضبط.

**الملفات المستهدفة:**
* **ملف جديد:** `src/domain/variable/spineMasterGenerator.ts`
* `src/domain/vector/liveSpineEngine.ts` (ضمان ثبات عدد نقاط العينات/النهايات عند تغيير العرض!)
* `src/domain/arabicSmartTools.ts`, `src/domain/componentResolver.ts`, `src/domain/opticalSpacingAssist.ts`

**نقطة حرجة جداً في `liveSpineEngine.ts` يجب تحصينها:**
* عند بناء مسار السبلاين الحي في أوزان مختلفة (`baseWidth * 0.72` مقابل `baseWidth * 1.62`)، يجب ضمان **ثبات عدد نقاط النهايات (`cap`) والمنحنيات الجانبية** (أي عدم تغيّر عدد التقسيمات أو تخطي عتبات عرض ديناميكية تغيّر عدد النقاط بين `Light` و`Black`)!
* **موازنة الهوامش العربية مع حماية وصلات الكشيدة:**
  * عند تسميك حرف متصل (`init / medi / fina`)، يبقى طرف الوصل مثبتاً عند `x = 0` أو `x = advanceWidth` بدقة `0u` حتى لا تنفصل الحروف العربية في `Bold` أو `Black`!
* **تحديث مراسي التشكيل تلقائياً (`Master Anchor Shift`):**
  * رفع مرساة `top` وخفض مرساة `bottom` تلقائياً بمقدار نصف زيادة السماكة (`Δw / 2`) في `Bold/Black` حتى تبتعد الفتحة والكسرة والشدة عن جسم الحرف السميك ولا تتصادم معه.
* **مزامنة المكوّنات المركّبة (`Composite Components`):**
  * إذا تغيّر الجذر (`beh`) في ماستر `Bold`، يرث كل توأم مرتبط (`teh`, `theh`, `noon`, `yeh`) التغيّر تلقائياً مع إعادة تموضع النقاط الذكية بشكل متوافق طوبولوجياً!

**قائمة المهام (`Checklist`):**
* `[x]` **V2.1 — قفل الحتمية الطوبولوجية في `liveSpineEngine.ts`:** إضافة وضع `topologyLock: true` يضمن إنتاج نفس عدد المسارات والعقد بالضبط لأي `widthMultiplier` من `0.4×` حتى `2.2×`.
* `[x]` **V2.2 — بناء `generateVariableMastersFromSpines(project, preset)`:** توليد ماسترز `Light (300)`، `Regular (400 Default)`، `Bold (700)`، و`Black (900)` تلقائياً مع الحفاظ على تعديلات المصمم اليدوية (`manual_override`) عند إعادة المزامنة.
* `[x]` **V2.3 — موازنة الهوامش والمراسي والمكوّنات عبر الماسترز:** حماية وصلات `init/medi/fina`، إزاحة مراسي `top/bottom/entry/exit`، وحساب `advanceWidth` لكل ماستر.

**معايير القبول (`Exit Criteria`):**
* اختبار على الخط النموذجي (`Maharif Starter` بـ 61 حرف سبلاين حي) يثبت توافق `100%` لجميع المحارف عبر 4 ماسترز (`300 / 400 / 700 / 900`) دون فشل واحد، وعدم انكسار أي وصلة عربية في `Black 900`.

---

### المرحلة V3 — مُصرّف جداول OpenType 1.9 الثنائية للخطوط المتغيرة (`SFNT Variable Tables`)

**الهدف الهندسي:** كتابة جداول OpenType Variable Fonts الثنائية الصافية بـ Big-Endian وفق مواصفة Microsoft/ISO OpenType 1.9، ودمجها في مُصرّف TrueType المحلي وضغطها تلقائياً إلى `WOFF2`.

**الملفات المستهدفة:**
* **ملف جديد:** `src/domain/sfnt/fvarWriter.ts` (`fvar` + `avar`)
* **ملف جديد:** `src/domain/sfnt/statWriter.ts` (`STAT` v1.2)
* **ملف جديد:** `src/domain/sfnt/gvarWriter.ts` (`gvar` + TupleVariationStore + 4 Phantom Points + RLE Delta Packing)
* **ملف جديد:** `src/domain/sfnt/hvarMvarWriter.ts` (`HVAR` + `MVAR` + `ItemVariationStore` المشترك)
* **ملف جديد:** `src/domain/sfnt/namePatcher.ts` (حقن Name IDs `>= 256` لأسماء المحاور والأوزان المسماة وName ID 25)
* **ملف جديد:** `src/domain/variable/variableFontCompiler.ts`
* `src/domain/sfnt/ttfOutlineWriter.ts` (دعم راية `OVERLAP_SIMPLE = 0x40` في `glyf`)
* `src/services/fontCompilerWorker.ts` + `fontCompilerWorkerClient.ts`

**التفصيل الثنائي الدقيق لكل جدول:**
1. **`name` Table Patcher:**
   * قراءة جدول `name` الناتج عن المصرّف الأساسي، وحفظ جميع السجلات الأصلية، ثم إضافة `nameID >= 256` (بترميز UTF-16BE لمنصة Windows `3/1/0x0409` وUnicode `0/3/0`) لأسماء المحاور (`Weight`)، وأسماء الحالات (`Light`, `Regular`, `Medium`, `SemiBold`, `Bold`, `Black`)، و`Variations PostScript Name Prefix` (`nameID = 25`).
2. **`fvar` Table (v1.0):**
   * كتابة `VariationAxisRecord` (20 بايت لكل محور: `axisTag`, `minValue/defaultValue/maxValue` بصيغة `Fixed 16.16`, `flags`, `axisNameID`).
   * كتابة `InstanceRecord` لكل وزن مسمى مع إحداثياته و`subfamilyNameID` و`postScriptNameID`.
3. **`avar` Table (v1.0):**
   * كتابة خرائط `SegmentMaps` (`F2DOT14`) لضبط التدرج البصري للوزن (تطبيع دقيق لقيم `300..400..700..900` إلى `-1.0..0.0..+1.0`).
4. **`STAT` Table (v1.2):**
   * إلزامي لأنظمة macOS/Windows/Adobe لعرض أسماء الأوزان المسماة بشكل صحيح؛ يشمل `DesignAxisRecord` و`AxisValue` Format 1 (مع `ELIDABLE_AXIS_VALUE_NAME` على `Regular 400`).
5. **`gvar` Table (v1.0):**
   * بناء `GlyphVariationData` لكل محرف يحتوي على فروقات غير صفرية:
     * `TupleVariationHeader` مع `peakTuple` و`intermediateStartTuple / intermediateEndTuple` (لأكثر من ماستر على نفس الجانب، مثل `Bold 700` و`Black 900`).
     * تضمين **النقاط الشبحية الأربع (`4 Phantom Points`)** في نهاية نقاط كل محرف (`pt[N]` = LSB origin، `pt[N+1]` = advanceWidth، `pt[N+2..3]` = vertical) لضمان تغيّر عرض المحرف في كل محركات الرسم!
     * ضغط الفروقات بترميز OpenType القياسي (`Packed Deltas`: أصفار متتابعة `0x80`، فروقات `int8`، وفروقات `int16` بـ `0x40`).
     * دعم `flags = 1` (إزاحات `Offset32`) عند تجاوز حجم الجدول `131,070` بايت.
6. **`HVAR` & `MVAR` Tables (v1.0):**
   * بناء `ItemVariationStore` (`VariationRegionList` + `ItemVariationData`) المشترك، وكتابته في `HVAR` (`advanceWidthMapping` و`lsbMapping`) وفي `MVAR` (`hasc`, `hdsc`, `xhgt`, `cpht`).
7. **حزمة `WOFF2` المتغيرة:**
   * تمرير ملف `.ttf` المتغير مباشرة عبر `encodeWoff2FromSfnt` الموجود، والتحقق من أن ضغط Brotli + تحويل `glyf/loca` في WOFF2 يحافظ 100% على جداول `fvar / gvar / HVAR / STAT`!

**قائمة المهام (`Checklist`):**
* `[x]` **V3.1 — بناء `namePatcher.ts` و`fvarWriter.ts` و`avarWriter` و`statWriter.ts`** مع اختبارات بايت-ببايت (`Binary Round-Trip Parser Tests`).
* `[x]` **V3.2 — بناء `gvarWriter.ts` مع النقاط الشبحية الـ 4 وضغط `Packed Deltas` والمناطق الوسيطة (`Intermediate Regions`)**.
* `[x]` **V3.3 — بناء `ItemVariationStore` وجدولي `HVAR` و`MVAR`**.
* `[x]` **V3.4 — بناء `compileLocalVariableFont(project, options)`** لدعم صيغتي **`vf-ttf`** و**`vf-woff2`** داخل الـ `Web Worker` دون تجميد الواجهة.

**معايير القبول (`Exit Criteria`):**
* ملف `MaharifStarter-VF.ttf` و`MaharifStarter-VF.woff2` يحتويان على الجداول `glyf, loca, cmap, GDEF, GSUB, GPOS, fvar, avar, STAT, gvar, HVAR, MVAR`.
* قراءة الملف المتغير عبر `opentype.js` + تشكيله عبر `HarfBuzz WASM` عند `wght = 300`, `400`, `700`, `900` يثبت تغيّر فعلي في `xAdvance` وأبعاد المسارات دون أي خطأ فك تشفير!

---

### المرحلة V4 — متغيرات `GPOS` العربية (`Variable Anchors & Kerning via GDEF ItemVariationStore`)

**الهدف الهندسي:** جعل التشكيل العربي (`mark / mkmk`) والوصل المتصل (`curs`) والتقارب (`kern`) تتكيّف حياً مع تغيّر الوزن (`wght`) داخل ملف الخط المتغير نفسه — وليس مجرد مسارات ثابتة المراسي!

**الملفات المستهدفة:**
* `src/domain/sfnt/gdefWriter.ts` (ترقية `GDEF` إلى **v1.3** مع `itemVarStoreOffset`)
* `src/domain/sfnt/gposSubtables.ts` و`src/domain/sfnt/gposWriter.ts`
* **ملف جديد:** `src/domain/sfnt/gposVariationTables.ts`

**التفصيل الهندسي:**
* ترقية رأس `GDEF` من `v1.0` إلى **`v1.3`** (`majorVersion = 1, minorVersion = 3`) عند وجود متغيرات، مع تضمين `ItemVariationStore` يحتوي على فروقات `X/Y` للمراسي وفروقات `XAdvance` للتقارب.
* في `GPOS` (`Anchor Table Format 3`): ربط إحداثيات المراسي (`xDeviceOffset / yDeviceOffset`) بـ **`VariationIndex Table` (`deltaFormat = 0x8000`)** الذي يشير إلى `(outerIndex, innerIndex)` داخل `GDEF.ItemVariationStore`.
* في `GPOS` (`PairPos` / `ValueRecord`): إضافة `XAdvDevice` (`valueFormat |= 0x0040`) بـ `VariationIndex` لأزواج وفئات التقارب التي تختلف بين `Light` و`Bold/Black`.

**قائمة المهام (`Checklist`):**
* `[x]` **V4.1 — ترقية `buildGdefTable` لدعم `GDEF v1.3` + `ItemVariationStore`**.
* `[x]` **V4.2 — دعم `Anchor Format 3` و`VariationIndex (0x8000)` في `mark`, `mkmk`, `curs`**.
* `[x]` **V4.3 — دعم `VariationIndex` لقيم التقارب المتغيرة في `GPOS kern`**.
* `[x]` **V4.4 — اختبار `HarfBuzz WASM` للتشكيل المتغير:** مقارنة إحداثيات `(xOffset, yOffset)` لحركة «الفتحة + الشدة» فوق «الباء» عند `wght=300` مقابل `wght=900` وإثبات تغيّرها بدقة وفق فروقات الماسترز!

**معايير القبول (`Exit Criteria`):**
* `HarfBuzz WASM` يُرجع إزاحات مختلفة ومطابقة تماماً لمراسي `Light (300)` و`Black (900)` لنفس النص العربي المُشكّل (`بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ`).

---

### المرحلة V5 — واجهة الاستوديو، المعاينة الحية، و`Variable Smoke Gate`

**الهدف الهندسي:** دمج تجربة الخطوط المتغيرة بسلاسة كاملة داخل لغة التصميم الداكنة (`CAD Studio`) باللغتين العربية (`RTL`) والإنجليزية (`LTR`) دون تعقيد أو ازدحام بصري.

**الملفات المستهدفة:**
* **ملف جديد:** `src/components/variable/VariableFontSetupPanel.tsx` (لوحة تفعيل وإدارة المحاور والماسترز والأوزان المسماة)
* **ملف جديد:** `src/components/workspace/MasterSwitcherStrip.tsx` (شريط تبديل الماستر النشط + طبقة الشبح للمقارنة + مؤشر التوافق)
* `src/components/GlyphWorkspaceView.tsx`
* `src/components/TextPreviewView.tsx` + `src/services/localHarfBuzzShaper.ts` (إضافة دعم `font.setVariations(coords)`!)
* `src/components/BuildExportView.tsx` + `src/components/ExportFontModal.tsx`
* `src/domain/webfontKit.ts` (تحديث `@font-face` ليدعم `font-weight: 300 900; format('woff2-variations')`)
* `src/domain/validation/binarySmokeTest.ts` (إضافة فحوص `Variable Font Smoke Gate`)

**قائمة المهام (`Checklist`):**
* `[x]` **V5.1 — شريط الماسترز في مساحة الرسم (`Workspace`):** التبديل السريع بين `Light 300 / Regular 400 / Bold 700 / Black 900`، عرض شبح الماستر الافتراضي للمقارنة، ومؤشر توافق طوبولوجي (`Compatible` / `Mismatch` + زر إصلاح فوري).
* `[x]` **V5.2 — شريط الوزن الحي في شاشة المعاينة (`Live Variable Axis Slider`):**
  * سحب متواصل من `300` إلى `900` مع تحديث فوري في `HarfBuzz WASM` (`setVariations`) وفي `@font-face` الحقيقي داخل المتصفح (`font-variation-settings: "wght" 640`).
  * زر «شلال الأوزان» (`Variable Waterfall`: عرض نفس الجملة العربية بـ 7 أوزان متدرجة من `300` حتى `900` في شاشة واحدة).
* `[x]` **V5.3 — التصدير وحزمة الويب (`Build & Export` + `ExportFontModal`):**
  * بطاقة تصدير مباشرة لملفي **`Variable .TTF`** و**`Variable .WOFF2`** بجانب الملفات الثابتة، مع إظهار نسبة توفير الحجم مقارنة بـ 4 ملفات ثابتة.
  * توليد `CSS @font-face` متغير جاهز للإنتاج داخل `Webfont Kit (.zip)` مع صفحة عينة HTML تفاعلية تحتوي على شريط تمرير للوزن!
* `[x]` **V5.4 — بوابة فحص ما بعد البناء للخط المتغير (`Variable Smoke Gate`):** التحقق الآلي من وجود `fvar / gvar / HVAR / STAT` ونجاح تشكيل `HarfBuzz` عند `min / default / max` دون `.notdef` أو انهيار أبعاد.

**معايير القبول (`Exit Criteria`):**
* مرور كامل في المتصفح الحقيقي (`EN` و`AR`): تفعيل الخط المتغير ← التبديل بين الماسترز في الرسم ← سحب شريط الوزن في المعاينة وملاحظة التغيّر البصري الحقيقي في `@font-face` و`HarfBuzz` ← تصدير `VF .TTF` و`VF .WOFF2` و`Webfont Kit` مع `0` أخطاء Console و`0` تجاوزات أفقية.

---

### المرحلة V6 — المحور العربي الثاني (`CNTR` التباين / `KASH` الكشيدة) + التحصين النهائي

**الهدف الهندسي:** تعميم المحرك من محور واحد (`wght`) إلى **خطوط عربية متعددة المحاور (`Multi-Axis Variable Fonts`)** تمنح المصمم العربي إمكانيات نادرة حتى في البرامج التجارية.

**الملفات المستهدفة:**
* `src/domain/variable/spineMasterGenerator.ts` (إضافة محور `CNTR` تباين القلم الخطي `nibMinRatio` و/أو `KASH` امتداد الكشيدة)
* `src/domain/variable/variationMath.ts` (استيفاء ثنائي الأبعاد ومناطق الزوايا `Corner Masters`)
* `src/domain/variable/variableFontHardening.test.ts` (اختبارات إجهاد شاملة على خط كامل 150+ محرفاً)

**قائمة المهام (`Checklist`):**
* `[x]` **V6.1 — محور تباين القلم الخطي (`CNTR: 0–100`):** يتحكم حياً في نسبة التباين بين الخط العريض والرفيع (`nibMinRatio`) انطلاقاً من خصائص السبلاين الحي نفسها!
* `[x]` **V6.2 — دعم المحاور المتعددة في `fvar / gvar / HVAR / STAT` والواجهة:** شريطا تمرير متزامنان (`wght` + `CNTR`) في شاشة المعاينة وصفحة عينة الويب المُصدّرة.
* `[x]` **V6.3 — اختبارات الإجهاد والأداء (`150+` محرفاً × 4 ماسترز):** قياس زمن بناء `VF .TTF` + `VF .WOFF2` داخل الـ Worker (الهدف `< 2.5s`) وحجم الملف النهائي وجودة التشكيل عبر `HarfBuzz`.

---

## 5. المخاطر التقنية وخطط التخفيف (`Risk Mitigation Matrix`)

| المخاطرة التقنية | الأثر | خطة التخفيف المدمجة في التصميم |
| :--- | :---: | :--- |
| اختلاف عدد النقاط التربيعية بين الماسترز بسبب `convertCubicToQuadratic` | تعطّل `gvar` بالكامل | قفل عدد التقسيمات `chosenN = max(masters)` في `synchronizedQuadConverter.ts` (المرحلة V1) |
| اختلاف عدد نقاط النهايات (`tarwis/teardrop/round`) في السبلاين الحي عند تغير السماكة | عدم توافق طوبولوجي | إضافة `topologyLock: true` في `liveSpineEngine.ts` لتثبيت عدد العينات والنهايات (المرحلة V2) |
| تداخل المسارات المتراكبة داخل الحرف بدون Boolean Union | ظهور فجوات بيضاء في بعض المتصفحات | تعيين راية `OVERLAP_SIMPLE (0x40)` الرسمية في `glyf` + توحيد اتجاه اللف (`Non-Zero`) (المرحلة V1/V3) |
| تصادم التشكيل العربي مع جسم الحرف في وزن `Black 900` | تشوّه النص العربي المشكّل | إزاحة تلقائية لمراسي الماسترز + تصدير `GDEF v1.3 ItemVariationStore` و`GPOS VariationIndex` (المرحلة V4) |
| فشل ضغط `WOFF2` لجداول الخط المتغير | تلف ملف الويب | اختبار Round-Trip صريح (`SFNT VF → WOFF2 → Decompress → HarfBuzz WASM`) في المرحلة V3 |
| تعقيد الواجهة للمصمم المبتدئ | ارتباك بصري | تفعيل وضع «الخط المتغير» بزر واحد تلقائي وإخفاء أدوات الماسترز ما لم يُفعّل النظام (المرحلة V5) |

---

## 6. بوابة الإطلاق النهائية لنظام الخطوط المتغيرة (`Variable Fonts Exit Gate`)

لا يُعلن نظام الخطوط المتغيرة مكتملاً إلا بتحقيق الشروط التالية مجتمعة:
* `[x]` إغلاق جميع المراحل **V0 ← V6** بنسبة `100%`.
* `[x]` نجاح `100%` لاختبارات الوحدات القديمة (`419+`) وجميع اختبارات الخطوط المتغيرة الجديدة (`0` فشل).
* `[x]` `tsc --noEmit` و`vite build` بـ `0` أخطاء.
* `[x]` تصدير `MaharifStarter-VF.ttf` و`MaharifStarter-VF.woff2` ونجاح فحصهما في **كلٍ من** `opentype.js` و`HarfBuzz WASM` (عند `wght = 300, 400, 700, 900`) وفي المتصفح الحقيقي عبر CSS `font-variation-settings`.
* `[x]` فحص كامل بالمتصفح الحقيقي باللغتين `AR (RTL)` و`EN (LTR)` بصفر أخطاء Console وصفر تجاوزات أفقية.

---

## 7. سجل التقدم التنفيذي (`Execution Log`)

| المرحلة | تاريخ البدء | تاريخ الإغلاق | الاختبارات بعد الإغلاق | ملاحظات الاعتماد |
| :---: | :---: | :---: | :---: | :--- |
| **V0** | 2026-12-17 | 2026-12-17 | `425/425` (`+6` اختبارات V0) | اعتماد `schemaVersion=3` + `VariableFontConfig` + توافق v1/v2 + حفظ `.mft`/Snapshots + `tsc/build` بصفر أخطاء |
| **V1** | 2026-12-17 | 2026-12-17 | `430/430` (`+5` اختبارات V1) | اعتماد فاحص ومصلح التوافق + قفل التحويل التربيعي المتزامن + `OVERLAP_SIMPLE` + محرك استيفاء OpenType 1.9 (`1-Axis/2-Axis`) والارتداد الآمن |
| **V2** | 2026-12-17 | 2026-12-17 | `435/435` (`+5` اختبارات V2) | قفل الطوبولوجيا في السبلاين الحي (`0.4×..2.2×` وجميع النهايات الست) + مولّد الماسترز الأربعة `300/400/700/900` بتوافق `100%` على جميع محارف الخط النموذجي + حماية وصلات الكشيدة والمراسي والمكوّنات والنقاط الذكية + حفظ `manual_override` |
| **V3** | 2026-12-17 | 2026-12-17 | `440/440` (`+5` اختبارات V3) | بناء جداول OpenType 1.9 الثنائية (`name`, `fvar`, `avar`, `STAT v1.2`, `gvar` بـ 4 نقاط شبحية ومناطق وسيطة وPacked Deltas، و`ItemVariationStore` + `HVAR` + `MVAR`) + مصرّف `vf-ttf`/`vf-woff2` داخل الـ Worker + اعتماد حقيقي عبر `opentype.js` و`HarfBuzz WASM` عند `wght = 300..900` وضغط WOFF2 كامل |
| **V4** | 2026-12-17 | 2026-12-17 | `444/444` (`+4` اختبارات V4) | ترقية `GDEF` إلى `v1.3` مع `ItemVariationStore` محاذى على 4 بايت + بناء `Anchor Format 3` بـ `VariationIndex (0x8000)` لميزات `mark / mkmk / curs` + `PairPos Format 1/2 (ValueFormat1=0x0044)` بإزاحات `PairSet`-relative و`PairPosFormat2`-relative + اعتماد حقيقي في `HarfBuzz WASM` عند `wght = 300/400/700/900` على `بَّ` و`بِ` و`بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ` في `vf-ttf` و`vf-woff2` |
| **V5** | 2026-12-18 | 2026-12-18 | `448/448` (`+4` اختبارات V5) | بناء شريط تبديل الماسترز وشبح المقارنة ومؤشر التوافق في مساحة الرسم + شريط الوزن الحي (`300..900`) وأزرار الأوزان المسماة وشلال 7 أوزان مع `@font-face` و`HarfBuzz WASM` في المعاينة + لوحة تصدير `VF.TTF`/`VF.WOFF2` ومقارنة التوفير و`ExportFontModal` وحزمة الويب المتغيرة + بوابة `Variable Smoke Gate (4/4)` + تحقق بالمتصفح الحقيقي (`EN` و`AR`) بصفر أخطاء Console وصفر تجاوزات أفقية و`tsc/build` نظيف |
| **V6** | 2026-12-18 | 2026-12-18 | `451/451` (`+3` اختبارات V6) | إضافة المحور العربي الثاني `CNTR (0–100)` لتباين القلم الخطي عبر 10 ماسترز و10 حالات مسماة + دعم ثنائي الأبعاد في `variationMath` و`STAT v1.2` و`fvar/avar/gvar/HVAR/MVAR/GDEF v1.3/GPOS` + بوابة `Variable Smoke Gate` متعددة المحاور + حزمة ويب متعددة المحاور (`specimen.html` + `stylesheet.css`) + واجهة ثنائية المحور (`EN`/`AR`) بشريط ماسترز قابل للتمرير بدون تداخل + تسريع المصرّف (`156` محرفاً × 4 ماسترز: `vf-ttf` في `336ms` بحجم `145.4 KB`، `vf-woff2` في `635ms` بحجم `33.2 KB`) + تحقق Chromium كامل (`EN` و`AR`) وإغلاق بوابة الإطلاق النهائية |
