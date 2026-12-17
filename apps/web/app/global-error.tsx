'use client';

import { useEffect } from 'react';

/**
 * شاشة الخطأ العامة: لو الصفحة اتحمّلت والسيرفر مش متاح (نت مقطوع أو السيرفر واقع)
 * بيظهر ده بدل شاشة الخطأ الإنجليزية.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (offline) {
      // نحاول نروح لصفحة الأوفلاين المخزّنة
      window.location.replace('/offline');
    }
  }, []);

  return (
    <html lang="ar" dir="rtl">
      <body style={{ margin: 0, fontFamily: "'Segoe UI', Tahoma, sans-serif", background: '#F7F4EC', color: '#12233B' }}>
        <div style={{ display: 'flex', minHeight: '100vh', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }}>
          <div style={{ maxWidth: 420 }}>
            <h1 style={{ fontSize: 24, margin: '0 0 8px' }}>حصلت مشكلة في تحميل الصفحة</h1>
            <p style={{ color: '#7C8797', fontSize: 14, lineHeight: 1.8 }}>
              يا إما النت اتقطع، يا إما السيرفر مش متاح دلوقتي. بياناتك محفوظة ومفيش حاجة اتلغت.
            </p>
            <button
              type="button"
              onClick={() => reset()}
              style={{ marginTop: 14, background: '#0B1F3A', color: '#fff', border: 0, padding: '10px 18px', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
            >
              جرّب تاني
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
