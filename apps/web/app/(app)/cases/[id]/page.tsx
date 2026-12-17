import Link from 'next/link';
import { notFound } from 'next/navigation';
import { api, apiSafe, ApiError } from '@/lib/api';
import { d, dt, t, DECISION_LABEL, STATUS_LABEL } from '@/lib/format';
import { Empty, Flash, Section, StatusBadge, Field } from '@/components/ui';
import { DecisionForm } from '@/components/DecisionForm';
import {
  archiveCaseAction,
  changeStatusAction,
  createTaskAction,
  deadlineActionTakenAction,
  decisionAction,
  deleteDocumentAction,
  setDocumentVisibilityAction,
  restoreCaseAction,
  reviewDeadlineAction,
  scheduleSessionAction,
  uploadDocumentAction,
} from '@/app/actions';

export const dynamic = 'force-dynamic';

export default async function CasePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;

  let c: any;
  try {
    c = await api(`/cases/${id}`);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 403)) notFound();
    throw e;
  }
  const [ref, docs] = await Promise.all([api<any>('/reference/bootstrap'), apiSafe<any[]>(`/documents/case/${id}`)]);

  const scheduled = (c.sessions ?? []).filter((s: any) => s.status === 'SCHEDULED');
  const history = (c.sessions ?? []).filter((s: any) => s.status !== 'SCHEDULED');
  const canArchive = ['COMPLETED', 'JUDGMENT_ISSUED'].includes(c.status);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-navy">قضية {c.caseNumber} / {c.caseYear}</h1>
            <StatusBadge status={c.status} />
          </div>
          <p className="muted mt-1">
            {c.clients.map((x: any) => x.name).join('، ')} — {c.category}
            {c.court ? ` — ${c.court}` : ''}
            {c.circuit ? ` / ${c.circuit}` : ''}
          </p>
          <p className="mt-1 text-xs text-slate-400">رقم الملف الداخلي: {c.internalNumber} · آخر تحديث: {dt(c.updatedAt)}</p>
        </div>
        <div className="flex gap-2">
          <Link href="/cases" className="btn-ghost">كل القضايا</Link>
          <Link href={`/calendar?caseId=${c.id}`} className="btn-ghost">أجندة القضية</Link>
          <a href={`/api/case-export/${c.id}`} className="btn-gold">تصدير ملف القضية (ZIP)</a>
        </div>
      </div>

      <Flash ok={sp.ok} error={sp.error} />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card card-pad lg:col-span-2">
          <h2 className="h-title mb-3">البيانات الأساسية</h2>
          <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-3">
            {[
              ['تاريخ القيد', d(c.registeredAt)],
              ['درجة التقاضي', c.degree ?? '—'],
              ['المحكمة', c.court ?? '—'],
              ['الدائرة', c.circuit ?? '—'],
              ['قاعة الجلسة', c.courtroom ?? '—'],
              ['المحامي المسؤول', c.responsibleLawyer ?? '—'],
              ['قيمة المطالبة', c.claimAmount ? `${c.claimAmount} ج.م` : '—'],
              ['الجلسة القادمة', c.nextSessionAt ? dt(c.nextSessionAt) : '—'],
              ['آخر إجراء', c.latestAction ?? '—'],
            ].map(([k, v]) => (
              <div key={k as string}>
                <dt className="text-xs text-slate-400">{k}</dt>
                <dd className="font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-4 space-y-2 text-sm">
            <div><span className="text-xs text-slate-400">الموضوع: </span>{c.subject}</div>
            {c.claims ? <div><span className="text-xs text-slate-400">الطلبات: </span>{c.claims}</div> : null}
            {c.nextRequiredAction ? <div className="rounded-lg bg-amber-50 p-2 text-amber-800"><span className="text-xs">المطلوب قبل الجلسة: </span>{c.nextRequiredAction}</div> : null}
            {c.notes ? <div className="text-slate-600"><span className="text-xs text-slate-400">ملاحظات: </span>{c.notes}</div> : null}
          </div>
          <div className="mt-4 flex flex-wrap gap-3 border-t border-slate-100 pt-3 text-sm">
            <div>
              <div className="text-xs text-slate-400">الموكلون</div>
              {c.parties.filter((p: any) => p.role === 'CLIENT').map((p: any) => (
                <div key={p.id}>
                  {p.clientId ? <Link href={`/clients/${p.clientId}`} className="font-semibold text-navy hover:text-gold">{p.name}</Link> : p.name}
                  {p.legalCapacity ? <span className="text-xs text-slate-400"> — {p.legalCapacity}</span> : null}
                </div>
              ))}
            </div>
            <div>
              <div className="text-xs text-slate-400">الخصوم</div>
              {c.parties.filter((p: any) => p.role === 'OPPONENT').map((p: any) => (
                <div key={p.id}>{p.name}{p.legalCapacity ? <span className="text-xs text-slate-400"> — {p.legalCapacity}</span> : null}</div>
              ))}
              {c.parties.filter((p: any) => p.role === 'OPPONENT').length === 0 ? <div className="text-slate-400">—</div> : null}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="card card-pad">
            <h2 className="h-title mb-2">تغيير الحالة</h2>
            <form action={changeStatusAction.bind(null, c.id)} className="space-y-2">
              <select name="status" className="input" defaultValue={c.status}>
                {Object.entries(STATUS_LABEL)
                  .filter(([k]) => !['ARCHIVED'].includes(k))
                  .map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
              </select>
              <input name="reason" className="input" placeholder="سبب التغيير (اختياري)" />
              <button className="btn-primary w-full" type="submit">حفظ الحالة</button>
            </form>
          </div>

          <div className="card card-pad">
            <h2 className="h-title mb-2">الأرشفة</h2>
            {c.status === 'ARCHIVED' ? (
              <form action={restoreCaseAction.bind(null, c.id)}>
                <p className="muted mb-2">القضية مؤرشفة مع كل جلساتها ومستنداتها.</p>
                <button className="btn-ghost w-full" type="submit">استرجاع من الأرشيف</button>
              </form>
            ) : (
              <form action={archiveCaseAction.bind(null, c.id)} className="space-y-2">
                <p className="text-xs text-slate-500">
                  {canArchive
                    ? 'القضية جاهزة للأرشفة. كل السجلات هتفضل محفوظة.'
                    : c.status === 'STRUCK_OFF'
                      ? 'المشطوبة مش منتهية: عليها ميعاد تجديد ٦٠ يومًا. سجّل التجديد الأول.'
                      : 'الأرشفة متاحة بعد تسجيل انتهاء القضية.'}
                </p>
                <input name="reason" className="input" placeholder="سبب الأرشفة" />
                <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="force" /> أرشفة رغم وجود عناصر مفتوحة (يحتاج سببًا)</label>
                <button className="btn-ghost w-full" type="submit" disabled={!canArchive}>نقل إلى الأرشيف</button>
              </form>
            )}
          </div>
        </div>
      </div>

      <Section title="سجل الجلسات" action={<span className="text-xs text-slate-400">{scheduled.length} قادمة · {history.length} سابقة</span>}>
        {scheduled.length === 0 && history.length === 0 ? <Empty>مفيش جلسات مسجلة للقضية.</Empty> : null}

        {scheduled.map((s: any) => (
          <div key={s.id} id={`session-${s.id}`} className="mb-3 rounded-xl border border-gold/40 bg-amber-50/40 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-navy">جلسة قادمة — {dt(s.startsAt)}</div>
                <div className="text-xs text-slate-500">{s.court ?? '—'}{s.circuit ? ` / ${s.circuit}` : ''} · {s.lawyer ?? 'بدون محامٍ محدد'}</div>
              </div>
              <span className="badge bg-amber-100 text-amber-800">بانتظار النتيجة</span>
            </div>
            <DecisionForm action={decisionAction.bind(null, c.id, s.id)} offices={ref.expertOffices} rules={ref.deadlineRules} />
          </div>
        ))}

        {scheduled.length === 0 ? (
          <form action={scheduleSessionAction.bind(null, c.id)} className="mb-4 grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 md:grid-cols-5">
            <Field label="تاريخ الجلسة"><input name="date" type="date" required className="input" /></Field>
            <Field label="الوقت"><input name="time" type="time" defaultValue="09:00" className="input" /></Field>
            <Field label="قاعة"><input name="courtroom" className="input" /></Field>
            <Field label="ملاحظات"><input name="notes" className="input" /></Field>
            <div className="flex items-end"><button className="btn-primary w-full" type="submit">جدولة جلسة</button></div>
          </form>
        ) : null}

        <div className="space-y-2">
          {history.map((s: any) => (
            <div key={s.id} id={`session-${s.id}`} className="rounded-lg border border-slate-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold">{d(s.startsAt)} — {t(s.startsAt)}</div>
                <div className="flex items-center gap-2 text-xs">
                  {s.decisionType ? <span className="badge bg-slate-100 text-slate-700">{DECISION_LABEL[s.decisionType]}</span> : null}
                  <span className={`badge ${s.status === 'MISSED' ? 'bg-red-50 text-danger' : 'bg-emerald-50 text-ok'}`}>
                    {s.status === 'MISSED' ? 'بدون نتيجة' : s.status === 'COMPLETED' ? 'تم تسجيلها' : s.status}
                  </span>
                </div>
              </div>
              {s.decision ? (
                <div className="mt-1 text-xs text-slate-600">
                  {s.decision.reason ? <div>السبب: {s.decision.reason}</div> : null}
                  {s.decision.reservedForJudgmentAt ? <div>تاريخ الحجز: {d(s.decision.reservedForJudgmentAt)}</div> : null}
                  {s.decision.judgmentAnnouncementAt ? <div>النطق بالحكم: {d(s.decision.judgmentAnnouncementAt)}</div> : null}
                  {s.decision.suspensionReason ? <div>سبب الوقف: {s.decision.suspensionReason}</div> : null}
                  {s.decision.reviewDate ? <div>مراجعة: {d(s.decision.reviewDate)}</div> : null}
                </div>
              ) : null}
              {s.whatHappened ? <div className="mt-1 text-xs text-slate-500">{s.whatHappened}</div> : null}
              {s.previousSessionId ? <div className="mt-1 text-[11px] text-slate-400">امتداد لجلسة سابقة — السجل محفوظ بالكامل</div> : null}
            </div>
          ))}
        </div>
      </Section>

      {c.deadlines.length > 0 && (
        <Section title="المواعيد القانونية">
          <p className="mb-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">الميعاد استرشادي ويجب أن يراجعه المحامي.</p>
          <div className="space-y-3">
            {c.deadlines.map((dl: any) => (
              <div key={dl.id} className="rounded-lg border border-slate-200 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold">{dl.procedureKey} — {dl.reviewStatus === 'APPROVED' ? 'معتمد' : dl.reviewStatus === 'ACTION_TAKEN' ? 'تم الإجراء' : 'محسوب ولم يُعتمد'}</div>
                  <div className="text-xs text-slate-500">قاعدة الإصدار {dl.ruleVersion ?? '—'}</div>
                </div>
                <div className="mt-1 grid gap-2 text-xs text-slate-600 md:grid-cols-4">
                  <div>بداية: {d(dl.approvedStartDate ?? dl.startDate)}</div>
                  <div>نهاية محسوبة: {d(dl.calculatedEndDate)}</div>
                  <div>نهاية معتمدة: {d(dl.approvedEndDate)}</div>
                  <div>تم الإجراء: {dl.actionTakenAt ? d(dl.actionTakenAt) : '—'}</div>
                </div>
                {dl.legalNotes ? <div className="mt-1 text-xs text-slate-500">{dl.legalNotes}</div> : null}
                {!dl.actionTakenAt ? (
                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    <form action={reviewDeadlineAction.bind(null, dl.id, c.id)} className="space-y-2 rounded-lg bg-slate-50 p-2">
                      <div className="text-xs font-semibold text-slate-600">اعتماد الميعاد بعد المراجعة</div>
                      <input name="approvedStartDate" type="date" defaultValue={(dl.approvedStartDate ?? dl.startDate)?.slice(0, 10)} className="input" />
                      <input name="approvedEndDate" type="date" defaultValue={(dl.approvedEndDate ?? dl.calculatedEndDate)?.slice(0, 10)} className="input" />
                      <input name="legalNotes" className="input" placeholder="أساس الميعاد والملاحظات القانونية *" />
                      <button className="btn-ghost w-full" type="submit">اعتماد</button>
                    </form>
                    <form action={deadlineActionTakenAction.bind(null, dl.id, c.id)} className="space-y-2 rounded-lg bg-slate-50 p-2">
                      <div className="text-xs font-semibold text-slate-600">تسجيل اتخاذ الإجراء</div>
                      <input name="actionTakenAt" type="date" required className="input" />
                      <input name="actionReference" className="input" placeholder="مرجع الإجراء (رقم الاستئناف)" />
                      <button className="btn-ghost w-full" type="submit">تم الإجراء</button>
                    </form>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </Section>
      )}

      {c.expertAssignments.length > 0 && (
        <Section title="الإحالات للخبراء">
          <div className="space-y-2 text-sm">
            {c.expertAssignments.map((a: any) => (
              <div key={a.id} className="rounded-lg border border-slate-200 p-3">
                <div className="font-semibold">{a.office?.name ?? 'مكتب خبراء غير محدد'}{a.expert?.name ? ` — ${a.expert.name}` : ''}</div>
                <div className="text-xs text-slate-500">
                  إحالة: {d(a.referredAt)} · موعد: {a.appointmentAt ? dt(a.appointmentAt) : '—'} · أمانة: {a.depositAmount ?? '—'} ({a.depositStatus})
                </div>
                {a.nextAction ? <div className="text-xs text-slate-600">المطلوب: {a.nextAction}</div> : null}
              </div>
            ))}
          </div>
        </Section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="سجل الإجراءات">
          {c.actions.length === 0 ? <Empty>مفيش إجراءات مسجلة.</Empty> : (
            <ol className="space-y-2 text-sm">
              {c.actions.map((a: any) => (
                <li key={a.id} className="border-r-2 border-gold/50 pr-3">
                  <div className="font-semibold">{a.title}</div>
                  {a.description ? <div className="text-xs text-slate-600">{a.description}</div> : null}
                  <div className="text-[11px] text-slate-400">{dt(a.occurredAt)} · {a.createdBy?.fullNameAr ?? '—'}</div>
                </li>
              ))}
            </ol>
          )}
        </Section>

        <Section title="المهام المرتبطة">
          {c.tasks.length === 0 ? <Empty>مفيش مهام مرتبطة.</Empty> : (
            <ul className="mb-3 space-y-2 text-sm">
              {c.tasks.map((t2: any) => (
                <li key={t2.id} className="flex items-center justify-between gap-2 rounded border border-slate-100 px-2 py-1">
                  <span>{t2.title}</span>
                  <span className="text-xs text-slate-500">{t2.dueDate ? d(t2.dueDate) : '—'} · {t2.status}</span>
                </li>
              ))}
            </ul>
          )}
          <form action={createTaskAction} className="grid gap-2 md:grid-cols-2">
            <input type="hidden" name="caseId" value={c.id} />
            <input type="hidden" name="back" value={`/cases/${c.id}`} />
            <input name="title" required className="input" placeholder="عنوان المهمة" />
            <input name="dueDate" type="date" className="input" />
            <button className="btn-ghost md:col-span-2" type="submit">إضافة مهمة للقضية</button>
          </form>
        </Section>
      </div>

      <Section title={`المستندات (${(docs ?? []).length})`}>
        <form action={uploadDocumentAction.bind(null, c.id)} className="mb-4 grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 md:grid-cols-5">
          <input type="file" name="file" required accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" className="input md:col-span-2 file:me-2 file:rounded file:border-0 file:bg-navy file:px-2 file:py-1 file:text-white" />
          <select name="categoryId" required className="input">
            <option value="">التصنيف</option>
            {ref.documentCategories.map((dc: any) => (
              <option key={dc.id} value={dc.id}>{dc.nameAr}</option>
            ))}
          </select>
          <input name="title" className="input" placeholder="عنوان المستند (اختياري)" />
          <button className="btn-primary" type="submit">رفع</button>
          <select name="partyId" className="input md:col-span-2">
            <option value="">مرتبط بالقضية عمومًا</option>
            {c.parties.map((p: any) => (
              <option key={p.id} value={p.id}>{p.role === 'OPPONENT' ? 'خصم: ' : 'موكل: '}{p.name}</option>
            ))}
          </select>
          <p className="text-xs text-slate-400 md:col-span-3">المسموح: PDF، JPG، PNG، DOC، DOCX — حتى 20 ميجابايت. الملفات محفوظة في تخزين خاص، والتحميل برابط مؤقت موقّع.</p>
        </form>

        {(docs ?? []).length === 0 ? (
          <Empty>مفيش مستندات مرفوعة للقضية.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr><th>المستند</th><th>التصنيف</th><th>مرتبط بـ</th><th>الحجم</th><th>رفعه</th><th>التاريخ</th><th /></tr>
              </thead>
              <tbody>
                {(docs ?? []).map((doc: any) => (
                  <tr key={doc.id}>
                    <td className="font-semibold">
                      {doc.title}
                      <span className="block text-xs text-slate-400">{doc.fileName}</span>
                      {doc.scanStatus === 'unscanned' ? <span className="pill mt-1 inline-flex">لم يُفحص</span> : null}
                    </td>
                    <td>{doc.category}</td>
                    <td className="text-xs">{doc.party ? `${doc.party.role === 'OPPONENT' ? 'خصم' : 'موكل'}: ${doc.party.name}` : 'القضية'}</td>
                    <td className="whitespace-nowrap text-xs">{Math.max(1, Math.round(doc.byteSize / 1024))} ك.ب</td>
                    <td className="text-xs">{doc.uploadedBy ?? '—'}</td>
                    <td className="whitespace-nowrap text-xs">{d(doc.uploadedAt)}</td>
                    <td className="whitespace-nowrap">
                      <a href={`/api/download/${doc.id}`} className="text-sm font-semibold text-gold">تحميل</a>
                      <form action={setDocumentVisibilityAction.bind(null, c.id, doc.id)} className="inline">
                        <input type="hidden" name="visible" value={String(!doc.visibleToClient)} />
                        <button className="ms-3 text-xs font-semibold" style={{ color: doc.visibleToClient ? '#1F6B3B' : 'var(--muted)' }} type="submit">
                          {doc.visibleToClient ? 'ظاهر للموكل ✓' : 'إظهار للموكل'}
                        </button>
                      </form>
                      <form action={deleteDocumentAction.bind(null, c.id, doc.id)} className="inline">
                        <button className="ms-3 text-xs text-slate-400 hover:text-danger" type="submit">حذف</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}
