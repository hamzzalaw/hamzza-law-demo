import { api } from '@/lib/api';
import { d, dt, ACTION_LABEL } from '@/lib/format';
import { Empty, Flash, Section } from '@/components/ui';
import { createTaskAction, updateTaskAction } from '@/app/actions';

export const dynamic = 'force-dynamic';

const STATUS: Record<string, string> = { NEW: 'جديدة', IN_PROGRESS: 'قيد التنفيذ', COMPLETED: 'مكتملة', OVERDUE: 'متأخرة', CANCELLED: 'ملغاة' };
const PRIORITY: Record<string, string> = { LOW: 'منخفضة', NORMAL: 'عادية', HIGH: 'عالية', URGENT: 'عاجلة' };

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const [tasks, ref] = await Promise.all([api<any[]>('/tasks'), api<any>('/reference/bootstrap')]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-navy">المهام</h1>
        <p className="muted">{tasks.length} مهمة — المهام المتأخرة بتظهر في لوحة التحكم تلقائيًا.</p>
      </div>
      <Flash ok={sp.ok} error={sp.error} />

      <Section title="إضافة مهمة">
        <form action={createTaskAction} className="grid gap-2 md:grid-cols-5">
          <input type="hidden" name="back" value="/tasks" />
          <input name="title" required className="input md:col-span-2" placeholder="عنوان المهمة" />
          <select name="assigneeId" className="input">
            <option value="">بدون تعيين</option>
            {ref.users.map((u: any) => <option key={u.id} value={u.id}>{u.fullNameAr}</option>)}
          </select>
          <input name="dueDate" type="date" className="input" />
          <select name="priority" className="input" defaultValue="NORMAL">
            {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button className="btn-primary md:col-span-5" type="submit">حفظ المهمة</button>
        </form>
      </Section>

      {tasks.length === 0 ? <Empty>مفيش مهام مسجلة.</Empty> : (
        <div className="card table-wrap">
          <table className="data">
            <thead>
              <tr><th>المهمة</th><th>القضية</th><th>المسؤول</th><th>الاستحقاق</th><th>الأولوية</th><th>الحالة</th><th /></tr>
            </thead>
            <tbody>
              {tasks.map((t: any) => (
                <tr key={t.id}>
                  <td>{t.title}</td>
                  <td className="whitespace-nowrap">{t.case ? `${t.case.caseNumber} / ${t.case.caseYear}` : '—'}</td>
                  <td>{t.assignee?.fullNameAr ?? '—'}</td>
                  <td className="whitespace-nowrap">{t.dueDate ? d(t.dueDate) : '—'}</td>
                  <td>{PRIORITY[t.priority] ?? t.priority}</td>
                  <td>{STATUS[t.status] ?? t.status}</td>
                  <td>
                    <form action={updateTaskAction.bind(null, t.id, '/tasks')} className="flex gap-1">
                      <select name="status" defaultValue={t.status} className="input !w-auto !py-1 text-xs">
                        {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                      <button className="btn-ghost !px-2 !py-1 text-xs" type="submit">تحديث</button>
                    </form>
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
