import Link from 'next/link';
import { api } from '@/lib/api';
import { dt, t, monthKey, todayKey, STATUS_LABEL } from '@/lib/format';
import { Empty, Flash, Section } from '@/components/ui';

export const dynamic = 'force-dynamic';

const EVENT_LABEL: Record<string, string> = {
  COURT_SESSION: 'جلسة محكمة',
  EXPERT_SESSION: 'جلسة خبرة',
  JUDGMENT_ANNOUNCEMENT: 'نطق بالحكم',
  CLIENT_APPOINTMENT: 'موعد موكل',
  FILING_DEADLINE: 'ميعاد طعن',
  TASK_DEADLINE: 'موعد مهمة',
  OTHER: 'موعد آخر',
};

const EVENT_COLOR: Record<string, string> = {
  COURT_SESSION: 'bg-navy text-white',
  EXPERT_SESSION: 'bg-indigo-700 text-white',
  JUDGMENT_ANNOUNCEMENT: 'bg-purple-700 text-white',
  FILING_DEADLINE: 'bg-orange-700 text-white',
  CLIENT_APPOINTMENT: 'bg-teal-700 text-white',
  TASK_DEADLINE: 'bg-slate-600 text-white',
  OTHER: 'bg-gold text-white',
};

function monthBounds(month: string) {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  return { y, m, days, firstDow };
}

function dayKey(y: number, m: number, day: number) {
  return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ month?: string; caseId?: string; ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const month = sp.month ?? monthKey();
  const { y, m, days, firstDow } = monthBounds(month);
  const from = dayKey(y, m, 1);
  const to = dayKey(y, m, days);

  const qs = new URLSearchParams({ from, to });
  if (sp.caseId) qs.set('caseId', sp.caseId);
  const events = await api<any[]>(`/calendar?${qs.toString()}`);

  const byDay = new Map<string, any[]>();
  for (const e of events) {
    const key = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(e.startsAt));
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key)!.push(e);
  }

  const prevMonth = new Date(Date.UTC(y, m - 2, 1));
  const nextMonth = new Date(Date.UTC(y, m, 1));
  const fmtMonth = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  const monthLabel = new Intl.DateTimeFormat('ar-EG', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)));

  const offset = (firstDow + 1) % 7;
  const cells: Array<string | null> = [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => dayKey(y, m, i + 1))];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy">الأجندة المركزية</h1>
          <p className="muted">كل المواعيد بتتقرأ من نفس سجلات الجلسات والمواعيد القانونية — مفيش نسخة تانية للبيانات.</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/calendar?month=${fmtMonth(prevMonth)}`} className="btn-ghost">السابق</Link>
          <span className="font-semibold">{monthLabel}</span>
          <Link href={`/calendar?month=${fmtMonth(nextMonth)}`} className="btn-ghost">التالي</Link>
          <Link href="/calendar" className="btn-primary">الشهر الحالي</Link>
        </div>
      </div>

      <Flash ok={sp.ok} error={sp.error} />
      {sp.caseId ? <div className="rounded-lg bg-slate-100 px-3 py-2 text-sm">عرض أجندة قضية واحدة فقط. <Link className="text-gold" href="/calendar">إلغاء الفلتر</Link></div> : null}

      <div className="card overflow-x-auto">
        <div className="min-w-[720px]">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-semibold text-slate-500">
            {['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'].map((d) => (
              <div key={d} className="py-2">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {cells.map((key, i) => {
              const list = key ? byDay.get(key) ?? [] : [];
              const isToday = key === todayKey();
              return (
                <div key={i} className={`min-h-[110px] border-b border-l border-slate-100 p-1 ${isToday ? 'bg-amber-50/60' : ''}`}>
                  {key ? (
                    <>
                      <div className={`mb-1 text-xs font-bold ${isToday ? 'text-gold' : 'text-slate-400'}`}>{Number(key.slice(-2))}</div>
                      {list.slice(0, 3).map((e) => (
                        <Link key={e.id} href={e.caseId ? `/cases/${e.caseId}` : '/calendar'} className={`mb-1 block truncate rounded px-1 py-0.5 text-[10px] ${EVENT_COLOR[e.type] ?? 'bg-slate-500 text-white'}`}>
                          {t(e.startsAt)} {e.caseNumber ?? EVENT_LABEL[e.type]}
                        </Link>
                      ))}
                      {list.length > 3 ? <div className="text-[10px] text-slate-400">+{list.length - 3}</div> : null}
                    </>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <Section title={`مواعيد ${monthLabel} (${events.length})`}>
        {events.length === 0 ? <Empty>مفيش مواعيد في الشهر ده.</Empty> : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr><th>التاريخ</th><th>النوع</th><th>الموكل</th><th>القضية</th><th>المحكمة / الدائرة</th><th>المحامي</th><th>الحالة</th></tr>
              </thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap font-semibold">{dt(e.startsAt)}</td>
                    <td className="whitespace-nowrap">{EVENT_LABEL[e.type] ?? e.type}</td>
                    <td>{e.clients?.join('، ') ?? '—'}</td>
                    <td className="whitespace-nowrap">{e.caseId ? <Link href={`/cases/${e.caseId}`} className="font-semibold text-navy hover:text-gold">{e.caseNumber}</Link> : '—'}</td>
                    <td>{e.court ?? '—'}{e.circuit ? <span className="block text-xs text-slate-400">{e.circuit}</span> : null}</td>
                    <td>{e.lawyer ?? '—'}</td>
                    <td className="text-xs">{e.caseStatus ? STATUS_LABEL[e.caseStatus] ?? e.caseStatus : e.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}
