import { apiSafe } from '@/lib/api';

export const dynamic = 'force-dynamic';

export default async function AboutPage() {
  const [me, branches] = await Promise.all([apiSafe<any>('/auth/me'), apiSafe<any[]>('/reference/branches')]);

  return (
    <div className="space-y-5">
      <header>
        <div className="kicker">عن المكتب</div>
        <h1 className="display mt-2 text-[30px] sm:text-[38px]">{me?.firmNameAr ?? 'المكتب'}</h1>
        <p className="muted mt-1.5">محامي عمال وتوظيف — {me?.jobTitle ?? 'المحامي بالنقض'}.</p>
      </header>

      <section className="card card-pad">
        <h2 className="h-title">الفروع</h2>
        <p className="muted mt-0.5">كل فرع بعنوانه وتليفونه، وتقدر تحدد فرع القضية أو الجلسة.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {(branches ?? []).map((b: any) => (
            <div key={b.id} className="rounded-xl border p-4" style={{ borderColor: 'var(--line)' }}>
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold">{b.name}</div>
                {b.isMain ? <span className="pill pill-gold">الفرع الرئيسي</span> : null}
              </div>
              {b.address ? <div className="muted mt-1 text-xs">{b.address}</div> : null}
              {b.phone ? (
                <a
                  href={'tel:' + b.phone}
                  dir="ltr"
                  className="mt-2 inline-flex items-center gap-1 text-sm font-bold underline underline-offset-4"
                  style={{ color: 'var(--gold-ink)' }}
                >
                  {b.phone}
                </a>
              ) : null}
            </div>
          ))}
          {(branches ?? []).length === 0 ? <p className="muted text-sm">مفيش فروع مسجّلة.</p> : null}
        </div>
      </section>

      <section className="card card-pad">
        <h2 className="h-title">عن المكتب</h2>
        <p className="muted mt-1 leading-7">
          مكتب متخصص في قضايا العمال والتوظيف، والتعامل مع كل درجات التقاضي حتى النقض. الشغل هنا مبني على متابعة
          المواعيد والجلسات والمستندات في مكان واحد، وكل إجراء مسجّل باسم صاحبه ووقته.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border p-4" style={{ borderColor: 'var(--line)' }}>
            <div className="text-sm font-bold">ساعات العمل</div>
            <div className="muted mt-1 text-xs">السبت – الخميس · ١٠ ص – ٦ م</div>
          </div>
          <div className="rounded-xl border p-4" style={{ borderColor: 'var(--line)' }}>
            <div className="text-sm font-bold">للتواصل</div>
            <div className="muted mt-1 text-xs">من أرقام الفروع فوق، أو من بيانات الموكل جوه النظام.</div>
          </div>
        </div>
      </section>
    </div>
  );
}
