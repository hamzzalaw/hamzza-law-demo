/**
 * Digital Asset Links لتطبيق أندرويد (TWA).
 * البصمة بتتقرأ من متغير بيئة ANDROID_SHA256_FINGERPRINT — مش مكتوبة في الكود.
 * من غير بصمة، المسار بيرجع 404 صريح بدل ملف ناقص يضحك على حد.
 */
export const dynamic = 'force-dynamic';

export async function GET() {
  const fingerprint = (process.env.ANDROID_SHA256_FINGERPRINT ?? '').trim();
  if (!fingerprint) {
    return new Response(JSON.stringify({ ok: false, reason: 'ANDROID_SHA256_FINGERPRINT غير مضبوط على السيرفر' }), {
      status: 404,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
  return new Response(
    JSON.stringify([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: 'com.admin.app',
          sha256_cert_fingerprints: [fingerprint],
        },
      },
    ]),
    { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' } },
  );
}
