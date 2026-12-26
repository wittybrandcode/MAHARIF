# خطة تحويل «محارف» إلى تطبيق سطح مكتب لويندوز (Tauri v2) مع نظام تحديث تلقائي موحّد

> **الهدف الاستراتيجي:** بناء تطبيق تصميم خطوط عربي **مفتوح المصدر** يعمل على **Windows (64-bit)** عبر **Tauri v2 (WebView2)**، مع الحفاظ على **مصدر كود واحد فقط** (نواة الويب الحالية في `src/` و`public/` + غلاف `src-tauri/` في نفس المستودع) ووصول التحديثات تلقائياً وبأمان لكل جهاز منصّب دون فقدان مشاريع المصممين.

---

## الثوابت المعمارية (لا تُغيّر بعد أول إصدار)

| الثابت | القيمة المعتمدة | السبب |
| --- | --- | --- |
| معرّف التطبيق (`identifier`) | `app.maharif.studio` | يربط به ويندوز مجلد بيانات `WebView2` وقاعدة `IndexedDB`؛ تغييره يُفقد المستخدم مشاريعه المحفوظة محلياً. |
| نوع مثبّت ويندوز | `NSIS (.exe)` بوضع `installMode: "currentUser"` | يُثبّت في `%LOCALAPPDATA%` دون صلاحيات أدمن (`UAC`)، ويضمن نجاح التحديث التلقائي الصامت على كل الأجهزة. |
| محرك العرض | `Microsoft Edge WebView2` (Chromium) | مدمج أصلاً في Windows 10/11 ومطابق تماماً لما يُختبر في المتصفح. |
| رابط فهرس التحديث الثابت | `https://github.com/<OWNER>/<REPO>/releases/latest/download/latest.json` | نقطة ثابتة لا تتغير؛ كل إصدار جديد على GitHub Releases يحدّثها تلقائياً. |
| توقيع التحديثات | `Ed25519` عبر `tauri-plugin-updater` | يمنع تثبيت أي حزمة تحديث غير موقّعة بالمفتاح السري المحفوظ في `GitHub Secrets`. |
| هيكل التطوير الموحّد | مستودع Git واحد (`src/` + `src-tauri/`) | 95% من التطبيق واحد لا يتكرر؛ `src-tauri` يقرأ مخرجات `dist/` التي يبنيها Vite مباشرة. |

---

## المرحلة 0 — الأساسات المنجزة بالفعل (جاهزة في الكود)

- [x] **استضافة جميع خطوط الواجهة محلياً (`public/fonts/`):** 5 عائلات خطوط عربية ولاتينية (`Cairo`, `Reem Kufi Fun`, `Noto Naskh Arabic`, `Plus Jakarta Sans`, `JetBrains Mono`) تعمل دون إنترنت وبصفر طلبات خارجية.
- [x] **توحيد حفظ وتصدير الملفات (`src/services/fileDownloadService.ts`):** تمرير كل عمليات تصدير `.otf/.ttf/.woff2/.mft/.ufo.zip/.svg/.json` عبر نقطة واحدة تحتوي منفذ حقن مباشر لنظام التشغيل (`registerNativeFileSaver`).
- [x] **توحيد المصطلحات العربية وبيانات الإصدار `v1.0.0`:** تثبيت مصطلحي `مرتكزات` و`تقارب` في كامل الاستوديو وإغلاق التراجعات عبر `architectureBoundaries.test.ts`.
- [x] **بوابة جودة تلقائية:** 578 اختبار وحدة + فحص `tsc --noEmit` + بناء `vite build` تعمل محلياً وفي السحابة.

---

## المرحلة 1 — طبقة التوافق المكتبي وواجهة التحديثات *(منجزة بالكامل)*

> **الهدف:** تجهيز التطبيق من الداخل ليعمل بسلاسة في المتصفح الآن، ويتحوّل تلقائياً إلى وضع سطح المكتب فور تشغيله داخل Tauri دون أي شروط عشوائية مبعثرة في الواجهة.

- [x] **1.1 إنشاء طبقة المحوّل الموحد `src/services/platformBridge.ts`:**
  - دالة كشف البيئة `isTauriDesktopRuntime()` (تفحص وجود `window.__TAURI_INTERNALS__`).
  - واجهة موحدة `StudioPlatformBridge` تغطي `saveFile` و`revealInExplorer` و`checkForDesktopUpdate` و`downloadAndInstallDesktopUpdate` و`relaunchDesktopApp` و`getRuntimeInfo`.
  - تفعيل تلقائي عبر `initPlatformBridge()` في `src/main.tsx` واختبارات وحدة كاملة في `src/services/platformBridge.test.ts`.
- [x] **1.2 خدمة إدارة التحديثات `src/services/desktopUpdaterService.ts`:**
  - فحص صامت في الخلفية بعد 4 ثوانٍ من فتح التطبيق (في بيئة Tauri فقط، ولا يرمي أخطاء عند عدم وجود إنترنت).
  - حالات منظمة (`idle`, `checking`, `available`, `downloading`, `readyToRestart`, `upToDate`, `webRuntime`, `error`) + حفظ تخطي الإصدار + حارس حفظ لقطة أمان تلقائية (`createSnapshot`) قبل التثبيت + اختبارات وحدة في `src/services/desktopUpdaterService.test.ts`.
- [x] **1.3 واجهة التحديثات داخل الاستوديو (بنفس التصميم الحاد `0px` Zero-Radius):**
  - شارة هادئة في `StudioStatusBar` تظهر فقط عند توفر إصدار جديد: `تحديث v1.x.y`.
  - نافذة تحديث كاملة `DesktopUpdateModal.tsx` تعرض الإصدار الحالي والجديد وملاحظات الإصدار وشريط التقدم وتنبيه التوقيع `Ed25519`.
  - زر يدوي `التحقق من التحديثات` وحالة التحديث داخل نافذة **حول محارف (`AboutReleaseModal`)**.
  - قسم `تحديثات تطبيق سطح المكتب` في **تفضيلات التطبيق (`PreferencesAdvancedSection`)** لتفعيل الفحص التلقائي واختيار القناة (`Stable` / `Beta`).
- [x] **1.4 حارس ترقية بيانات المشاريع بين الإصدارات (`schemaVersion`):**
  - التحقق من وجود `PROJECT_SCHEMA_VERSION = 3` مع `migrateProjectPayload()` في `src/domain/serialization.ts` والتقاط لقطة استرجاع تلقائية (`Pre-update backup`) قبل تثبيت أي تحديث مكتبي.

---

## المرحلة 2 — تهيئة غلاف Tauri v2 لويندوز *(منجزة بالكامل وجاهزة للبناء على ويندوز)*

> **الهدف:** إضافة مجلد `src-tauri/` بجانب المشروع الحالي دون كسر تشغيل المتصفح أو `npm run dev` نهائياً.

- [x] **2.1 تهيئة ملفات `src-tauri/` القياسية لـ Tauri v2:**
  - `src-tauri/tauri.conf.json`: معرّف ثابت `app.maharif.studio`، مثبّت `NSIS` بوضع `currentUser`، ربط امتداد `.mft`، إعدادات النافذة المكتبية (`1440×900` مع حد أدنى `1200×740`)، وإعداد `plugins.updater` برابط `https://github.com/wittybrandcode/MAHARIF/releases/latest/download/latest.json`.
  - `src-tauri/Cargo.toml` و`src-tauri/build.rs` مع إضافات Tauri v2 (`dialog`, `fs`, `process`, `updater`, `window-state`, `single-instance`).
  - `src-tauri/capabilities/default.json` بصلاحيات دقيقة ومحدودة.
  - `src-tauri/src/lib.rs` و`src-tauri/src/main.rs` بأوامر Rust الأصيلة (`maharif_save_file`, `maharif_reveal_in_explorer`, `maharif_check_update`, `maharif_install_update`).
- [x] **2.2 أصول أيقونات ويندوز:**
  - توليد `src-tauri/icons/{32x32.png, 128x128.png, 128x128@2x.png, icon.ico}` (أيقونة متعددة الدقات 16–256px) مباشرة من شعار محارف.
- [x] **2.3 سكربتات مساعدة في `package.json`:**
  - `"tauri:dev"`, `"tauri:build"`, و`"version:sync": "node scripts/sync-version.mjs"` (لتوحيد رقم الإصدار تلقائياً بين `package.json` و`src-tauri/tauri.conf.json` و`src-tauri/Cargo.toml` و`src/domain/welcomeScreenModel.ts` بأمر واحد).

---

## المرحلة 3 — تكامل سطح المكتب الأصيل لويندوز *(الخطوة القادمة بعد أول إصدار ناجح)*

> **الهدف:** استثمار قدرات Tauri/Rust لتقديم ميزات لا يستطيع المتصفح وحده تقديمها لمصممي الخطوط.

- [x] **3.1 الحفظ الأصيل عبر نافذة ويندوز (`Native File Saver`):** تم ربط `registerNativeFileSaver` بأمر `maharif_save_file` الأصيل داخل `src-tauri/src/lib.rs` وتجهيز `maharif_reveal_in_explorer`.
- [x] **3.2 ربط امتداد `.mft` بويندوز (File Association):** تم تسجيل امتداد `.mft` في `src-tauri/tauri.conf.json` (يتبقى تمرير مسار الملف المفتوح إلى واجهة React عبر حدث Tauri عند الإطلاق).
- [ ] **3.3 المزامنة الحية التلقائية لجسر Adobe Illustrator (File Watcher):**
  - إضافة أمر Rust صغير يراقب مجلد مزامنة Illustrator تلقائياً في الخلفية ويرسل حدثاً فورياً للواجهة عند حفظ ملف `.svg` من إليستريتور (دون الحاجة لإعادة اختيار المجلد في كل جلسة).
- [ ] **3.4 حماية الإغلاق الآمن (`onCloseRequested`):**
  - اعتراض إغلاق نافذة ويندوز إذا كانت هناك تعديلات غير محفوظة أو تصدير جارٍ، وتنفيذ الحفظ التلقائي قبل الإغلاق النظيف.

---

## المرحلة 4 — خط الإنتاج الآلي والنشر على GitHub *(ملفات الأتمتة منجزة — يتبقى توليد المفتاح على جهازك)*

> **الهدف:** تحويل عملية الإصدار إلى **خطوة واحدة آمنة ومؤتمتة 100%** دون بناء يدوي متكرر.

- [x] **4.1 ملف فحص الجودة المستمر `.github/workflows/ci.yml`:**
  - يعمل عند كل `push` أو `Pull Request` على `main` ويشغّل `npm ci` → `npm run lint` → `npm run test:unit` → `npm run build`.
- [x] **4.2 ملف البناء والنشر والتحديث لويندوز `.github/workflows/release-windows.yml`:**
  - يعمل تلقائياً عند دفع أي وسم `v*.*.*` أو يدوياً، يشغّل بوابة الجودة أولاً، ثم يبني مثبّت NSIS الموقّع وحزمة التحديث و`latest.json` على `windows-latest` وينشر مسودة Draft Release على GitHub Releases.
- [ ] **4.3 إعداد مفاتيح التوقيع (مرة واحدة فقط على جهازك):**
  ```bash
  npx @tauri-apps/cli@2 signer generate -w ~/.tauri/maharif.key
  ```
  - انسخ محتوى `.pub` إلى `src-tauri/tauri.conf.json` مكان `REPLACE_WITH_TAURI_SIGNER_PUBKEY`.
  - انسخ محتوى `.key` وكلمة السر إلى **GitHub Repository → Settings → Secrets and variables → Actions** تحت الاسمين `TAURI_SIGNING_PRIVATE_KEY` و`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
  - احتفظ بنسخة احتياطية آمنة من المفتاح السري خارج Git (لا يُرفع للمستودع أبداً!).

---

## المرحلة 5 — التحقق الميداني الشامل لرحلة التحديث (End-to-End Verification)

- [ ] **5.1 اختبار التنصيب النظيف (`v1.0.0`):**
  - تنصيب `MAHARIF_1.0.0_x64-setup.exe` على جهاز ويندوز نظيف دون صلاحيات أدمن.
  - إنشاء مشروع تجريبي برسم حرفين وضبط بروفايل مسبك وتفضيلات واجهة.
- [ ] **5.2 اختبار التحديث الحي (`v1.0.0` → `v1.0.1`):**
  - إطلاق وسم تجريبي `v1.0.1` عبر GitHub Actions ونشر الإصدار.
  - فتح النسخة `v1.0.0` المنصّبة والتأكد من:
    1. ظهور تنبيه التحديث تلقائياً في شريط الحالة دون تجميد للواجهة.
    2. نجاح التحميل والتحقق من التوقيع والتثبيت الصامت وإعادة التشغيل.
    3. بقاء المشروع التجريبي وبروفايل المسبك والتفضيلات سليمة 100% بعد التحديث.
- [ ] **5.3 اختبار العمل دون إنترنت (Offline Resilience):**
  - فصل الإنترنت تماماً وفتح «محارف»: يجب أن يقلع فوراً بخطوطه المحلية دون أي خطأ أو تعليق من خدمة التحديث.

---

## المرحلة 6 — الاحترافية والثقة لمشروع مفتوح المصدر على ويندوز

- [ ] **6.1 إزالة تحذير Windows SmartScreen مجاناً (SignPath Foundation):**
  - التقديم المجاني في [SignPath Foundation](https://signpath.org/) (مخصص للمشاريع المفتوحة المصدر برخصة Apache-2.0) للحصول على شهادة توقيع كود موثوقة لويندوز.
  - ربط خطوة توقيع `.exe` داخل `release-windows.yml` ليظهر المثبّت بتوقيع موثوق عند أول تحميل للمستخدمين الجدد.
- [ ] **6.2 قناة إصدارات تجريبية (`Beta Channel`):**
  - دعم إصدارات `v1.1.0-beta.1` بملف فهرس منفصل للمختبرين قبل دفعها للقناة المستقرة `Stable`.
- [ ] **6.3 توفير نسخة محمولة (`Portable`) وتوثيق التثبيت:**
  - إضافة قسم واضح في `README.ar.md` و`README.md` يشرح: التحميل لويندوز، آلية التحديث التلقائي، المساهمة المفتوحة المصدر، وبناء النسخة المكتبية محلياً.

---

## كيف نعمل على هذه الخطة جلسةً بعد جلسة؟

1. **ابدأ الآن بـ «المرحلة 1»** (يمكننا إنجازها كاملة واختبارها هنا في AI Studio فوراً): طبقة `platformBridge` + خدمة وواجهة التحديثات + سكربت توحيد الإصدار `version:sync` + حارس `schemaVersion`.
2. **في الخطوة التالية ننفذ «المرحلة 2 + المرحلة 4» معاً** هنا: توليد ملفات `src-tauri/` كاملة + ملفات `.github/workflows/ci.yml` و`release-windows.yml` جاهزة للعمل.
3. **على جهازك الويندوز وGitHub:** تربط المستودع، تولّد مفتاح `tauri signer` مرة واحدة، وتدفع أول وسم `v1.0.0` فتبدأ الماكينة بالعمل تلقائياً.
4. **بعد أول إصدار ناجح:** نضيف **«المرحلة 3»** (مراقب مجلد Illustrator التلقائي + فتح `.mft` بالنقر المزدوج) ثم **«المرحلة 6»** (توقيع SignPath المجاني).
