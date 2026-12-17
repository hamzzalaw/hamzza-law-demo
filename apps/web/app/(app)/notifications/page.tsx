import Link from 'next/link';
import { apiSafe } from '@/lib/api';
import { dt } from '@/lib/format';
import { Empty, Section } from '@/components/ui';
import { markAllNotificationsRead } from '@/app/actions';

export const dynamic = 'force-dynamic';

const TYPE_LABEL: Record<string, string> = {
  SESSION_REMINDER: 'تذكير جلسة',
  SESSION_CHANGED: 'تعديل موعد',
  MISSED_SESSION: 'جلسة بدون نتيجة',
  DEADLINE_APPROACHING: 'ميعاد قانوني',
  EXPERT_APPOINTMENT: 'موعد خبير',
  TASK_OVERDUE: 'مهمة متأخرة',
  GENERAL: 'تنبيه',
};

const TYPE_STYLE: Record<string, string> = {
  MISSED_SESSION: 'bg-red-50 text-danger',
  DEADLINE_APPROACHING: 'bg-amber-50 text-amber-700',
  TASK_OVERDUE: 'bg-orange-50 text-orange-700',
  SESSION_REMINDER: 'bg-sky-50 text-sky-700',
};

export default async function NotificationsPage() {
  const data = await apiSafe<any>('/notifications');
  if (!data) return <Empty>تعذر تحميل التنبيهات.</Empty>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy">مركز التنبيهات</h1>
          <p className="muted">{data.unread} غير مقروء من {data.rows.length}. التنبيهات بتتولّد على السيرفر من مواعيد حقيقية.</p>
        </div>
        {data.unread > 0 ? (
          <form action={markAllNotificationsRead}>
            <button className="btn-ghost" type="submit">تحديد الكل كمقروء</button>
          </form>
        ) : null}
      </div>

      <Section title="التنبيهات">
        {data.rows.length === 0 ? (
          <Empty>مفيش تنبيهات دلوقتي.</Empty>
        ) : (
          <ul className="space-y-2">
            {data.rows.map((n: any) => (
              <li key={n.id} className={`rounded-lg border p-3 ${n.isRead ? 'border-slate-200 bg-white' : 'border-gold/40 bg-amber-50/40'}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`badge ${TYPE_STYLE[n.type] ?? 'bg-slate-100 text-slate-600'}`}>{TYPE_LABEL[n.type] ?? n.type}</span>
                    <span className="font-semibold">{n.title}</span>
                  </div>
                  <span className="text-xs text-slate-400">{dt(n.createdAt)}</span>
                </div>
                {n.body ? <p className="mt-1 text-sm text-slate-600">{n.body}</p> : null}
                {n.entityType === 'CaseSession' ? <Link href="/calendar" className="mt-1 inline-block text-xs font-semibold text-gold">افتح الأجندة ←</Link> : null}
                {n.entityType === 'LegalDeadline' ? <Link href="/bookmarks/appeal" className="mt-1 inline-block text-xs font-semibold text-gold">مواعيد الطعون ←</Link> : null}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
