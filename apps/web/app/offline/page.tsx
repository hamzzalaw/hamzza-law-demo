import Link from 'next/link';

export const metadata = { title: 'مفيش اتصال — HAMZZA LAW' };

export default function OfflinePage() {
  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center gap-3 p-6 text-center">
      <div className="display text-[30px]">مفيش اتصال بالإنترنت</div>
      <p className="muted">
        الصفحة دي محتاجة نت. لما الاتصال يرجع، حدّث الصفحة وهتلاقي كل حاجة زي ما هي — مفيش حاجة اتلغت أو اتضاعت.
      </p>
      <Link href="/" className="btn-gold mt-2">
        جرّب تاني
      </Link>
      <p className="mt-4 text-[11px]" style={{ color: 'var(--muted)' }}>
        HAMZZA LAW — مكتب النيل للمحاماة
      </p>
    </div>
  );
}
