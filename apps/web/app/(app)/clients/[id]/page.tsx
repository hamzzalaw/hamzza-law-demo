import Link from 'next/link';
import { notFound } from 'next/navigation';
import { api, apiSafe, ApiError } from '@/lib/api';
import { d, dt } from '@/lib/format';
import { Empty, Flash, Section, StatusBadge } from '@/components/ui';
import { portalInviteAction, portalRevokeAction } from '../../../actions';

export const dynamic = 'force-dynamic';

export default async function ClientPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  let c: any;
  try {
    c = await api(`/clients/${id}`);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 403)) notFound();
    throw e;
  }

  const invites = (await apiSafe<any[]>(`/portal/clients/${id}/invites`)) ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy">{c.fullName}</h1>
          <p className="muted">ملف رقم {c.fileNumber} · {c.primaryPhone}{c.governorate ? ` · ${c.governorate}` : ''}</p>
        </div>
        <div className="flex gap-2">
          <Link href={`/cases/new`} className="btn-primary">+ قضية للموكل</Link>
          <Link href="/clients" className="btn-ghost">كل الموكلين</Link>
        </div>
      </div>

      <Flash ok={sp.ok} error={sp.error} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="card card-pad"><div className="muted">إجمالي القضايا</div><div className="text-2xl font-bold text-navy">{c.counters.total}</div></div>
        <div className="card card-pad"><div className="muted">نشطة</div><div className="text-2xl font-bold text-ok">{c.counters.active}</div></div>
        <div className="card card-pad"><div className="muted">أمام الخبراء</div><div className="text-2xl font-bold text-indigo-700">{c.counters.atExperts}</div></div>
        <div className="card card-pad"><div className="muted">محجوزة للحكم</div><div className="text-2xl font-bold text-purple-700">{c.counters.reserved}</div></div>
      </div>

      <Section title={`قضايا الموكل (${c.counters.total})`}>
        {c.cases.length === 0 ? <Empty>مفيش قضايا مرتبطة.</Empty> : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr><th>رقم القضية</th><th>النوع</th><th>المحكمة / الدائرة</th><th>الحالة</th><th>الجلسة القادمة</th><th>آخر إجراء</th></tr>
              </thead>
              <tbody>
                {c.cases.map((x: any) => (
                  <tr key={x.id}>
                    <td className="whitespace-nowrap font-semibold"><Link href={`/cases/${x.id}`} className="text-navy hover:text-gold">{x.caseNumber} / {x.caseYear}</Link></td>
                    <td>{x.category}</td>
                    <td>{x.court ?? '—'}{x.circuit ? <span className="block text-xs text-slate-400">{x.circuit}</span> : null}</td>
                    <td><StatusBadge status={x.status} /></td>
                    <td className="whitespace-nowrap">{x.nextSessionAt ? dt(x.nextSessionAt) : '—'}</td>
                    <td className="text-xs">{x.latestAction ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="البيانات">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {[
              ['النوع', c.clientType === 'COMPANY' ? 'شركة' : c.clientType === 'ORGANIZATION' ? 'مؤسسة' : 'فرد'],
              ['الرقم القومي', c.nationalId ?? '—'],
              ['الهاتف', c.primaryPhone],
              ['هاتف بديل', c.secondaryPhone ?? '—'],
              ['البريد', c.email ?? '—'],
              ['العنوان', c.address ?? '—'],
              ['تاريخ الملف', d(c.createdAt)],
            ].map(([k, v]) => (
              <div key={k as string}><dt className="text-xs text-slate-400">{k}</dt><dd className="font-semibold">{v}</dd></div>
            ))}
          </dl>
          {c.notes ? <p className="mt-3 text-sm text-slate-600">{c.notes}</p> : null}
        </Section>

        <Section title="بوابة الموكل">
          <p className="muted text-sm">رابط خاص للموكل يشوف فيه قضاياه والجلسة الجاية والمستندات اللي المكتب علّمها «ظاهرة للموكل».</p>
          <form action={portalInviteAction.bind(null, c.id)} className="mt-3">
            <button className="btn-gold" type="submit">اعمل رابط بوابة جديد</button>
          </form>
          {(invites ?? []).length ? (
            <ul className="mt-3 space-y-2 text-xs">
              {(invites ?? []).map((i: any) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2" style={{ borderColor: 'var(--line)' }}>
                  <span dir="ltr" className="font-mono">{String(i.token).slice(0, 14)}…</span>
                  <span className="muted">ينتهي {new Date(i.expiresAt).toLocaleDateString('ar-EG')} · اتفتح {i.useCount} مرة</span>
                  <span>{i.revokedAt ? <span className="pill pill-red">مقفول</span> : <span className="pill">شغال</span>}</span>
                  {!i.revokedAt ? (
                    <form action={portalRevokeAction.bind(null, c.id, i.id)}>
                      <button className="text-xs font-semibold" style={{ color: '#B3403A' }} type="submit">اقفل الرابط</button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted mt-2 text-xs">مفيش روابط لسه.</p>
          )}
        </Section>

        <Section title="التوكيلات والملاحظات">
          {c.powersOfAttorney.length === 0 ? <p className="muted mb-2">مفيش توكيلات مسجلة.</p> : (
            <ul className="mb-2 space-y-1 text-sm">
              {c.powersOfAttorney.map((p: any) => (
                <li key={p.id}>توكيل {p.number} لسنة {p.year}{p.notaryOffice ? ` — ${p.notaryOffice}` : ''}</li>
              ))}
            </ul>
          )}
          {c.notesLog.length > 0 ? (
            <ul className="space-y-1 text-sm">
              {c.notesLog.map((n: any) => (
                <li key={n.id} className="border-b border-slate-100 pb-1"><span className="text-xs text-slate-400">{dt(n.createdAt)}: </span>{n.body}</li>
              ))}
            </ul>
          ) : null}
        </Section>
      </div>
    </div>
  );
}
