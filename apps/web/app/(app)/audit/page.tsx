import { apiSafe } from '@/lib/api';
import { dt, ACTION_LABEL } from '@/lib/format';
import { Empty } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function AuditPage() {
  const rows = await apiSafe<any[]>('/audit?limit=200');
  if (!rows) return <Empty>سجل التدقيق متاح لمدير المكتب فقط.</Empty>;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-navy">سجل التدقيق</h1>
        <p className="muted">كل إضافة وتعديل وحذف مسجّل باسم المستخدم ووقت العملية. {rows.length} عملية (آخر ٢٠٠).</p>
      </div>
      {rows.length === 0 ? <Empty>السجل فاضي.</Empty> : (
        <div className="card table-wrap">
          <table className="data">
            <thead>
              <tr><th>الوقت</th><th>المستخدم</th><th>العملية</th><th>الكيان</th><th>التفاصيل</th></tr>
            </thead>
            <tbody>
              {rows.map((r: any) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap text-xs">{dt(r.at)}</td>
                  <td className="whitespace-nowrap">{r.actor}</td>
                  <td>{ACTION_LABEL[r.action] ?? r.action}</td>
                  <td className="text-xs">{r.entityType}</td>
                  <td className="max-w-[22rem] truncate text-xs text-slate-500" title={JSON.stringify(r.after ?? r.before ?? {})}>
                    {JSON.stringify(r.after ?? r.before ?? {})}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
