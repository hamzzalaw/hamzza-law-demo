import Link from 'next/link';
import { api } from '@/lib/api';
import { fullDate, t, todayKey } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function HearingRollPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const sp = await searchParams;
  const date = sp.date ?? todayKey();
  const roll = await api<any>(`/reports/hearing-roll?date=${date}`);

  return (
    <div className="mx-auto max-w-4xl bg-white p-6 print:p-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={`/reports?to=${date}`} className="btn-ghost">رجوع للتقارير</Link>
        <form method="get" className="flex items-end gap-2">
          <input type="date" name="date" defaultValue={date} className="input" />
          <button className="btn-primary" type="submit">عرض</button>
        </form>
        <span className="text-xs text-slate-400">للطباعة: Ctrl/Cmd + P — التنسيق مضبوط على A4</span>
      </div>

      <header className="mb-4 border-b-2 border-navy pb-3 text-center">
        <div className="text-xs tracking-[0.3em] text-gold">HAMZZA LAW</div>
        <h1 className="mt-1 text-xl font-bold text-navy">رول جلسات المكتب</h1>
        <p className="text-sm text-slate-600">{fullDate(date)}</p>
      </header>

      <table className="w-full border-collapse text-[11px]">
        <thead>
          <tr className="bg-slate-100 text-right">
            <th className="border border-slate-300 p-1">الوقت</th>
            <th className="border border-slate-300 p-1">الموكل</th>
            <th className="border border-slate-300 p-1">رقم القضية</th>
            <th className="border border-slate-300 p-1">النوع</th>
            <th className="border border-slate-300 p-1">المحكمة / الدائرة</th>
            <th className="border border-slate-300 p-1">القاعة</th>
            <th className="border border-slate-300 p-1">المحامي</th>
            <th className="border border-slate-300 p-1">المطلوب</th>
            <th className="border border-slate-300 p-1 w-16">توقيع</th>
          </tr>
        </thead>
        <tbody>
          {roll.rows.length === 0 ? (
            <tr><td colSpan={9} className="border border-slate-300 p-4 text-center text-slate-500">لا توجد جلسات في هذا اليوم.</td></tr>
          ) : (
            roll.rows.map((r: any, i: number) => (
              <tr key={i} className="align-top">
                <td className="border border-slate-300 p-1 whitespace-nowrap font-semibold">{t(r.time)}</td>
                <td className="border border-slate-300 p-1">{r.client}</td>
                <td className="border border-slate-300 p-1 whitespace-nowrap">{r.caseNumber}</td>
                <td className="border border-slate-300 p-1">{r.category}</td>
                <td className="border border-slate-300 p-1">{r.court ?? '—'}{r.circuit ? ` / ${r.circuit}` : ''}</td>
                <td className="border border-slate-300 p-1">{r.courtroom ?? '—'}</td>
                <td className="border border-slate-300 p-1">{r.lawyer ?? '—'}</td>
                <td className="border border-slate-300 p-1">{r.preparation ?? '—'}</td>
                <td className="border border-slate-300 p-1" />
              </tr>
            ))
          )}
        </tbody>
      </table>

      <footer className="mt-4 flex justify-between text-[10px] text-slate-500">
        <span>عدد الجلسات: {roll.count}</span>
        <span>طُبع من HAMZZA LAW — نسخة داخلية</span>
      </footer>
    </div>
  );
}
