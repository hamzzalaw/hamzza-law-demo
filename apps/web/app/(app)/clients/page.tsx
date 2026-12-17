import Link from 'next/link';
import { api } from '@/lib/api';
import { d } from '@/lib/format';
import { Empty, Flash } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ q?: string; ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const clients = await api<any[]>(`/clients${sp.q ? `?q=${encodeURIComponent(sp.q)}` : ''}`);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy">الموكلون</h1>
          <p className="muted">{clients.length} موكل</p>
        </div>
        <Link href="/clients/new" className="btn-primary">+ موكل جديد</Link>
      </div>
      <Flash ok={sp.ok} error={sp.error} />

      <form method="get" className="card card-pad flex gap-2">
        <input name="q" defaultValue={sp.q} className="input" placeholder="اسم الموكل، رقم الهاتف، رقم الملف، الرقم القومي…" />
        <button className="btn-primary" type="submit">بحث</button>
      </form>

      {clients.length === 0 ? (
        <Empty>مفيش موكلين مطابقين.</Empty>
      ) : (
        <div className="card table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>رقم الملف</th>
                <th>الاسم</th>
                <th>النوع</th>
                <th>الهاتف</th>
                <th>المحافظة</th>
                <th>عدد القضايا</th>
                <th>تاريخ الإضافة</th>
              </tr>
            </thead>
            <tbody>
              {clients.map((c: any) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="whitespace-nowrap font-mono text-xs">{c.fileNumber}</td>
                  <td className="font-semibold"><Link href={`/clients/${c.id}`} className="text-navy hover:text-gold">{c.fullName}</Link></td>
                  <td>{c.clientType === 'COMPANY' ? 'شركة' : c.clientType === 'ORGANIZATION' ? 'مؤسسة' : 'فرد'}</td>
                  <td className="whitespace-nowrap">{c.primaryPhone}</td>
                  <td>{c.governorate ?? '—'}</td>
                  <td className="font-bold">{c.caseCount}</td>
                  <td className="whitespace-nowrap text-xs">{d(c.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
