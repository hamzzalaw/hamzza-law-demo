import Link from 'next/link';
import { api, ApiError } from '@/lib/api';
import { d, dt } from '@/lib/format';
import { Empty, Flash } from '@/components/ui';

export const dynamic = 'force-dynamic';

const ALLOWED = ['today', 'tomorrow', 'experts', 'reserved', 'suspended', 'appeal', 'needs-action', 'stale', 'missed', 'archive'];

const COLUMNS: Record<string, Array<[string, string]>> = {
  today: [['startsAt', 'الموعد'], ['client', 'الموكل'], ['caseNumber', 'القضية'], ['category', 'النوع'], ['court', 'المحكمة'], ['lawyer', 'المحامي'], ['nextRequiredAction', 'المطلوب']],
  tomorrow: [['startsAt', 'الموعد'], ['client', 'الموكل'], ['caseNumber', 'القضية'], ['category', 'النوع'], ['court', 'المحكمة'], ['lawyer', 'المحامي'], ['nextRequiredAction', 'المطلوب']],
  experts: [['client', 'الموكل'], ['caseNumber', 'القضية'], ['court', 'المحكمة'], ['expertOffice', 'مكتب الخبراء'], ['expertName', 'الخبير'], ['appointmentAt', 'موعد الخبرة'], ['depositStatus', 'الأمانة'], ['nextAction', 'المطلوب']],
  reserved: [['client', 'الموكل'], ['caseNumber', 'القضية'], ['court', 'المحكمة'], ['reservedAt', 'تاريخ الحجز'], ['judgmentAnnouncementAt', 'النطق بالحكم'], ['lawyer', 'المحامي']],
  suspended: [['client', 'الموكل'], ['caseNumber', 'القضية'], ['suspensionType', 'نوع الوقف'], ['suspensionReason', 'سبب الوقف'], ['suspensionDate', 'تاريخ الوقف'], ['reviewDate', 'المراجعة القادمة'], ['requiredProcedure', 'الإجراء المطلوب']],
  appeal: [['client', 'الموكل'], ['caseNumber', 'القضية'], ['procedureKey', 'طريق الطعن'], ['judgmentDate', 'تاريخ الحكم'], ['startDate', 'بداية الميعاد'], ['endDate', 'نهاية الميعاد'], ['daysRemaining', 'الأيام المتبقية'], ['reviewStatus', 'حالة المراجعة']],
  'needs-action': [['client', 'الموكل'], ['caseNumber', 'القضية'], ['requiredAction', 'الإجراء المطلوب'], ['status', 'الحالة'], ['lawyer', 'المحامي']],
  stale: [['client', 'الموكل'], ['caseNumber', 'القضية'], ['status', 'الحالة'], ['lastUpdatedAt', 'آخر تحديث'], ['lawyer', 'المحامي']],
  missed: [['startsAt', 'تاريخ الجلسة'], ['client', 'الموكل'], ['caseNumber', 'القضية'], ['court', 'المحكمة'], ['lawyer', 'المحامي']],
  archive: [['client', 'الموكل'], ['caseNumber', 'القضية'], ['archivedAt', 'تاريخ الأرشفة'], ['archiveReason', 'السبب']],
};

const DATE_FIELDS = new Set(['startsAt', 'appointmentAt', 'reservedAt', 'judgmentAnnouncementAt', 'suspensionDate', 'reviewDate', 'judgmentDate', 'startDate', 'endDate', 'lastUpdatedAt', 'archivedAt']);
const DEPOSIT: Record<string, string> = { NOT_REQUIRED: 'غير مطلوبة', UNPAID: 'غير مسددة', PARTIALLY_PAID: 'مسددة جزئيًا', PAID: 'مسددة' };
const REVIEW: Record<string, string> = { DRAFT: 'مسودة', CALCULATED: 'محسوب — لم يُعتمد', UNDER_REVIEW: 'تحت المراجعة', APPROVED: 'معتمد', ACTION_TAKEN: 'تم الإجراء', EXPIRED: 'منتهي', CANCELLED: 'ملغي' };

export default async function BookmarkPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { key } = await params;
  const sp = await searchParams;
  if (!ALLOWED.includes(key)) return <Empty>علامة مرجعية غير معروفة.</Empty>;

  let data: any;
  try {
    data = await api(`/bookmarks/${key}`);
  } catch (e) {
    if (e instanceof ApiError) return <Empty>{typeof e.body?.message === 'string' ? e.body.message : 'تعذر تحميل القائمة'}</Empty>;
    throw e;
  }

  const cols = COLUMNS[key] ?? [];
  const render = (row: any, field: string) => {
    const v = row[field];
    if (v === null || v === undefined || v === '') return '—';
    if (field === 'daysRemaining') {
      const n = Number(v);
      if (n < 0) return <span className="font-bold text-danger">تجاوز الموعد ({Math.abs(n)} يوم)</span>;
      const cls = n <= 1 ? 'text-danger font-bold' : n <= 7 ? 'text-orange-600 font-bold' : n <= 15 ? 'text-amber-600' : 'text-ok';
      return <span className={cls}>{n}</span>;
    }
    if (DATE_FIELDS.has(field)) return field === 'archivedAt' || field === 'judgmentDate' ? d(v) : dt(v);
    if (field === 'depositStatus') return DEPOSIT[v] ?? v;
    if (field === 'reviewStatus') return REVIEW[v] ?? v;
    return String(v);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy">{data.title}</h1>
          <p className="muted">{data.count} نتيجة — محسوبة لحظيًا من بيانات القضايا والأجندة.</p>
        </div>
        <Link href="/" className="btn-ghost">لوحة التحكم</Link>
      </div>
      <Flash ok={sp.ok} error={sp.error} />

      {data.rows.length === 0 ? (
        <Empty>مفيش نتائج في القائمة دي دلوقتي. القائمة بتتحدث تلقائيًا مع تغيّر حالة القضايا.</Empty>
      ) : (
        <div className="card table-wrap">
          <table className="data">
            <thead>
              <tr>
                {cols.map(([field, label]) => <th key={field}>{label}</th>)}
                <th />
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row: any, i: number) => (
                <tr key={row.caseId ?? row.sessionId ?? row.deadlineId ?? i} className="hover:bg-slate-50">
                  {cols.map(([field]) => <td key={field} className="whitespace-nowrap">{render(row, field)}</td>)}
                  <td>{row.caseId ? <Link href={`/cases/${row.caseId}`} className="text-sm font-semibold text-gold">فتح الملف</Link> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {key === 'appeal' ? (
        <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
          المواعيد هنا استرشادية ومحسوبة من قواعد مُدارة في الإعدادات. الاعتماد بيتم من داخل ملف القضية بعد مراجعة المحامي.
        </p>
      ) : null}
    </div>
  );
}
