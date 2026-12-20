# خارطة طريق التفكيك المنهجي وفصل المهام — محارف
(`MAHARIF Systematic Modularization, Separation of Concerns & Bundle Polish Roadmap`)

> **الغاية من الوثيقة:** خطة هندسية منظّمة على **5 طلقات متدرجة (`5 Waves`)** لمعالجة جميع الملاحظات المكتشفة في التدقيق الشامل الأخير، مع التركيز الأساسي على **التفكيك المنهجي للملفات الكبيرة (>750 سطراً)** وتطبيق مبدأ **فصل المسؤوليات الصارم (`Separation of Concerns`)** بين البيانات، والخوارزميات النقية، ومنسّقات الحالة/الأحداث، وطبقات العرض — مع خفض حجم الحزم وترحيل الألوان إلى المتغيرات الدلالية وتشديد حارس الميزانية الآلي دون أي كسر وظيفي أو بصري.

---

## 1. خريطة الاختناقات الفعلية المقاسة في المشروع

| المحور | القياس الحالي في الشيفرة | الهدف الهندسي بعد الخارطة |
| :--- | :--- | :--- |
| **الملفات فوق `1,000` سطر** | **`16` ملفاً** (`10` في `src/domain/` + `6` في `src/components/workspace/`) أعلاها `vectorBooleanOps.ts` (`1,872` سطراً) و`dragSessionHandlers.ts` (`1,374` سطراً) | **0 ملفات خوارزميات أو واجهة فوق `650` سطراً** (باستثناء جداول البيانات الصرفة المعزولة) |
| **الملفات المكدّسة بالـ Hooks (`God Orchestrators`)** | `BuildExportView.tsx` (**879 سطراً / 58 hook**) و`useWorkspaceInteraction.tsx` (**889 سطراً / 54 hook**) و`InspectorComponentsSection.tsx` (**1,078 سطراً / 25 hook**) | تقسيم كل منسّق إلى وحدات مهام مستقلة (`≤ 15 hook` و`≤ 350` سطراً للمنسّق الرئيسي) |
| **حجم الحزم (`Code Splitting`)** | `GlyphWorkspaceView` (**622 kB** / `129 kB gzip`) + `vendor-icons` (**496 kB** / `112 kB gzip`) | خفض `GlyphWorkspaceView` إلى **`< 380 kB`** عبر التحميل الكسول للوحات المفتش الثقيلة وتدقيق استيراد الأيقونات |
| **انضباط متغيرات التصميم (`Design Tokens`)** | `4,122` لوناً سداسياً مباشراً في `src/components/` مقابل `45` استخداماً لـ `var(--*)` رغم جاهزية `@theme` في `src/index.css` | ترحيل الألوان الأساسية المتكررة (`#8CC63F`, `#8E95A2`, `#7C8596`, `#14171D`, `#1A1E26`, `#DCE0E8`) إلى أصناف `@theme` الدلالية |
| **حارس حجم الملفات (`File-Size Ratchet`)** | سقف مرن يسمح بوجود `44` ملفاً فوق `750` سطراً | تشديد تدريجي (Ratchet) في `src/domain/architectureBoundaries.test.ts` بعد كل طلقة لمنع عودة التضخم نهائياً |

---

## 2. ميثاق التفكيك وفصل المهام (`Separation of Concerns Charter`)

1. **فصل الطبقات الأربع بوضوح داخل كل نظام:**
   * **البيانات والقوالب الثابتة (`data / presets`)** ← ملفات بيانات نقية خالية من المنطق.
   * **الخوارزميات الهندسية واللغوية النقية (`domain/*`)** ← دوال حتمية بلا React وبلا آثار جانبية، مغطاة باختبارات `node:test`.
   * **منسّقات التفاعل والحالة (`hooks/*` و`state/*`)** ← إدارة الجلسة، المؤشر، التراجع، وربط الأوامر فقط.
   * **طبقات العرض الصرفة (`components/*`)** ← عرض فقط بدون حسابات هندسية ثقيلة أو منطق عمل متشابك.
2. **الحفاظ على التوافق الخلفي (`Barrel Facade Pattern`):** كل ملف رئيسي يُفكّك يُبقي على ملف واجهة صغير (`re-export facade`) أو يستبدل الاستيرادات بنظافة دون كسر أي اختبار قائم من الـ `522+` اختباراً.
3. **صفر تراجع بصري أو معماري:** احترام قاعدة الحواف الحادة **`0px`** (`Zero-Radius Guard`)، ونقاء المجال (`Domain Purity`)، وتكافؤ `EN/AR` في كل طلقة.
4. **بوابة قبول إلزامية لكل طلقة:** اختبارات الوحدة كاملة + `compile_applet` + `lint_applet` + تحقق Chromium حي (EN/AR، `0` أخطاء) + تشديد سقف الحجم في `architectureBoundaries.test.ts`.

---

## 3. ملخص الطلقات الخمس (`5-Wave Roadmap Overview`)

| الطلقة | العنوان | النطاق المستهدف | المخاطرة | بوابة التحقق |
| :---: | :--- | :--- | :---: | :--- |
| **الطلقة 1** | **تفكيك محركات المتجهات والمنحنيات (`Vector & Bezier Core Split`)** | `vectorBooleanOps.ts` (1,872)، `nodeEditingOps.ts` (1,571)، `liveSpineEngine.ts` (1,468)، `spineTerminals.ts` (1,073)، `pathGeometry.ts` (1,077)، `canvasObjectSelection.ts` (1,277) | متوسطة | كامل اختبارات المتجهات والمنحنيات + `compile`/`lint` + Ratchet للـ `domain/vector` |
| **الطلقة 2** | **تفكيك محركات العربية والمشاريع الجاهزة (`Arabic & Sample Engines Split`)** | `starterSampleProject.ts` (1,671)، `arabicSmartTools.ts` (1,623)، `arabicShapingEngine.ts` (1,179)، `componentResolver.ts` (1,043)، `arabicOrnamentTemplates.ts` (908) | منخفضة–متوسطة | اختبارات التشكيل العربي والـ 18 جذراً والمكونات + `compile`/`lint` |
| **الطلقة 3** | **تفكيك محرك تفاعل لوحة الرسم (`Workspace Interaction & Drag Split`)** | `dragSessionHandlers.ts` (1,374)، `useWorkspaceInteraction.tsx` (889 / 54 hooks)، `useWorkspaceKeyboardShortcuts.ts` (940)، `useNodeBezierEditor.ts` (828)، `CanvasFloatingToolHud.tsx` (1,209) | متوسطة–عالية | اختبارات السحب والاختصارات + Chromium حي للرسم والتحريك والـ Undo/Redo EN/AR |
| **الطلقة 4** | **تفكيك لوحات المفتش وبناء التصدير وتخفيف الحزم (`Inspector, Build & Bundle Split`)** | `InspectorLayersTab.tsx` (1,289)، `InspectorComponentsSection.tsx` (1,078 / 25 hooks)، `LiveSpineInspectorSection.tsx` (1,013)، `CanvasNodesAndHandlesLayer.tsx` (1,009)، `BuildExportView.tsx` (879 / 58 hooks) + التحميل الكسول للوحات المفتش وتدقيق `vendor-icons` | متوسطة | هبوط `GlyphWorkspaceView` تحت `380 kB` + `compile`/`lint` + Chromium EN/AR |
| **الطلقة 5** | **ترحيل الألوان الدلالية وتفكيك الباقي وإحكام الحارس النهائي (`Tokens, Remaining Splits & Final Ratchet`)** | `PreviewFontProofSection.tsx` (960)، `KerningStageCanvas.tsx` (935)، `localFontCompiler.ts` (921)، `binarySmokeAudit.ts` (921) + ترحيل الألوان السداسية المتكررة إلى `@theme` + تشديد حارس `architectureBoundaries.test.ts` | منخفضة | `0` ملفات منطق فوق `650` سطراً + فحص كامل `npm run test:unit` + Chromium EN/AR |

---

## 4. التفصيل التنفيذي لكل طلقة

---

### الطلقة 1 — تفكيك محركات المتجهات والمنحنيات (`Vector & Bezier Core Split`)
**الغاية:** تحويل أضخم 6 ملفات هندسية تحت `src/domain/` إلى وحدات خوارزمية متخصصة وسهلة الفحص والصيانة دون أي تغيير في دقة الحسابات.

#### 1.1 `src/domain/vector/vectorBooleanOps.ts` (1,872 سطراً ← 5 وحدات)
* `boolean/segmentIntersections.ts`: حساب تقاطعات المنحنيات التكعيبية والخطية وتقسيم المقاطع.
* `boolean/planarGraphBuilder.ts`: بناء الرسم البياني المستوي (`Half-Edge / Planar Graph`) وتنظيف المقاطع المتطابقة.
* `boolean/windingParitySolver.ts`: حساب عدد الالتفاف (`Winding Number`) وقواعد `Union / Subtract / Intersect / Exclude`.
* `boolean/contourReconstruction.ts`: إعادة تجميع المسارات المغلقة وتنعيم الزوايا وإزالة الحلقات المتلاشية.
* `vectorBooleanOps.ts` (`≤ 150` سطراً): واجهة التنسيق العامة (`Facade`) التي تصدّر نفس الدوال الحالية تماماً.

#### 1.2 `src/domain/nodeTool/nodeEditingOps.ts` (1,571 سطراً ← 4 وحدات)
* `nodeEditingSelectionOps.ts`: عمليات التحديد، الإزاحة، والمحاذاة الجماعية للنقاط.
* `nodeEditingTopologyOps.ts`: إدراج/حذف النقاط، قطع المقاطع (`Knife / Split`)، الدمج والوصل (`Join / Break`).
* `nodeEditingHandleOps.ts`: تحويل نوع النقطة (`Corner / Smooth / Symmetric`) وسحب المقابض والانعكاس.
* `nodeEditingOps.ts` (`≤ 120` سطراً): واجهة تجميع وتصدير موحّدة.

#### 1.3 `src/domain/vector/liveSpineEngine.ts` (1,468) + `spineTerminals.ts` (1,073)
* `liveSpine/spineWidthProfile.ts`: تقييم ملف السماكة (`Width Profile Stops`) والتدرج غير الخطي.
* `liveSpine/spineQalamKinematics.ts`: حساب زاوية القصبة والتباين الخطي العربي.
* `liveSpine/spineOutlineExpander.ts`: توسعة السبين الحي إلى مسار مغلق جاهز للعرض والتصدير.
* تقسيم `spineTerminals.ts` إلى: `terminals/tarwisSerifTerminal.ts`، `terminals/chiselKufiTerminal.ts`، و`terminals/softInkTerminal.ts`.

#### 1.4 `src/domain/pathGeometry.ts` (1,077) + `canvasObjectSelection.ts` (1,277)
* فصل `pathGeometry.ts` إلى: `pathBoundsAndSampling.ts`، `pathTransforms.ts`، و`pathHitTesting.ts`.
* فصل `canvasObjectSelection.ts` إلى: `selectionHitTest.ts`، `selectionBoxTransform.ts`، و`selectionAlignmentOps.ts`.

#### ✅ معايير قبول الطلقة 1
- [x] كل وحدة جديدة تحت `src/domain/vector/` و`src/domain/nodeTool/` و`src/domain/pathGeometry/` لا تتجاوز `450` سطراً، وواجهات التجميع الست `≤ 120` سطراً.
- [x] بقاء نقاء المجال (`Domain Purity`) `100%` ونجاح كامل `npm run test:unit` (`522/522`) + `compile_applet` + `lint_applet`.
- [x] تشديد سقف الميزانية لهذه الملفات داخل `src/domain/architectureBoundaries.test.ts` (خفض سقف المجال إلى `1700` + سقف `120` للواجهات + سقف `450` لجميع وحدات الطلقة 1).

---

### الطلقة 2 — تفكيك محركات العربية والمشاريع الجاهزة (`Arabic & Sample Engines Split`)
**الغاية:** فصل **البيانات العربية والقوالب** عن **منطق الخوارزميات** في المحركات اللغوية والخطية.

#### 2.1 `src/domain/starterSampleProject.ts` (1,671 سطراً)
* فصل تعريفات المحارف الابتدائية إلى مجلد بيانات خالص `src/domain/starterSample/`:
  * `starterAlefBehGroup.ts`، `starterJeemSeenGroup.ts`، `starterSadAinGroup.ts`، `starterLamYehMarksGroup.ts`.
  * إبقاء `starterSampleProject.ts` (`≤ 220` سطراً) كمنشئ مشروع نظيف يجمع المجموعات فقط.

#### 2.2 `src/domain/arabicSmartTools.ts` (1,623 سطراً / 29 تصديراً)
* فصل المهام الأربع المستقلة إلى مجلد `src/domain/arabicSmart/`:
  * `rootFamilyMap.ts`: خريطة الجذور العربية الـ 18 وعلاقات الأشقاء.
  * `siblingDotGenerator.ts`: توليد الأشقاء وإسقاط النقاط الذكي (`1/2/3` نقاط + `Hamza` + `Madda`).
  * `opticalSidebearingBalancer.ts`: الموازنة البصرية للهوامش الجانبية تلقائياً.
  * `smartSlotDiagnostics.ts`: فحص الاكتمال واقتراح الجذر التالي.

#### 2.3 `src/domain/arabicShapingEngine.ts` (1,179) + `componentResolver.ts` (1,043) + `arabicOrnamentTemplates.ts` (908)
* `arabicShapingEngine.ts` ← فصل جدول قواعد الوصل (`arabicJoiningTable.ts`)، محرك الكشيدة (`kashidaInsertionEngine.ts`)، ومحرك المعاينة السريعة (`previewShapingPipeline.ts`).
* `componentResolver.ts` ← فصل حل التسلسل الهرمي والتحويلات (`componentTransformSolver.ts`) عن فحص الدورات وتحديث الهوامش المرتبطة (`componentDependencyGraph.ts`).
* `arabicOrnamentTemplates.ts` ← فصل بيانات المسارات الهندسية للزخارف عن منطق الإدراج والتحجيم.

#### ✅ معايير قبول الطلقة 2
- [x] فصل تام بين ملفات البيانات/القوالب وملفات الخوارزميات في كل محرك عربي (`starterSample/`, `arabicSmart/`, `arabicShaping/`, `glyphComponents/`, `arabicOrnaments/`) مع واجهات تجميع `≤ 40` سطراً ووحدات `≤ 412` سطراً.
- [x] اجتياز جميع اختبارات التشكيل العربي والـ 18 جذراً والمكونات (`522/522`) + `compile_applet` + `lint_applet` + تشديد سقف `domainBudget` إلى `1000` داخل `architectureBoundaries.test.ts`.

---

### الطلقة 3 — تفكيك محرك تفاعل لوحة الرسم (`Workspace Interaction & Drag Split`)
**الغاية:** تفكيك أعقد طبقة تفاعلية في الاستوديو (`54 hook` + `1,374` سطراً في جلسات السحب) إلى معالجات أدوات مستقلة يسهل اختبارها وصيانتها.

#### 3.1 `src/components/workspace/hooks/dragSessionHandlers.ts` (1,374 سطراً ← 5 معالجات مستقلة)
* `dragHandlers/handleObjectTransformDrag.ts` (تحريك، تحجيم، تدوير الكائنات).
* `dragHandlers/handleNodeBezierDrag.ts` (تحريك نقاط بيزييه والمقابض والمقطع).
* `dragHandlers/handleLiveSpineDrag.ts` (تحريك نقاط السبين الحي ومقابض السماكة).
* `dragHandlers/handleGuidesMetricsDrag.ts` (تحريك المرشدات، نقاط الإرساء، وخط عرض التقدم `Advance`).
* `dragHandlers/handleMarqueeAndKnifeDrag.ts` (مربع التحديد وأداة السكين والقياس).
* إبقاء `dragSessionHandlers.ts` (`≤ 180` سطراً) كموجّه خفيف (`Dispatcher`) يوزّع حسب `drag.kind`.

#### 3.2 `src/components/workspace/useWorkspaceInteraction.tsx` (889 سطراً / 54 hook)
* تفكيك الـ hooks المتشابكة إلى 4 خطافات محدّدة المهمة:
  * `useWorkspaceViewportControls.ts` (التكبير، التحريك `Pan`، ملاءمة الشاشة، وتحويل الإحداثيات).
  * `useWorkspaceDrawingTools.ts` (القلم، الفرشاة، الأشكال الهندسية، السبين الحي).
  * `useWorkspaceSelectionAndGuides.ts` (التحديد، الالتقاط، والمرشدات).
  * إبقاء `useWorkspaceInteraction.tsx` (`≤ 260` سطراً) كمنسّق يربط هذه الخطافات باللوحة فقط.

#### 3.3 `useWorkspaceKeyboardShortcuts.ts` (940) + `useNodeBezierEditor.ts` (828) + `CanvasFloatingToolHud.tsx` (1,209)
* تقسيم الاختصارات إلى خريطة بيانات اختصارات نقية (`workspaceShortcutMap.ts`) + مستمع أحداث نظيف.
* تقسيم `CanvasFloatingToolHud.tsx` إلى شرائط أدوات سياقية صغيرة حسب الأداة النشطة (`SelectHudBar`, `NodeHudBar`, `SpineHudBar`, `AnchorHudBar`).

#### ✅ معايير قبول الطلقة 3
- [x] هبوط `useWorkspaceInteraction.tsx` تحت `300` سطراً (`249` سطراً) وتقسيم `dragSessionHandlers.ts` (`19` سطراً) إلى معالجات أدوات مستقلة لا يتجاوز كل منها `300` سطراً (`197`–`298` سطراً)، مع تفكيك `useNodeBezierEditor.ts` و`useWorkspaceKeyboardShortcuts.ts` (`65` سطراً) و`CanvasFloatingToolHud.tsx` (`296` سطراً) وتشديد `architectureBoundaries.test.ts`.
- [x] اختبار Chromium حي شامل للوحة الرسم (سحب، تكبير، أدوات، اختصارات، تراجع) باللغتين EN/AR مع `Errors: 0, Warnings: 0` ونجاح `522/522` اختبار وحدة + `compile_applet` + `lint_applet`.

---

### الطلقة 4 — تفكيك لوحات المفتش وبناء التصدير وتخفيف الحزم (`Inspector, Build & Bundle Split`)
**الغاية:** حل تضخم المكوّنات البصرية (`58 hook` في `BuildExportView`) وخفض حجم حزمة `GlyphWorkspaceView` (`622 kB`) و`vendor-icons` (`496 kB`).

#### 4.1 تفكيك `src/components/BuildExportView.tsx` (879 سطراً / 58 hook)
* استخراج خطاف `useBuildExportController.ts` يجمع حالة الفحص، المحرك الخارجي، ومعاينة HarfBuzz.
* استخراج خطاف `useBuildValidationPanelState.ts` لإدارة التصفية، الإعدادات الصارمة، والإصلاح التلقائي.
* تحويل `BuildExportView.tsx` (`≤ 260` سطراً) إلى مكوّن تنسيق وتخطيط نقي فقط.

#### 4.2 تفكيك لوحات المفتش الثقيلة تحت `src/components/workspace/inspector/`
* `InspectorLayersTab.tsx` (1,289) ← فصل `LayerTreeList.tsx` + `LayerOrderBooleanBar.tsx` + `LayerPropertiesCard.tsx`.
* `InspectorComponentsSection.tsx` (1,078 / 25 hooks) ← فصل `ComponentLinkPickerModal.tsx` + `ComponentTransformControls.tsx` + `SmartDotShortcutsCard.tsx`.
* `LiveSpineInspectorSection.tsx` (1,013) ← فصل `SpineQalamControls.tsx` + `SpineWidthProfileEditor.tsx` + `SpineTerminalPresetsBar.tsx`.
* `CanvasNodesAndHandlesLayer.tsx` (1,009) ← فصل `BezierHandlesOverlay.tsx` + `ContourNodeMarkers.tsx` + `DirectionArrowMarkers.tsx`.

#### 4.3 تحسين حجم الحزم (`Bundle & Chunk Optimization`)
* تحميل تبويبات المفتش الثانوية (`Layers`, `Components`, `Guides`) كسولاً باستخدام `lazyWithRetry` مع هيكل `StudioSkeleton` حاد الحواف.
* تدقيق استيرادات `@phosphor-icons/react` والتحقق من `vite.config.ts` لتقليل `vendor-icons` إن أمكن، وخفض `GlyphWorkspaceView` إلى **`< 380 kB`**.

#### ✅ معايير قبول الطلقة 4
- [x] `BuildExportView.tsx` تحت `300` سطراً و`≤ 15 hook` (`240` سطراً و`4 hooks` فقط + استخراج `useBuildExportController.ts` و`useBuildValidationPanelState.ts` و`WeightFamilyGeneratorCard.tsx` و`buildExportTypes.ts`).
- [x] هبوط حزمة `GlyphWorkspaceView` من `615 kB` إلى **`224.49 kB`** (`46.28 kB gzip`) عبر التحميل الكسول لتبويبات المفتش الثانوية (`InspectorLayersTab`, `InspectorAnchorsTab`, `InspectorGuidesSnapTab`) وقسم `LiveSpineInspectorSection` باستخدام `lazyWithRetry` + فصل حزم `workspace-canvas-layers` و`workspace-interaction`.
- [x] تفكيك `InspectorLayersTab.tsx` (`248` سطراً + `layersTab/*`)، و`InspectorComponentsSection.tsx` (`368` سطراً + `componentsSection/*`)، و`LiveSpineInspectorSection.tsx` (`282` سطراً + `liveSpineSection/*`)، و`CanvasNodesAndHandlesLayer.tsx` (`458` سطراً + `nodesLayer/*`) وتشديد `architectureBoundaries.test.ts` مع اجتياز `522/522` اختبار وحدة + `compile_applet` + `lint_applet` + تحقق Chromium EN/AR (`Errors: 0, Warnings: 0`).

---

### الطلقة 5 — ترحيل الألوان الدلالية، تفكيك الباقي، وإحكام الحارس النهائي (`Tokens, Remaining Splits & Final Ratchet`)
**الغاية:** إغلاق ما تبقى من الملاحظات المعمارية والتصميمية وتثبيت جودة الكود بحارس آلي صارم طويل الأمد.

#### 5.1 تفكيك آخر 4 ملفات ثقيلة فوق `900` سطر
* `PreviewFontProofSection.tsx` (960) ← فصل `ProofVariableAxisControls.tsx` + `ProofFontMetaHeader.tsx`.
* `KerningStageCanvas.tsx` (935) ← فصل `KerningPairSvgStage.tsx` + `KerningControlsBar.tsx`.
* `localFontCompiler.ts` (921) ← فصل `compilerOutlinePreparer.ts` + `compilerTableAssembler.ts`.
* `binarySmokeAudit.ts` (921) ← فصل `smokeSfntTableChecks.ts` + `smokeHarfBuzzChecks.ts`.

#### 5.2 الترحيل المنهجي للألوان السداسية إلى متغيرات `@theme` الدلالية
* تحويل الألوان السداسية الأكثر تكراراً داخل `src/components/` إلى أصناف Tailwind الدلالية المعرّفة في `src/index.css`:
  * `#8CC63F` → `accent-primary` | `#0F1115` → `surface-canvas` | `#14171D` → `surface-base` | `#1A1E26` → `surface-panel` | `#212630` → `surface-elevated` | `#111419` → `surface-input` | `#ECEFF4` → `text-primary` | `#A8B0BE` → `text-secondary` | `#7C8596` → `text-muted` | `#38BDF8` → `status-info` | `#F59E0B` → `status-warn` | `#F87171` → `status-danger`.
* توحيد الدرجات المتقاربة الثانوية (`#8E95A2`، `#9AA2B1`) بدقة دون أي تغيير بصري في هوية الاستوديو الفحمية والليمونية.

#### 5.3 إحكام حارس الحدود المعمارية النهائي (`architectureBoundaries.test.ts`)
* تشديد ميزانية حجم الملفات لمنع أي ملف منطق أو واجهة جديد من تجاوز **`650` سطراً** (مع استثناء صريح وموثّق لملفات البيانات/الجداول الصرفة فقط).
* إضافة فحص يمنع استخدام `React.lazy(` مباشرةً في `src/components/` و`src/App.tsx` ويلزم الجميع بـ `lazyWithRetry(` لمنع أخطاء `Failed to fetch dynamically imported module` للأبد.

#### ✅ معايير قبول الطلقة 5
- [x] تفكيك جميع الملفات المستهدفة فوق `900` سطر + تصفير `legacyUiCaps` بالكامل (`localFontCompiler.ts` ← `216` سطراً + `compiler/* ≤ 393`، `binarySmokeAudit.ts` ← `9` أسطر + `smoke* ≤ 340`، `PreviewFontProofSection.tsx` ← `261` سطراً + `proofSection/* ≤ 359`، `KerningStageCanvas.tsx` ← `343` سطراً + `stage/* ≤ 432`، `WorkspaceContextualTools.tsx` ← `245` سطراً + `contextualTools/* ≤ 344`)، وخفض سقف `uiStateHookBudget` إلى `875` مع `0` استثناءات قديمة.
- [x] خفض الألوان السداسية الخام في `src/components/` بنسبة **`80.7%`** (من `4,123` إلى **`796`** عبر استبدال `3,327` لوناً في `140` ملفاً بمتغيرات `@theme` الدلالية في `src/index.css`) مع تثبيت سقف دائم `≤ 950` في اختبارات الحدود المعمارية.
- [x] إضافة حارس `lazyWithRetry` (يمنع `React.lazy(` و`lazy(` المباشرة في `src/components/` و`src/App.tsx`) وحارس سقف الألوان السداسية وتشديد ميزانية الحجم في `architectureBoundaries.test.ts`.
- [x] اجتياز كامل **`524/524`** اختبار وحدة (`npm run test:unit`) + `compile_applet` + `lint_applet` (`tsc --noEmit`) + فحص Chromium الشامل EN/AR (`Errors: 0, Warnings: 0`، `dir="rtl"`، `0` استدارة، `0` overflow).

---

## 5. جدول متابعة التنفيذ (`Execution Tracker`)

| الطلقة | الحالة | تاريخ البدء | تاريخ الإكمال | نتيجة التحقق | ملاحظات |
| :---: | :---: | :---: | :---: | :---: | :--- |
| **الطلقة 1** | ✅ مكتملة | 2026-12-20 | 2026-12-20 | `522/522` unit + `build`/`lint` `0` + Chromium EN/AR `0` | تفكيك 6 محركات متجهات ومنحنيات (`vectorBooleanOps`, `nodeEditingOps`, `liveSpineEngine`, `spineTerminals`, `pathGeometry`, `canvasObjectSelection`) إلى وحدات `≤ 450` سطراً + تشديد `architectureBoundaries.test.ts` |
| **الطلقة 2** | ✅ مكتملة | 2026-12-20 | 2026-12-20 | `522/522` unit + `build`/`lint` `0` + Chromium EN/AR `0` | تفكيك 5 محركات عربية ومشاريع جاهزة (`starterSampleProject`, `arabicSmartTools`, `arabicShapingEngine`, `componentResolver`, `arabicOrnamentTemplates`) إلى وحدات `≤ 450` سطراً + خفض سقف `domainBudget` إلى `1000` |
| **الطلقة 3** | ✅ مكتملة | 2026-12-20 | 2026-12-20 | `522/522` unit + `build`/`lint` `0` + Chromium EN/AR `0` | تفكيك تفاعل لوحة الرسم والسحب (`dragSessionHandlers` ← `19` سطراً + `dragHandlers/* ≤ 298`، `useWorkspaceInteraction` ← `249` سطراً، `useWorkspaceKeyboardShortcuts` ← `65` سطراً + `shortcuts/*`، `useNodeBezierEditor`، `CanvasFloatingToolHud` ← `296` سطراً + `hud/*`) + تشديد حارس `architectureBoundaries.test.ts` |
| **الطلقة 4** | ✅ مكتملة | 2026-12-20 | 2026-12-20 | `522/522` unit + `build`/`lint` `0` + Chromium EN/AR `0` | تفكيك `BuildExportView` (`240` سطراً / `4 hooks`)، `InspectorLayersTab` (`248` سطراً)، `InspectorComponentsSection` (`368` سطراً)، `LiveSpineInspectorSection` (`282` سطراً)، `CanvasNodesAndHandlesLayer` (`458` سطراً) + هبوط حزمة `GlyphWorkspaceView` إلى **`224.49 kB`** (`46.28 kB gzip`) + تشديد `architectureBoundaries.test.ts` |
| **الطلقة 5** | ✅ مكتملة | 2026-12-20 | 2026-12-20 | `524/524` unit + `build`/`lint` `0` + Chromium EN/AR `0` | تفكيك `localFontCompiler` (`216` سطراً)، `binarySmokeAudit` (`9` أسطر)، `PreviewFontProofSection` (`261` سطراً)، `KerningStageCanvas` (`343` سطراً)، و`WorkspaceContextualTools` (`245` سطراً) + ترحيل `3,327` لوناً إلى `@theme` (`-80.7%`) + حراس `lazyWithRetry` والألوان وتصفير `legacyUiCaps` |

---

## 6. الحالة النهائية

اكتملت جميع الطلقات الخمس (1 ← 5) بنجاح كامل وتم تثبيت الحراس المعماريين في `src/domain/architectureBoundaries.test.ts` (`Domain Purity`، `Unified Preview`، `EN/AR i18n Parity`، `Zero-Radius 0px`، `lazyWithRetry`، سقف الألوان السداسية `≤ 950`، وميزانيات حجم الملفات دون أي استثناءات قديمة).

