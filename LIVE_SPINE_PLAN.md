# خطة هندسية مفصّلة — نظام السبلاين الحي متغير السماكة (Live Variable-Width Parametric Spine)

## 1. الهدف المعماري والرؤية

بناء نظام رسم هيكلي غير مدمر (**Non-Destructive Parametric Spine**) داخل استوديو «محارف»، يتيح للمصمم رسم الحرف العربي كمسار مركزي (`Spine`) بأداة القلم (`Pen`) أو تعديل عقد بيزييه بحرية، ثم التحكم بسماكته وزاوية القلم على طول المسار عبر نقاط تحكم تفاعلية (**Width Stops**) قابلة للرفع والخفض بشكل متماثل أو غير متماثل — مع توليد محيط `OpenType` مغلق ونظيف لحظياً يعمل تلقائياً في المعاينة، والتقارب، وHarfBuzz، وتصدير `OTF/TTF/WOFF2`، مع إمكانية **تحويله إلى محيط نهائي (`Bake to Outline`)** في أي وقت.

---

## 2. المبادئ الهندسية الأساسية

1. **العزل الرياضي الكامل (Pure Domain Engine First):**
   بناء النواة الحسابية كوحدة TypeScript نقية ومستقلة تماماً عن React/DOM، واختبارها رياضياً وبكسلياً (`node:test` + `rasterOverlapProof`) قبل ربطها بالواجهة.
2. **التوافق الرجعي الكامل (100% Backward Compatibility):**
   كل الحقول الجديدة اختيارية (`liveSpines?: LiveSpineStroke[]`)، ولن تتأثر أي مشاريع محفوظة حالياً في IndexedDB أو أرشيفات `.mft`.
3. **التعايش الهجين داخل الحرف الواحد (Hybrid Contours):**
   يمكن للحرف الواحد أن يجمع بين **سبلاينات حية** (مثل جسم الحرف) و**مسارات مغلقة تقليدية** (مثل النقاط أو الأجزاء المنحوتة يدوياً)، بحيث لا يؤدي تحديث السبلاين إلى مسح أو تحريك المسارات اليدوية الأخرى.
4. **أداء تفاعلي لحظي (60fps Dual-Stage Rendering):**
   - **أثناء السحب (`onMouseMove`):** توليد سريع خفيف لمضلع المعاينة الحية (`fastPreview: true` بدون تبسيط ثقيل) لإعطاء سلاسة 60fps فورية.
   - **عند إفلات الماوس (`onMouseUp`):** تشغيل التنظيف البولياني (`Boolean Union` عند وجود تقاطع ذاتي) + توفيق منحنيات بيزييه التكعيبية (`Cubic Bezier Fitting`) وتحديث `normalizedPathData` وتوثيق لقطة `Undo/Redo`.

---

## 3. نموذج البيانات المقترح (Data Model)

تُضاف البُنى التالية في `src/domain/types.ts` ويُتحقق منها عبر `src/domain/schemas.ts` (Zod):

```ts
export type SpineWidthMode = 'perpendicular' | 'calligraphic';
export type SpineCapStyle = 'flat' | 'round' | 'chisel' | 'taper';

export interface LiveSpineNode {
  id: string;
  x: number;
  y: number;
  handleIn: { x: number; y: number } | null;
  handleOut: { x: number; y: number } | null;
  nodeType: 'corner' | 'smooth' | 'symmetric';
}

export interface SpineWidthStop {
  id: string;
  /** الموضع النسبي على طول القوس الفعلي للسبلاين ضمن [0, 1] */
  position: number;
  /** نصف السماكة على الجهة اليسرى من اتجاه المسار (بوحدات الخط UPM) */
  widthLeft: number;
  /** نصف السماكة على الجهة اليمنى من اتجاه المسار (بوحدات الخط UPM) */
  widthRight: number;
  /** زاوية القلم الخطي بالدرجات عند هذه النقطة (تُستخدم في وضع calligraphic) */
  angleDeg?: number;
  /** نسبة التباين [0.05..1.0] عند هذه النقطة (اختيارية لتجاوز القيمة الافتراضية) */
  contrast?: number;
}

export interface LiveSpineStroke {
  id: string;
  name: string;
  closed: boolean;
  mode: SpineWidthMode;
  nodes: LiveSpineNode[];
  /** الإعدادات الافتراضية عند عدم وجود نقاط سماكة مخصصة */
  baseWidth: number;
  baseAngleDeg: number;
  baseContrast: number;
  startCap: SpineCapStyle;
  endCap: SpineCapStyle;
  /** نقاط تغيير السماكة/الزاوية على طول السبلاين (مرتبة حسب position) */
  widthStops: SpineWidthStop[];
  /** دقة توفيق منحنيات بيزييه بوحدات الخط (افتراضي 1.5u) */
  fitTolerance: number;
  visible: boolean;
  locked: boolean;
  exportable: boolean;
}
```

### آلية الملكية والربط داخل `GlyphAsset`
- يُضاف إلى `GlyphAsset`:
  ```ts
  liveSpines?: LiveSpineStroke[];
  ```
- يُضاف إلى `ContourLayerMeta`:
  ```ts
  sourceSpineId?: string;
  ```
- **القاعدة الذهبية للمزامنة (`syncGlyphAssetLiveSpines`):**
  عند أي تعديل على أي `LiveSpineStroke`:
  1. نحتفظ بكل المسارات اليدوية (التي ليس لها `sourceSpineId`) كما هي بالضبط.
  2. نعيد توليد المسارات المغلقة لكل `liveSpine` ونوسمها بـ `sourceSpineId: spine.id`.
  3. ندمج القائمة في `normalizedPathData` و`contourMetadata` ونحدّث `boundsInFontUnits`.
  4. بذلك تعمل شاشات المعاينة، بطاقة العينة، التقارب، HarfBuzz، وتصدير الخطوط تلقائياً دون أي تغيير على محرك التصدير!

---

## 4. التصميم الرياضي للنواة (`src/domain/vector/liveSpineEngine.ts`)

### 4.1 التوسيط بطول القوس (Arc-Length Parameterization)
- تقطيع كل مقطع بيزييه تكعيبي (`C`) أو مستقيم (`L`) في `spine.nodes` تقطيعاً تكيفياً حسب درجة الانحناء (Curvature-Adaptive Subdivision) لإنتاج جدول عينات مرتب:
  `{ x, y, tx, ty, nx, ny, segIndex, segT, arcLength, u }`.
- حساب `u = arcLength / totalLength ∈ [0, 1]` لضمان أن سحب نقطة سماكة إلى `50%` يضعها فعلياً في منتصف طول المسار البصري، وليس في منتصف المعامل `t` غير المنتظم.
- توفير دالة `projectPointOntoSpine(spine, fontPoint)` لإرجاع أقرب نقطة على السبلاين (`u`, `point`, `normal`, `distance`) لاستخدامها في التقاط الماوس (Hit-Testing) لأداة السماكة.

### 4.2 الاستيفاء السلس الخالي من التموج (Monotone Cubic Hermite Interpolation)
- بين نقاط `widthStops` المرتبة حسب `position`:
  - استخدام **استيفاء هيرميت التكعيبي الرتيب (Fritsch–Carlson Monotone Cubic)** بدلاً من الاستيفاء الخطي الحاد أو الـ Catmull-Rom الذي يسبب تجاوزات (`Overshoot`) وسماكة سالبة!
  - يضمن انتقالاً ناعماً (`C¹`) بين سماكة عالية وأخرى منخفضة دون أي «بطن» غير مرغوب أو قيمة سالبة.
  - للزاوية (`angleDeg`): استيفاء على أقصر قوس زاوي (Shortest Angular Arc mod 180°) لضمان «فرك القلم» بانسيابية دون التفاف مفاجئ.

### 4.3 نواتا التوليد (Dual Expansion Kernels)
1. **الوضع الهندسي (`perpendicular`):**
   - عند كل عينة `i` بعمود متعامد `N = (-ty, tx)`:
     - الحافة اليسرى: `L_i = P_i + N_i * widthLeft(u_i)`
     - الحافة اليمنى: `R_i = P_i - N_i * widthRight(u_i)`
   - معالجة الزوايا الحادة (`corner` nodes): وصلة مشطوفة/دائرية (`Miter-Limited / Round Join`) تمنع انبثاق الإبر الحادة في الزوايا الضيقة.
2. **وضع القلم الخطي المتغير (`calligraphic`):**
   - إعادة توظيف دالة الدعم الإهليلجي الموجودة لدينا `computeNibSupportVector(dir, { width, angleDeg, contrast })` من `vectorCalligraphy.ts`، مع تمرير القيم المستوفاة لحظياً `(widthLeft(u), widthRight(u), angleDeg(u), contrast(u))` عند كل عينة!
   - يسمح ذلك بإنشاء ضربات خط عربي حقيقية تتغير فيها سماكة القلم **وزاويته** عبر مسار واحد.

### 4.4 النهايات الذكية (`Caps`)
- **`flat`:** غلق مستقيم عمودي بين آخر نقطتي `L` و`R`.
- **`round`:** نصف دائرة سلسة بعدد عينات متكيفة بين `L` و`R`.
- **`chisel`:** قَطّ مائل بزاوية القلم عند الطرف (`angleDeg`).
- **`taper`:** استدقاق ناعم يلتقي عند نقطة رأسية متقدمة (`tip`) بشكل مثالي لذيول الراء والنون والياء وترويسات الألف واللام.

### 4.5 تنظيف التداخلات الذاتية وتوفيق منحنيات بيزييه
- إذا انعطف السبلاين بشدة بحيث تتقاطع الحافة الداخلية مع نفسها (`ringHasSelfIntersection`):
  - في وضع التثبيت (`commit`): تمرير الحلقة تلقائياً عبر `applyBooleanOpToGraph(..., 'union')` لإزالة العقدة الداخلية وإخراج محيط نظيف أحادي الالتفاف (`CCW` خارجي و`CW` لأي فتحة داخلية).
- تطبيق `simplifyContour(contour, spine.fitTolerance, 30)` لتحويل المضلع إلى منحنيات بيزييه تكعيبية سلسة قليلة العقد ومناسبة لمعايير OpenType.

---

## 5. مراحل التنفيذ (4 حزم متسلسلة قابلة للاختبار والاعتماد)

### المرحلة LS1 — النواة الرياضية المعزولة والاختبارات (`Live Spine Math Engine`)
- **الملفات الجديدة:**
  - `src/domain/vector/liveSpineEngine.ts`
  - `src/domain/vector/liveSpineEngine.test.ts`
- **المخرجات:**
  - بنية الأنواع الأساسية (`LiveSpineStroke`, `SpineWidthStop`, `SpineWidthProfilePreset`).
  - التوسيط بطول القوس + `projectPointOntoSpine` + الاستيفاء التكعيبي الرتيب (`Fritsch–Carlson`).
  - نواتا التوليد (`perpendicular` و`calligraphic`) + النهايات الأربع (`flat`, `round`, `chisel`, `taper`).
  - تنظيف التداخلات الذاتية (`Boolean Union`) + التبسيط لمنحنيات بيزييه + وضع المعاينة السريعة (`fastPreview`).
  - قائمة بروفايلات عربية جاهزة (`Uniform`, `Tapered Tail`, `Double Taper`, `Naskh Qalam`, `Thuluth Twist`, `Kufi Bold`).
- **معيار القبول (LS1 Gate):**
  - نجاح اختبارات وحدة شاملة تشمل فحص البكسل (`rasterOverlapProof`): التأكد من السماكة الدقيقة عند كل `WidthStop`، وعدم التماثل يمين/يسار، وخلو المنعطفات الحادة من أي فراغ أو انكسار، وصحة اتجاه الالتفاف (`CCW/CW`).

---

### المرحلة LS2 — التكامل غير المدمر مع نموذج البيانات والتراجع (`Asset Sync & Undo/Redo`)
- **الملفات المعدّلة:**
  - `src/domain/types.ts` (`GlyphAsset.liveSpines`, `ContourLayerMeta.sourceSpineId`)
  - `src/domain/schemas.ts` (Zod schemas لـ `LiveSpineStroke` مع تحقق آمن وحدود منطقية)
  - `src/domain/vector/liveSpineSync.ts` (دوال `syncGlyphAssetLiveSpines`, `convertOpenContourToLiveSpine`, `bakeLiveSpineToOutline`, `updateLiveSpineInAsset`, `scaleProjectLiveSpinesWeight`)
  - `src/domain/workspaceEngine.ts` (تضمين `liveSpines` داخل `WorkspaceSnapshot` لدعم `Ctrl+Z / Ctrl+Y` الكامل)
  - `src/domain/vector/liveSpineSync.test.ts`
- **معيار القبول (LS2 Gate):**
  - تعديل سبلاين حي داخل حرف يحتوي أيضاً على نقاط/مسارات مغلقة يحفظ المسارات اليدوية دون أي مساس.
  - تحويل مسار مفتوح إلى سبلاين حي، ثم تعديله، ثم `Bake to Outline`، ثم `Undo/Redo` تعمل كلها بدقة تامة.
  - حفظ وإعادة فتح المشروع من IndexedDB و`.mft` يحافظ على السبلاينات الحية كاملة.

---

### المرحلة LS3 — التفاعل المباشر على اللوحة (`Pen Live Spine + Width Tool (W)`)
- **الملفات الجديدة والمعدّلة:**
  - `src/components/workspace/workspaceTypes.ts`: إضافة الأداة `'width'` ومجالات السحب (`drag_spine_width`, `drag_spine_stop_slide`, `drag_spine_node`, `drag_spine_handle`).
  - `src/components/workspace/WorkspaceToolDock.tsx` & `WorkspaceToolRail.tsx`: إضافة زر **أداة السماكة (`Width Tool — W`)** وأيقونة واضحة + اختصار لوحة المفاتيح `W`.
  - `src/components/workspace/layers/CanvasLiveSpineOverlay.tsx` (**طبقة عرض تفاعلية مخصصة**):
    - رسم الهيكل المركزي (`Spine`) بخط ناعم واضح فوق/تحت الكتلة الممتلئة عند تحديده أو تفعيل أداة `W` أو `N`.
    - رسم مقابض السماكة (`Width Handles`) كخطوط متعامدة تنتهي بدائرتين على الحافتين اليسرى واليمنى.
    - مؤشر معاينة ذكي عند تمرير الماوس على السبلاين يوضح السماكة بالموقع الحالي.
  - شريط أداة القلم (`Pen (P)`): إضافة زر **«سبلاين حي / Live Spine»** بجانب `Close` و`Open` لإنهاء المسار فوراً كسبلاين حي قابل للتسميك!
  - التفاعل المباشر بالماوس:
    - **نقر وسحب على السبلاين:** إضافة `WidthStop` جديد وتغيير السماكة متماثلاً فوراً.
    - **`Alt + سحب`:** تعديل الجهة اليسرى أو اليمنى بشكل مستقل (**غير متماثل**).
    - **`Shift + سحب`:** التقاط السماكة لمضاعفات `5u`.
    - **سحب النقطة المركزية للـ Stop:** تحريك موضعها (`u`) بسلاسة على طول المنحنى.
    - **`Delete` / النقر المزدوج:** حذف النقطة أو فتح نافذة رقمية مصغرة (`Width / Left / Right / Angle`).
    - في **محرر العقد (`N`)**: تحريك عقد السبلاين ومقابض بيزييه يعيد تشكيل الكتلة الحية بـ 60fps!
- **معيار القبول (LS3 Gate):**
  - اختبار تفاعلي حي في المتصفح: رسم مسار بـ `Pen` -> تحويله لـ `Live Spine` -> إضافة 3 نقاط سماكة متفاوتة بأداة `W` -> تعديل عقدة بالـ `N` -> فتح المعاينة (`Shaping & Preview`) والتحقق من ظهوره مصمتاً نظيفاً بدون أي أخطاء وحدة تحكم.

---

### المرحلة LS4 — لوحة الخصائص، البروفايلات الجاهزة، ومضاعف الوزن الجماعي (`Inspector & Batch Weight`)
- **الملفات الجديدة والمعدّلة:**
  - `src/components/workspace/inspector/LiveSpineInspectorSection.tsx`:
    - التبديل بين الوضع الهندسي (`Perpendicular`) ووضع القلم الخطي (`Calligraphic`).
    - التحكم بالسماكة الأساسية، الزاوية، التباين، ونهايتي البداية والنهاية (`Start/End Cap`).
    - **مخطط بصري مصغر لبروفايل السماكة** (`0% → 100%`) مع قائمة البروفايلات الجاهزة وزر **عكس البروفايل (`Flip Profile`)** وزر **تحويل لمحيط نهائي (`Bake to Outline`)**.
    - زر تحويل أي مسار مفتوح عادي إلى سبلاين حي بنقرة واحدة.
  - **مضاعف الوزن الجماعي (Project-Wide Spine Weight Scaler):**
    - أداة في لوحة الأدوات الدفعية لضرب سماكة كل السبلاينات الحية في المشروع بنسبة محددة (مثلاً `0.75×` أو `1.25×`) مع معاينة عدد الحروف المتأثرة وإمكانية التراجع.
- **معيار القبول (LS4 Gate):**
  - تطبيق بروفايل جاهز وتغيير النهايات والتحويل لـ `Bake` يعملان بالكامل باللغتين العربية والإنجليزية (`RTL/LTR`).
  - جميع اختبارات الوحدة + `compile_applet` + `lint_applet` + فحص المتصفح الحي تمر بدون أخطاء.

---

## 6. ملخص الفوائد الفورية بعد اكتمال الخطة

| الميزة | قبل النظام | بعد نظام السبلاين الحي |
| --- | --- | --- |
| الرسم بـ `Pen` | محيط مغلق فقط أو خط مفتوح رفيع | محيط مغلق **أو** سبلاين حي متغير السماكة والزاوية |
| تعديل انحناءة الحرف | تعديل الحافتين الخارجية والداخلية يدوياً | تعديل الهيكل المركزي فقط وتتبعك الحافتان تلقائياً |
| تدرّج السماكة والتباين | غير متوفر إلا بالنحت اليدوي | نقاط سماكة حية على المسار (متماثلة وغير متماثلة + فرك القلم) |
| نظافة الخط المصدّر | يتطلب فحص تداخلات يدوي | تنظيف تقاطعات تلقائي + بيزييه نظيف + توافق 100% مع OTF/TTF |
| تجربة الأوزان (Light/Bold) | إعادة رسم الحروف | تعديل السماكة أو مضاعف الوزن الجماعي خلال ثوانٍ |
