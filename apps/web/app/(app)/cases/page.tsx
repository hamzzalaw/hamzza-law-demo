import Link from 'next/link';
import { api } from '@/lib/api';
import { d, STATUS_LABEL } from '@/lib/format';
import { Empty, Flash, StatusBadge } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function CasesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  if (sp.q) qs.set('q', sp.q);
  if (sp.status) qs.set('status', sp.status);
  if (sp.categoryId) qs.set('categoryId', sp.categoryId);
  if (sp.courtId) qs.set('courtId', sp.courtId);
  if (sp.archived) qs.set('archived', sp.archived);
  qs.set('page', sp.page ?? '1');

  const [data, ref] = await Promise.all([api<any>(`/cases?${qs.toString()}`), api<any>('/reference/bootstrap')]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy">القضايا</h1>
          <p className="muted">{data.total} قضية مطابقة للفلاتر الحالية</p>
        </div>
        <Link href="/cases/new" className="btn-primary">+ قضية جديدة</Link>
      </div>

      <Flash ok={sp.ok} error={sp.error} />

      <form className="card card-pad grid gap-3 md:grid-cols-5" method="get">
        <input name="q" defaultValue={sp.q} className="input md:col-span-2" placeholder="رقم القضية، الموكل، الموضوع…" />
        <select name="categoryId" defaultValue={sp.categoryId ?? ''} className="input">
          <option value="">كل الأنواع</option>
          {ref.categories.map((c: any) => (
            <option key={c.id} value={c.id}>{c.nameAr}</option>
          ))}
        </select>
        <select name="status" defaultValue={sp.status ?? ''} className="input">
          <option value="">كل الحالات</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <div className="flex gap-2">
          <button className="btn-primary flex-1" type="submit">بحث</button>
          <Link href="/cases" className="btn-ghost">مسح</Link>
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-500 md:col-span-5">
          <input type="checkbox" name="archived" value="all" defaultChecked={sp.archived === 'all'} /> إظهار المؤرشفة أيضًا
        </label>
      </form>

      {data.rows.length === 0 ? (
        <Empty>مفيش قضايا مطابقة. جرّب تغيير الفلاتر أو سجّل قضية جديدة.</Empty>
      ) : (
        <div className="card table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>رقم القضية</th>
                <th>الموكل</th>
                <th>النوع</th>
                <th>المحكمة / الدائرة</th>
                <th>الحالة</th>
                <th>الجلسة القادمة</th>
                <th>آخر إجراء</th>
                <th>المحامي</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((c: any) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="whitespace-nowrap font-semibold">
                    <Link href={`/cases/${c.id}`} className="text-navy hover:text-gold">{c.caseNumber} / {c.caseYear}</Link>
                    <div className="text-xs text-slate-400">{c.internalNumber}</div>
                  </td>
                  <td>{c.clients.map((x: any) => x.name).join('، ') || '—'}</td>
                  <td>{c.category}{c.subcategory ? <span className="block text-xs text-slate-400">{c.subcategory}</span> : null}</td>
                  <td>{c.court ?? '—'}{c.circuit ? <span className="block text-xs text-slate-400">{c.circuit}</span> : null}</td>
                  <td><StatusBadge status={c.status} /></td>
                  <td className="whitespace-nowrap">{c.nextSessionAt ? d(c.nextSessionAt) : '—'}</td>
                  <td className="max-w-[16rem] truncate text-xs">{c.latestAction ?? '—'}</td>
                  <td className="whitespace-nowrap text-xs">{c.responsibleLawyer ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data.total > data.pageSize ? (
        <div className="flex items-center justify-center gap-2">
          {Array.from({ length: Math.ceil(data.total / data.pageSize) }).map((_, i) => (
            <Link
              key={i}
              href={`/cases?${new URLSearchParams({ ...sp as any, page: String(i + 1) }).toString()}`}
              className={`rounded px-3 py-1 text-sm ${Number(sp.page ?? 1) === i + 1 ? 'bg-navy text-white' : 'bg-white text-slate-600'}`}
            >
              {i + 1}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}
