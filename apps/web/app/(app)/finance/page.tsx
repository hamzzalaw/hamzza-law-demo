import Link from 'next/link';
import { apiSafe } from '@/lib/api';
import { Flash, StatCard } from '@/components/ui';
import { createFeeAction, addPaymentAction } from '../../actions';

export const dynamic = 'force-dynamic';

const KIND_LABEL: Record<string, string> = { FEE: 'أتعاب', EXPENSE: 'مصروف' };
const STATUS_LABEL: Record<string, string> = { PENDING: 'مستحق', PARTIAL: 'مدفوع جزئيًا', PAID: 'مدفوع', CANCELLED: 'ملغي' };
const METHOD_LABEL: Record<string, string> = { CASH: 'نقدي', BANK: 'بنك', TRANSFER: 'تحويل', CHEQUE: 'شيك' };
const money = (n: number) => new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2 }).format(n ?? 0);

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; kind?: string }> }) {
  const { ok, error, kind } = await searchParams;
  const [fees, summary, cases, clients, me] = await Promise.all([
    apiSafe<any[]>(`/finance/fees${kind ? `?kind=${kind}` : ''}`),
    apiSafe<any>('/finance/summary'),
    apiSafe<any>('/cases?pageSize=100'),
    apiSafe<any[]>('/clients'),
    apiSafe<any>('/auth/me'),
  ]);
  const canWrite = (me?.permissions ?? []).includes('financial:write');
  const caseRows = cases?.rows ?? [];

  return (
    <div className="space-y-5">
      <header>
        <div className="kicker">المالية</div>
        <h1 className="display mt-2 text-[28px] sm:text-[34px]">الأتعاب والمصاريف</h1>
        <p className="muted mt-1">كل بند مربوط بقضية أو موكل، وكل دفعة ليها رقم إيصال بيتطبع.</p>
      </header>

      <Flash ok={ok} error={error} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="أتعاب" value={money(summary?.totals?.fees ?? 0)} hint="إجمالي البنود" tone="navy" />
        <StatCard label="محصّل" value={money(summary?.totals?.collected ?? 0)} hint="دفعات مسجلة" tone="ok" />
        <StatCard label="متأخر" value={money(summary?.totals?.overdue ?? 0)} hint="فات موعده" tone="danger" />
        <StatCard label="متبقي" value={money(summary?.totals?.outstanding ?? 0)} hint="لسه متحصّلش" tone="warn" />
      </div>

      <div className="flex flex-wrap gap-2 text-sm">
        <Link href="/finance" className="rounded-lg px-3 py-1.5 font-semibold" style={!kind ? { background: 'var(--navy)', color: '#fff' } : { border: '1px solid var(--line)' }}>الكل</Link>
        <Link href="/finance?kind=FEE" className="rounded-lg px-3 py-1.5 font-semibold" style={kind === 'FEE' ? { background: 'var(--navy)', color: '#fff' } : { border: '1px solid var(--line)' }}>أتعاب</Link>
        <Link href="/finance?kind=EXPENSE" className="rounded-lg px-3 py-1.5 font-semibold" style={kind === 'EXPENSE' ? { background: 'var(--navy)', color: '#fff' } : { border: '1px solid var(--line)' }}>مصاريف</Link>
      </div>

      {canWrite ? (
        <section className="card card-pad">
          <h2 className="h-title">بند جديد</h2>
          <form action={createFeeAction} className="mt-3 grid gap-3 sm:grid-cols-3">
            <label className="block"><span className="label">النوع</span>
              <select name="kind" className="input" defaultValue="FEE"><option value="FEE">أتعاب</option><option value="EXPENSE">مصروف</option></select>
            </label>
            <label className="block sm:col-span-2"><span className="label">البيان</span><input name="title" required className="input" placeholder="أتعاب المرافعة — الدائرة الأولى" /></label>
            <label className="block"><span className="label">المبلغ (جنيه)</span><input name="amount" type="number" min="1" step="0.01" required className="input" dir="ltr" /></label>
            <label className="block"><span className="label">تاريخ الاستحقاق</span><input name="dueDate" type="date" className="input" dir="ltr" /></label>
            <label className="block"><span className="label">القضية</span>
              <select name="caseId" className="input" defaultValue="">
                <option value="">بدون قضية</option>
                {caseRows.map((c: any) => <option key={c.id} value={c.id}>{c.caseNumber}/{c.caseYear} — {c.subject?.slice(0, 40)}</option>)}
              </select>
            </label>
            <label className="block"><span className="label">الموكل</span>
              <select name="clientId" className="input" defaultValue="">
                <option value="">بدون موكل</option>
                {(clients ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
              </select>
            </label>
            <label className="block sm:col-span-2"><span className="label">ملاحظات</span><input name="description" className="input" /></label>
            <div className="flex items-end"><button className="btn-gold" type="submit">أضف البند</button></div>
          </form>
        </section>
      ) : null}

      <section className="card overflow-hidden">
        <div className="border-b px-5 py-4" style={{ borderColor: 'var(--line)' }}>
          <h2 className="h-title">البنود</h2>
        </div>
        {(fees ?? []).length === 0 ? (
          <p className="muted px-5 py-6 text-sm">مفيش بنود مالية لحد دلوقتي.</p>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr><th>البيان</th><th>النوع</th><th>مرتبط بـ</th><th>المبلغ</th><th>مدفوع</th><th>متبقي</th><th>الحالة</th><th>دفعة</th></tr>
              </thead>
              <tbody>
                {(fees ?? []).map((f: any) => (
                  <tr key={f.id}>
                    <td>
                      <div className="font-semibold">{f.title}</div>
                      {f.dueDate ? <div className="muted text-[11px]">استحقاق {new Date(f.dueDate).toLocaleDateString('ar-EG')}</div> : null}
                      {f.payments?.length ? (
                        <div className="mt-1 space-y-0.5">
                          {f.payments.map((p: any) => (
                            <Link key={p.id} href={`/finance/payments/${p.id}`} className="block text-[11px] font-semibold text-gold">
                              إيصال {p.receiptNo} · {money(p.amount)} · {METHOD_LABEL[p.method] ?? p.method}
                            </Link>
                          ))}
                        </div>
                      ) : null}
                    </td>
                    <td>{KIND_LABEL[f.kind] ?? f.kind}</td>
                    <td className="text-xs">
                      {f.case ? <Link href={`/cases/${f.case.id}`} className="font-semibold text-gold">{f.case.number}</Link> : null}
                      {f.client ? <div>{f.client.name}</div> : null}
                    </td>
                    <td dir="ltr" className="text-xs font-semibold">{money(f.amount)}</td>
                    <td dir="ltr" className="text-xs">{money(f.paid)}</td>
                    <td dir="ltr" className="text-xs">{money(f.remaining)}</td>
                    <td><span className="pill">{STATUS_LABEL[f.status] ?? f.status}</span></td>
                    <td>
                      {canWrite && f.status !== 'PAID' && f.status !== 'CANCELLED' ? (
                        <form action={addPaymentAction} className="flex items-center gap-1">
                          <input type="hidden" name="feeId" value={f.id} />
                          <input name="amount" type="number" min="1" step="0.01" defaultValue={f.remaining} required className="input !w-24 !py-1 text-xs" dir="ltr" />
                          <select name="method" className="input !w-20 !py-1 text-xs" defaultValue="CASH">
                            {Object.entries(METHOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                          </select>
                          <button className="btn-ghost !px-2 !py-1 text-xs" type="submit">سجّل</button>
                        </form>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card card-pad">
        <h2 className="h-title">آخر الدفعات</h2>
        {(summary?.recentPayments ?? []).length === 0 ? (
          <p className="muted mt-2 text-sm">مفيش دفعات مسجلة.</p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {(summary?.recentPayments ?? []).map((p: any) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2" style={{ borderColor: 'var(--line)' }}>
                <Link href={`/finance/payments/${p.id}`} className="font-semibold text-gold">{p.receiptNo}</Link>
                <span className="muted text-xs">{p.fee}</span>
                <span dir="ltr" className="font-semibold">{money(p.amount)}</span>
                <span className="muted text-xs">{new Date(p.paidAt).toLocaleDateString('ar-EG')}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
