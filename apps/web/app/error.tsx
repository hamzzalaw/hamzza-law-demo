'use client';

import Link from 'next/link';

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="display text-[26px]">{offline ? 'مفيش اتصال بالإنترنت' : 'حصلت مشكلة في تحميل الصفحة'}</h1>
      <p className="muted">
        {offline
          ? 'الصفحة دي محتاجة نت. لما الاتصال يرجع، حدّث الصفحة وهتلاقي كل حاجة زي ما هي.'
          : 'السيرفر مش متاح دلوقتي. بياناتك محفوظة ومفيش حاجة اتلغت.'}
      </p>
      <div className="flex gap-2">
        <button type="button" onClick={() => reset()} className="btn-gold">
          جرّب تاني
        </button>
        <Link href="/offline" className="btn-ghost">
          صفحة الأوفلاين
        </Link>
      </div>
    </div>
  );
}
