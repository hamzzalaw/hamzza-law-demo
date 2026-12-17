import Link from 'next/link';
import { api, apiSafe } from '@/lib/api';
import { d, STATUS_LABEL, DECISION_LABEL, todayKey, t } from '@/lib/format';
import { Empty, Section } from '@/components/ui';

export const dynamic = 'force-dynamic';

function Bar({ value, max }: { value: number; max: number }) {
  return (
    <div className="mt-1 h-1.5 rounded bg-slate-100">
      <div className="h-1.5 rounded bg-gold" style={{ width: `${max ? (value / max) * 100 : 0}%` }} />
    </div>
  );
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const sp = await searchParams;
  const to = sp.to ?? todayKey();
  const from = sp.from ?? new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const data = await api<any>(`/reports/summary?from=${from}&to=${to}`);
  const roll = await apiSafe<any>(`/reports/hearing-roll?date=${to}`);
  const money = await apiSafe<any>(`/reports/financial?from=${from}&to=${to}`);
  const perf = await apiSafe<any>(`/reports/lawyers?from=${from}&to=${to}`);
  const maxCat = Math.max(...data.cases.byCategory.map((x: any) => x.count), 1);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy">التقارير</h1>
          <p className="muted">الفترة من {d(from)} إلى {d(to)} — كل الأرقام من قاعدة البيانات مباشرة.</p>
        </div>
        <div className="flex gap-2">
          <Link href={`/reports/roll?date=${to}`} className="btn-primary">رول جلسات اليوم</Link>
          <a href={`/api/reports/pdf?from=${from}&to=${to}`} className="btn-gold">تصدير PDF</a>
          <a href={`/api/reports/xls?from=${from}&to=${to}`} className="btn-ghost">تصدير Excel</a>
          <a href={`/api/reports/csv?from=${from}&to=${to}`} className="btn-ghost">تصدير CSV</a>
        </div>
      </div>

      <form method="get" className="card card-pad flex flex-wrap items-end gap-2">
        <label className="block"><span className="label">من</span><input type="date" name="from" defaultValue={from} className="input" /></label>
        <label className="block"><span className="label">إلى</span><input type="date" name="to" defaultValue={to} className="input" /></label>
        <button className="btn-primary" type="submit">تحديث</button>
      </form>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <div className="card card-pad"><div className="muted">إجمالي القضايا</div><div className="text-2xl font-bold text-navy">{data.cases.total}</div></div>
        <div className="card card-pad"><div className="muted">جلسات الفترة</div><div className="text-2xl font-bold text-gold">{data.sessions.total}</div></div>
        <div className="card card-pad"><div className="muted">أُرشفت في الفترة</div><div className="text-2xl font-bold text-slate-600">{data.cases.archivedInRange}</div></div>
        <div className="card card-pad"><div className="muted">مهام مكتملة</div><div className="text-2xl font-bold text-ok">{data.tasks.completed}</div></div>
        <div className="card card-pad"><div className="muted">مهام متأخرة</div><div className="text-2xl font-bold text-danger">{data.tasks.overdue}</div></div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="توزيع القضايا على الأنواع">
          <ul className="space-y-2 text-sm">
            {data.cases.byCategory.map((r: any) => (
              <li key={r.name}><div className="flex justify-between text-xs"><span>{r.name}</span><span className="font-bold">{r.count}</span></div><Bar value={r.count} max={maxCat} /></li>
            ))}
          </ul>
        </Section>
        <Section title="توزيع القضايا على المحاكم">
          <ul className="space-y-2 text-sm">
            {data.cases.byCourt.map((r: any) => (
              <li key={r.name}><div className="flex justify-between text-xs"><span>{r.name}</span><span className="font-bold">{r.count}</span></div><Bar value={r.count} max={Math.max(...data.cases.byCourt.map((x: any) => x.count), 1)} /></li>
            ))}
          </ul>
        </Section>
        <Section title="الحالات">
          <ul className="grid grid-cols-2 gap-2 text-sm">
            {data.cases.byStatus.map((r: any) => (
              <li key={r.status} className="flex justify-between rounded border border-slate-100 px-2 py-1"><span>{STATUS_LABEL[r.status] ?? r.status}</span><span className="font-bold">{r.count}</span></li>
            ))}
          </ul>
        </Section>
        <Section title="إنتاجية المحامين">
          <ul className="space-y-2 text-sm">
            {data.cases.byLawyer.map((r: any) => (
              <li key={r.name} className="flex justify-between border-b border-slate-100 pb-1"><span>{r.name}</span><span className="font-bold">{r.count}</span></li>
            ))}
          </ul>
        </Section>
      </div>

      <Section title="قرارات الجلسات في الفترة">
        {data.sessions.byDecision.length === 0 ? <Empty>مفيش جلسات في الفترة دي.</Empty> : (
          <ul className="grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
            {data.sessions.byDecision.map((r: any) => (
              <li key={r.key} className="flex justify-between rounded border border-slate-100 px-2 py-1"><span>{DECISION_LABEL[r.key] ?? STATUS_LABEL[r.key] ?? r.key}</span><span className="font-bold">{r.count}</span></li>
            ))}
          </ul>
        )}
      </Section>

      {roll?.rows?.length ? (
        <Section title={`جلسات ${d(to)} (${roll.count})`} action={<Link className="text-sm text-gold" href={`/reports/roll?date=${to}`}>نسخة للطباعة ←</Link>}>
          <ul className="space-y-1 text-sm">
            {roll.rows.map((r: any, i: number) => (
              <li key={i} className="flex justify-between border-b border-slate-100 pb-1">
                <span>{r.caseNumber} — {r.client}</span>
                <span className="text-xs text-slate-500">{t(r.time)} · {r.court ?? '—'}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {money ? (
        <Section title="التقرير المالي" action={<span className="muted text-xs">{`من ${money.range.from} إلى ${money.range.to} — من البنود والدفعات المسجلة`}</span>}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'أتعاب مستحقة', value: money.totals.fees },
              { label: 'محصّل في الفترة', value: money.totals.paid },
              { label: 'متأخر (لسه)', value: money.totals.outstanding },
              { label: 'مصاريف', value: money.totals.expenses },
            ].map((card) => (
              <div key={card.label} className="rounded-xl border p-3" style={{ borderColor: 'var(--line)' }}>
                <div className="muted text-xs">{card.label}</div>
                <div className="mt-1 text-xl font-bold">{Number(card.value).toLocaleString('ar-EG')} ج.م</div>
              </div>
            ))}
          </div>

          {money.byCase.length > 0 ? (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="muted text-xs">
                    <th className="py-1 text-right">القضية</th>
                    <th className="py-1 text-left">أتعاب</th>
                    <th className="py-1 text-left">مدفوع</th>
                    <th className="py-1 text-left">متأخر</th>
                    <th className="py-1 text-left">مصاريف</th>
                  </tr>
                </thead>
                <tbody>
                  {money.byCase.map((r: any) => (
                    <tr key={r.label} className="border-t" style={{ borderColor: 'var(--line)' }}>
                      <td className="py-1.5 font-semibold">{r.label}</td>
                      <td className="py-1.5 text-left">{Number(r.money.fees).toLocaleString('ar-EG')}</td>
                      <td className="py-1.5 text-left">{Number(r.money.paid).toLocaleString('ar-EG')}</td>
                      <td className="py-1.5 text-left">{Number(r.money.outstanding).toLocaleString('ar-EG')}</td>
                      <td className="py-1.5 text-left">{Number(r.money.expenses).toLocaleString('ar-EG')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted mt-3 text-sm">مفيش بنود مالية مسجلة في الفترة دي.</p>
          )}
        </Section>
      ) : null}

      {perf ? (
        <Section title="أداء المحامين" action={<span className="muted text-xs">قضايا وجلسات وحضور وقرارات ومهام — من السجلات نفسها</span>}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="muted text-xs">
                  <th className="py-1 text-right">المحامي</th>
                  <th className="py-1 text-left">قضايا</th>
                  <th className="py-1 text-left">جلسات</th>
                  <th className="py-1 text-left">حضر</th>
                  <th className="py-1 text-left">أناب</th>
                  <th className="py-1 text-left">غاب</th>
                  <th className="py-1 text-left">قرارات</th>
                  <th className="py-1 text-left">مهام متأخرة</th>
                  <th className="py-1 text-left">مواعيد فاتت</th>
                </tr>
              </thead>
              <tbody>
                {perf.lawyers.map((l: any) => (
                  <tr key={l.id} className="border-t" style={{ borderColor: 'var(--line)' }}>
                    <td className="py-1.5 font-semibold">{l.name}</td>
                    <td className="py-1.5 text-left">{l.cases}</td>
                    <td className="py-1.5 text-left">{l.sessions}</td>
                    <td className="py-1.5 text-left">{l.attended}</td>
                    <td className="py-1.5 text-left">{l.delegated}</td>
                    <td className="py-1.5 text-left">{l.absent}</td>
                    <td className="py-1.5 text-left">{l.decisions}</td>
                    <td className="py-1.5 text-left">{l.tasksOverdue}</td>
                    <td className="py-1.5 text-left">{l.deadlinesMissed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      ) : null}
    </div>
  );
}
