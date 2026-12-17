import { apiSafe } from '@/lib/api';

export const dynamic = 'force-dynamic';

const STATUS_LABEL: Record<string, string> = {
  NEW: 'جديدة',
  IN_PROGRESS: 'قيد النظر',
  ADJOURNED: 'مؤجلة',
  AT_EXPERTS: 'عند الخبراء',
  RESERVED_FOR_JUDGMENT: 'محجوزة للحكم',
  SUSPENDED: 'موقوفة',
  STRUCK_OFF: 'مشطوبة',
  JUDGMENT_ISSUED: 'صدر حكم',
  APPEAL: 'استئناف',
  CASSATION: 'نقض',
  EXECUTION: 'تنفيذ',
  COMPLETED: 'منتهية',
  ARCHIVED: 'مؤرشفة',
};

export default async function PortalPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const data = await apiSafe<any>(`/portal/${token}`);

  if (!data) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-navy px-4">
        <div className="card card-pad max-w-md text-center">
          <h1 className="display text-2xl">الرابط مش متاح</h1>
          <p className="muted mt-2 text-sm">الرابط ده انتهت صلاحيته أو اتقفل. كلّم المكتب وهو يبعتلك رابط جديد.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-ivory px-4 py-6">
      <div className="mx-auto max-w-3xl space-y-4">
        <header className="card card-pad">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="kicker">HAMZZA LAW</div>
              <h1 className="display mt-1 text-2xl">{data.firm.nameAr}</h1>
              <p className="muted mt-1 text-sm">أهلاً {data.client.fullName} — دي متابعة قضاياك.</p>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/mark.png" alt="HAMZZA LAW" width={64} height={64} className="rounded-full" />
          </div>
        </header>

        {data.cases.length === 0 ? (
          <section className="card card-pad">
            <p className="muted text-sm">مفيش قضايا مسجلة على اسمك لحد دلوقتي.</p>
          </section>
        ) : (
          data.cases.map((c: any) => (
            <section key={c.id} className="card card-pad">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="h-title">قضية {c.number}</h2>
                  <p className="muted mt-0.5 text-sm">{c.subject}</p>
                </div>
                <span className="pill pill-gold">{STATUS_LABEL[c.status] ?? c.status}</span>
              </div>

              <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                <div>
                  <span className="muted">النوع: </span>
                  {c.category ?? '—'}
                </div>
                <div>
                  <span className="muted">الجلسة الجاية: </span>
                  {c.nextSession
                    ? `${new Date(c.nextSession.startsAt).toLocaleString('ar-EG')}${c.nextSession.location ? ` — ${c.nextSession.location}` : ''}`
                    : 'مفيش جلسة محددة'}
                </div>
              </div>

              <div className="mt-4">
                <div className="label">المستندات المتاحة لك</div>
                {c.documents.length === 0 ? (
                  <p className="muted mt-1 text-xs">مفيش مستندات مخصصة للعرض لحد دلوقتي.</p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {c.documents.map((d: any) => (
                      <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm" style={{ borderColor: 'var(--line)' }}>
                        <span className="font-semibold">{d.title}</span>
                        <span className="muted text-xs">{new Date(d.uploadedAt).toLocaleDateString('ar-EG')}</span>
                        <a href={`/api/portal/${token}/documents/${d.id}`} className="text-xs font-semibold text-gold">
                          تحميل
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          ))
        )}

        <p className="muted text-center text-[11px]">
          الرابط ده خاص بك — متبعتوش لحد. صلاحيته تنتهي {new Date(data.expiresAt).toLocaleDateString('ar-EG')}.
        </p>
      </div>
    </main>
  );
}
