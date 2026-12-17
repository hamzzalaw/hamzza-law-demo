# تطبيق أندرويد — HAMZZA LAW

## الحالة بصراحة

التطبيق **متجهّز كملفات جاهزة**، لكن **مفيش APK/AAB اتبني** هنا، لأن البيئة اللي شغال فيها البناء مفيهاش:

| المطلوب | الموجود | النتيجة |
| --- | --- | --- |
| Android SDK (build-tools + platform) | مش موجود (`ANDROID_HOME` فاضي، مفيش `sdkmanager` ولا `adb`) | مينفعش يتبني APK |
| Gradle | مش مثبّت | مينفعش يتبني |
| JDK 17 (AGP الحديث بيطلبه) | JDK 11 بس | مينفعش يتبني |

يعني اللي ناقص **أدوات بناء**، مش كود. الخطوات اللي تحت بتنتج APK وAAB على أي جهاز فيه الأدوات دي.

## الشكل اللي اخترناه: TWA (Trusted Web Activity)

التطبيق بيفتح نفس موقع `hamzza-demo.example.com` جوه شاشة كاملة، فمفيش نسخة تانية من الكود تتزامن مع الأصل:

- تسجيل الدخول: نفس الجلسة بكوكي الموقع (نفس الدومين) — مفيش توكن زيادة ولا شاشة دخول تانية.
- الإشعارات: Web Push الموجود بالفعل، ومربوط بالـ Service Worker.
- أي تحديث في الموقع بيوصل للمستخدم من غير ما ينزّل نسخة جديدة من المتجر.
- الملف اللي بيخلي أندرويد يفتح الرابط جوه التطبيق بدل المتصفح: `/.well-known/assetlinks.json` (جاهز في `apps/web/app/.well-known/assetlinks.json/route.ts` وبيقرا البصمة من `ANDROID_SHA256_FINGERPRINT`).

## الخطوات بالظبط

1. **جهّز الأدوات** (مرة واحدة، على جهاز المطوّر أو السيرفر):
   - JDK 17.
   - Android SDK command-line tools، وبعدها:
     `sdkmanager "platform-tools" "platforms;android-34" "build-tools;34.0.0"`
     `yes | sdkmanager --licenses`
2. **ولّد مفتاح التوقيع** (خليه في مكان آمن ومش في git):
   ```
   keytool -genkey -v -keystore android.keystore -alias hamzza \
     -keyalg RSA -keysize 2048 -validity 10000
   ```
3. **ابنِ المشروع** من جذر المستودع:
   ```
   npx @bubblewrap/cli init --manifest android/twa-manifest.json
   npx @bubblewrap/cli build
   ```
   الناتج: `app-release-signed.apk` و`app-release-bundle.aab`.
4. **بصمة المفتاح** اللي التطبيق والموقع لازم يتفقوا عليها:
   ```
   keytool -list -v -keystore android.keystore -alias hamzza | grep SHA256
   ```
   حطّها على السيرفر في `ANDROID_SHA256_FINGERPRINT` (نفس المتغير اللي `assetlinks.json` بيقراه)، وبعد كده:
   `curl -s https://hamzza-demo.example.com/.well-known/assetlinks.json` لازم يرجّع البصمة.
5. **الرفع على Google Play** — **مش دلوقتي**: ده محتاج حساب مطوّر مدفوع (٢٥ دولار مرة واحدة) وموافقة العميل. الملف `.aab` هو اللي بيترفع، مش الـAPK.

## اللي متجهّز في المستودع

- `android/twa-manifest.json` — إعدادات الحزمة (`com.hamzza.law`)، الأيقونات، الألوان، الاختصارات.
- `/.well-known/assetlinks.json` — مسار التحقق، بيرفض يرجع ملف ناقص لو البصمة مش مضبوطة.
- `CORS_ORIGINS` في الـAPI — أصل مسموح بيتحدد من البيئة (TWA بيفتح نفس الدومين فمش محتاجه، بس موجود لو الشكل اتغيّر).
- PWA كاملة على الموقع: `manifest.webmanifest` + أيقونات ١٩٢/٥١٢ + maskable + Service Worker + صفحة «مفيش اتصال» + Web Push.
  يعني **اللي يقدر يستخدمه النهارده على موبايله**: يفتح الموقع من Chrome ويختار «إضافة إلى الشاشة الرئيسية» — هيشتغل كتطبيق بشاشة كاملة، وبنفس الإشعارات.

## قبل النشر الحقيقي (مش جزء من البناء)

- دومين `hamzza-demo.example.com` شغال بـHTTPS (شرط أساسي لـTWA وللـPWA).
- `ANDROID_SHA256_FINGERPRINT` مضبوط على السيرفر.
- ملف المفتاح `android.keystore` محفوظ في نسخة احتياطية منفصلة — ضياعه معناه إنك مش هتقدر تحدّث التطبيق على المتجر تاني.
