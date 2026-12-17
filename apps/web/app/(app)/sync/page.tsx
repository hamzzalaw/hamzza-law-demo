import { apiSafe } from '@/lib/api';
import { OfflineNoteForm } from '@/components/OfflineNoteForm';
import { SyncQueuePanel } from '@/components/SyncQueuePanel';
import { dt } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function SyncPage() {
  const [casesRes, syncedRes] = await Promise.all([
    apiSafe<any>('/cases?limit=100'),
    apiSafe<any>('/sync/case-notes'),
  ]);
  const cases = Array.isArray(casesRes) ? casesRes : (casesRes?.rows ?? casesRes?.cases ?? casesRes?.items ?? []);
  const synced = Array.isArray(syncedRes) ? syncedRes : (syncedRes?.notes ?? []);
  const list = cases.map((c: any) => ({
    id: c.id,
    label: `${c.internalNumber ?? ''} — ${c.clientName ?? c.title ?? c.caseNumber ?? ''}`.trim(),
  }));

  return (
    <div className="space-y-5">
      <header>
        <div className="kicker">العمل بدون إنترنت</div>
        <h1 className="display mt-2 text-[28px] sm:text-[34px]">مزامنة الملاحظات</h1>
        <p className="muted mt-1">
          اكتب الملاحظة هنا ولو النت مقطوع: بتتحفظ على جهازك الأول، وتترفع لوحدها أول ما الاتصال يرجع. كل ملاحظة ليها مفتاح
          من الجهاز، فمفيش تكرار لو الرفع اتعاد.
        </p>
      </header>

      <section className="card card-pad">
        <h2 className="h-title">ملاحظة جديدة</h2>
        <p className="muted mt-0.5 text-xs">بتتسجل في ملف القضية وفي سجل التدقيق لما توصل للسيرفر.</p>
        <div className="mt-3">
          {list.length === 0 ? <p className="muted text-sm">مفيش قضايا متاحة.</p> : <OfflineNoteForm cases={list} />}
        </div>
      </section>

      <section className="card card-pad">
        <h2 className="h-title">الطابور على الجهاز</h2>
        <div className="mt-3">
          <SyncQueuePanel />
        </div>
      </section>

      <section className="card overflow-hidden">
        <div className="border-b px-5 py-4" style={{ borderColor: 'var(--line)' }}>
          <h2 className="h-title">آخر الملاحظات اللي وصلت</h2>
        </div>
        <ul className="p-5">
          {synced.length === 0 ? (
            <li className="muted text-sm">مفيش ملاحظات مزامنة لحد دلوقتي.</li>
          ) : (
            synced.map((n: any) => (
              <li key={n.id} className="border-b py-2 text-sm last:border-0" style={{ borderColor: 'var(--line)' }}>
                <span className="font-semibold">{n.caseTitle} ({n.caseLabel})</span>
                <span className="muted text-xs"> · {dt(n.createdAt)}</span>
                <p className="muted mt-0.5 text-xs">{n.body}</p>
              </li>
            ))
          )}
        </ul>
      </section>
    </div>
  );
}
