import Link from 'next/link';
import { redirect } from 'next/navigation';
import { api, apiSafe } from '@/lib/api';
import { d, dt, t, fullDate, ACTION_LABEL, PROCEDURE_LABEL } from '@/lib/format';
import { Empty, Flash } from '@/components/ui';
import { PushPrompt } from '@/components/PushPrompt';

export const dynamic = 'force-dynamic';

const BOOKMARKS: Array<{ key: string; label: string; href: string }> = [
  { key: 'today', label: 'جلسات اليوم', href: '/calendar' },
  { key: 'tomorrow', label: 'جلسات الغد', href: '/calendar' },
  { key: 'experts', label: 'قضايا الخبراء', href: '/bookmarks/experts' },
  { key: 'reserved', label: 'محجوزة للحكم', href: '/bookmarks/reserved' },
  { key: 'suspended', label: 'موقوفة', href: '/bookmarks/suspended' },
  { key: 'appeal', label: 'مواعيد طعون', href: '/bookmarks/appeal' },
  { key: 'needs-action', label: 'تحتاج إجراء', href: '/bookmarks/needs-action' },
  { key: 'missed', label: 'بدون نتيجة', href: '/bookmarks/missed' },
  { key: 'stale', label: 'لم تُحدَّث', href: '/bookmarks/stale' },
  { key: 'archive', label: 'الأرشيف', href: '/bookmarks/archive' },
];

function greeting(): string {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Africa/Cairo' }).format(new Date()),
  );
  return hour < 12 ? 'صباح الخير' : 'مساء الخير';
}

/** الاسم اللي بننادي بيه = أول كلمة من اسم المستخدم المسجّل دخوله (مفيش اسم مثبّت في الكود). */
function greetingName(fullNameAr?: string | null): string {
  const first = String(fullNameAr ?? '').trim().split(/\s+/)[0];
  return first || '';
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { ok, error } = await searchParams;
  // Anonymous visitor: send to the login page instead of throwing a 500.
  const data = await api<any>('/dashboard').catch((e: any) => {
    if (e?.status === 401) redirect('/login');
    throw e;
  });
  const [counts, me] = await Promise.all([
    apiSafe<Record<string, number>>('/bookmarks/counts'),
    apiSafe<{ fullNameAr?: string }>('/auth/me'),
  ]);
  const GREETING_NAME = greetingName(me?.fullNameAr);
  const c = data.counters;
  const bk = counts ?? {};
  const now = Date.now();
  const missed = data.alerts.missedSessions as any[];
  const critical = data.alerts.criticalDeadlines as any[];
  const experts = data.alerts.expertAppointments as any[];
  const todayRows = data.todaySessions as any[];

  return (
    <div className="space-y-5">
      <header>
        <div className="kicker">لوحة اليوم · {fullDate(new Date())}</div>
        <h1 className="display mt-2 text-[30px] leading-tight sm:text-[38px]">
          {greeting()}
          ، أستاذ {GREETING_NAME}
        </h1>
        <p className="muted mt-1.5">
          {c.todaySessions} جلسات النهاردة · {missed.length} جلسة بدون نتيجة · {critical.length} مواعيد قريبة
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/cases/new" className="btn-primary">
            + قضية جديدة
          </Link>
          <Link href="/clients/new" className="btn-ghost">
            + موكل جديد
          </Link>
          <Link href="/calendar" className="btn-ghost">
            الأجندة الكاملة
          </Link>
        </div>
      </header>

      <PushPrompt />
      <Flash ok={ok} error={error} />

      <div className="card strip">
        {[
          { label: 'قضية شغالة', value: c.activeCases, href: '/cases' },
          { label: 'جلسات النهاردة', value: c.todaySessions, href: '/calendar' },
          { label: 'مواعيد طعون', value: bk.appeal ?? 0, href: '/bookmarks/appeal' },
          { label: 'قضايا مشطوبة', value: c.struckOffCases ?? 0, href: '/bookmarks/appeal' },
        ].map((s) => (
          <Link key={s.label} href={s.href} className="stat transition hover:bg-[var(--soft)]">
            <b>{s.value}</b>
            <span>{s.label}</span>
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.65fr_1fr]">
        <section className="card overflow-hidden">
          <div className="flex items-start justify-between gap-3 border-b px-5 py-4" style={{ borderColor: 'var(--line)' }}>
            <div>
              <h2 className="h-title">خط النهار</h2>
              <p className="muted mt-0.5">جلسات اليوم بالترتيب الزمني، وكل جلسة تفتح قرارها في نفس المكان.</p>
            </div>
            <Link href="/calendar" className="text-sm font-semibold text-gold">
              الأجندة ←
            </Link>
          </div>
          {todayRows.length === 0 ? (
            <Empty>مفيش جلسات النهارده.</Empty>
          ) : (
            <div className="tl">
              {todayRows.map((s: any, i: number) => {
                const isNext = i === 0 || new Date(s.startsAt).getTime() >= now;
                return (
                  <div key={s.sessionId} className={`tl-row ${i === 0 ? 'next' : ''}`}>
                    <div className="tl-time">
                      {t(s.startsAt)}
                      <div className="mt-1 text-[10px] font-semibold" style={{ color: 'var(--muted)' }}>
                        {i === 0 ? 'الجاية' : `#${i + 1}`}
                      </div>
                    </div>
                    <div className="tl-body">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-bold">
                          قضية {s.caseNumber} <span style={{ color: 'var(--muted)' }}>— {s.client}</span>
                        </div>
                        {s.lawyer ? <span className="text-xs" style={{ color: 'var(--muted)' }}>{s.lawyer}</span> : null}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className="pill pill-gold">{s.category}</span>
                        {s.court ? <span className="pill">{s.court}</span> : null}
                        {s.circuit ? <span className="pill">{s.circuit}</span> : null}
                        {s.nextRequiredAction ? <span className="pill">المطلوب: {s.nextRequiredAction}</span> : null}
                      </div>
                      {s.latestAction ? (
                        <p className="mt-1.5 text-xs" style={{ color: 'var(--muted)' }}>
                          آخر إجراء: {s.latestAction}
                        </p>
                      ) : null}
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <Link href={`/cases/${s.caseId}#session-${s.sessionId}`} className="btn-gold">
                          سجّل قرار الجلسة
                        </Link>
                        <Link href={`/cases/${s.caseId}`} className="btn-ghost">
                          ملف القضية
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="space-y-4">
          <section className="card overflow-hidden">
            <div className="border-b px-5 py-4" style={{ borderColor: 'var(--line)' }}>
              <h2 className="h-title">مواعيد الطعون</h2>
              <p className="muted mt-0.5">مشروع المكتب: مواعيد المحكمة واتخاذ الإجراءات المعتمدة عليها.</p>
            </div>
            {critical.length === 0 ? (
              <Empty>مفيش مواعيد قريبة.</Empty>
            ) : (
              <ul>
                {critical.slice(0, 5).map((x: any) => (
                  <li key={x.deadlineId} className="flex items-start justify-between gap-2 border-b px-5 py-3 last:border-0" style={{ borderColor: 'var(--line)' }}>
                    <div>
                      <div className="text-sm font-semibold">
                        {PROCEDURE_LABEL[x.procedureKey] ?? x.procedureKey} — قضية {x.caseNumber}
                      </div>
                      <div className="text-xs" style={{ color: 'var(--muted)' }}>
                        {x.client} · ينتهي {d(x.endDate)}
                        {x.reviewStatus !== 'APPROVED' ? ' · ميعاد محسوب لم يُعتمد' : ''}
                      </div>
                    </div>
                    <span className={`pill ${x.daysRemaining <= 7 ? 'pill-red' : ''}`}>{x.daysRemaining} يوم</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card overflow-hidden">
            <div className="border-b px-5 py-4" style={{ borderColor: 'var(--line)' }}>
              <h2 className="h-title">متأخرات</h2>
              <p className="muted mt-0.5">جلسات فاتت من غير تسجيل نتيجة — الأسرع للتصحيح.</p>
            </div>
            {missed.length === 0 ? (
              <Empty>مفيش متأخرات.</Empty>
            ) : (
              <ul>
                {missed.slice(0, 4).map((s: any) => (
                  <li key={s.sessionId} className="flex items-center justify-between gap-2 border-b px-5 py-3 last:border-0" style={{ borderColor: 'var(--line)' }}>
                    <div className="text-sm">
                      قضية {s.caseNumber} <span className="text-xs" style={{ color: 'var(--muted)' }}>— {d(s.startsAt)}</span>
                    </div>
                    <Link href={`/cases/${s.caseId}#session-${s.sessionId}`} className="text-xs font-bold text-gold">
                      سجّل
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <section>
        <div className="kicker">الأقسام</div>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {BOOKMARKS.map((b) => (
            <Link key={b.key} href={b.href} className="card px-3 py-2.5 transition hover:brightness-105">
              <div className="text-xl font-extrabold">{bk[b.key] ?? 0}</div>
              <div className="text-[11.5px]" style={{ color: 'var(--muted)' }}>
                {b.label}
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="card overflow-hidden">
        <div className="border-b px-5 py-4" style={{ borderColor: 'var(--line)' }}>
          <h2 className="h-title">الجلسات القادمة</h2>
          <p className="muted mt-0.5">مقسّمة على المدى الزمني، من بكرة لحد ٣٠ يوم.</p>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['بكرة', data.upcoming.tomorrow],
            ['خلال ٣ أيام', data.upcoming.next3Days],
            ['خلال أسبوع', data.upcoming.next7Days],
            ['خلال ٣٠ يوم', data.upcoming.next30Days],
          ].map(([label, rows]: any) => (
            <div key={label}>
              <div className="mb-1.5 text-xs font-bold" style={{ color: 'var(--gold-ink)' }}>
                {label} ({rows.length})
              </div>
              {rows.length === 0 ? (
                <div className="text-xs" style={{ color: 'var(--muted)' }}>
                  —
                </div>
              ) : (
                <ul className="space-y-1.5">
                  {rows.slice(0, 4).map((s: any) => (
                    <li key={s.sessionId} className="text-xs">
                      <Link href={`/cases/${s.caseId}`} className="font-semibold hover:underline">
                        {s.caseNumber}
                      </Link>{' '}
                      <span style={{ color: 'var(--muted)' }}>{s.client}</span>
                      <div style={{ color: 'var(--muted)' }}>{dt(s.startsAt)}</div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card overflow-hidden">
          <div className="border-b px-5 py-4" style={{ borderColor: 'var(--line)' }}>
            <h2 className="h-title">توزيع القضايا</h2>
            <p className="muted mt-0.5">عدد القضايا على كل نوع من أنواع القضايا في المكتب.</p>
          </div>
          <ul className="space-y-2.5 p-5">
            {c.byCategory.map((row: any) => {
              const max = Math.max(...c.byCategory.map((r: any) => r.count), 1);
              return (
                <li key={row.categoryId}>
                  <div className="flex justify-between text-xs">
                    <span>{row.name}</span>
                    <span className="font-bold">{row.count}</span>
                  </div>
                  <div className="mt-1 h-2 rounded-full" style={{ background: 'var(--soft)' }}>
                    <div className="h-2 rounded-full" style={{ width: `${(row.count / max) * 100}%`, background: 'var(--gold)' }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="card overflow-hidden">
          <div className="border-b px-5 py-4" style={{ borderColor: 'var(--line)' }}>
            <h2 className="h-title">النشاط الأخير</h2>
            <p className="muted mt-0.5">كل تغيير مسجّل في سجل التدقيق مع صاحبه ووقته.</p>
          </div>
          <ul className="p-5">
            {data.recentActivity.map((a: any) => (
              <li key={a.id} className="flex items-center justify-between gap-2 border-b py-2 text-sm last:border-0" style={{ borderColor: 'var(--line)' }}>
                <span>
                  {ACTION_LABEL[a.action] ?? a.action}{' '}
                  <span className="text-xs" style={{ color: 'var(--muted)' }}>
                    — {a.actor}
                  </span>
                </span>
                <span className="text-xs" style={{ color: 'var(--muted)' }}>
                  {dt(a.at)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {experts.length > 0 && (
        <section className="card overflow-hidden">
          <div className="border-b px-5 py-4" style={{ borderColor: 'var(--line)' }}>
            <h2 className="h-title">مواعيد الخبراء</h2>
            <p className="muted mt-0.5">جلسات الخبراء في الأسبوعين الجايين.</p>
          </div>
          <ul className="p-5">
            {experts.map((x: any) => (
              <li key={x.id} className="flex items-center justify-between gap-2 border-b py-2 text-sm last:border-0" style={{ borderColor: 'var(--line)' }}>
                <span>
                  قضية {x.caseNumber} — {x.office ?? 'خبير'}
                </span>
                <span className="text-xs" style={{ color: 'var(--muted)' }}>
                  {dt(x.appointmentAt)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
