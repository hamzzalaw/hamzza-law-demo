import Link from 'next/link';
import { cookies } from 'next/headers';
import { api, apiSafe } from '@/lib/api';
import { Flash } from '@/components/ui';
import { previewImportAction, commitImportAction } from '../../actions';

export const dynamic = 'force-dynamic';

export default async function ImportPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string; kind?: string; stage?: string }>;
}) {
  const { ok, error, kind, stage } = await searchParams;
  const k = kind === 'cases' ? 'cases' : 'clients';
  const jar = await cookies();
  const csv = jar.get('hl_import')?.value ? decodeURIComponent(jar.get('hl_import')!.value) : '';

  const tpl = await apiSafe<any>(`/import/template?kind=${k}`);
  let preview: any = null;
  let previewError: string | null = null;
  if (stage === 'preview' && csv) {
    try {
      preview = await api('/import/preview', { method: 'POST', body: JSON.stringify({ kind: k, csv }) });
    } catch (e: any) {
      previewError = e?.body?.message ?? 'تعذّر قراءة الملف';
    }
  }

  return (
    <div className="space-y-5">
      <header>
        <div className="kicker">الاستيراد</div>
        <h1 className="display mt-2 text-[28px] sm:text-[34px]">استيراد من Excel / CSV</h1>
        <p className="muted mt-1">نزّل القالب، املأه، احفظه CSV، وبعدين الصق محتواه هنا. بنعرض معاينة قبل أي حفظ، ومفيش صف بيتحفظ لو فيه خطأ.</p>
      </header>

      <Flash ok={ok} error={error ?? previewError ?? undefined} />

      <nav className="flex gap-2 text-sm">
        <Link href="/import?kind=clients" className="rounded-lg px-3 py-1.5 font-semibold" style={k === 'clients' ? { background: 'var(--navy)', color: '#fff' } : { border: '1px solid var(--line)' }}>الموكلون</Link>
        <Link href="/import?kind=cases" className="rounded-lg px-3 py-1.5 font-semibold" style={k === 'cases' ? { background: 'var(--navy)', color: '#fff' } : { border: '1px solid var(--line)' }}>القضايا</Link>
      </nav>

      <section className="card card-pad">
        <h2 className="h-title">١. القالب</h2>
        <p className="muted mt-0.5 text-sm">الأعمدة بالترتيب ده بالظبط — أي عمود ناقص هيوقف الاستيراد برسالة واضحة.</p>
        <pre dir="ltr" className="mt-3 overflow-x-auto rounded-lg p-3 text-[11px]" style={{ background: 'var(--soft)' }}>{tpl?.csv ?? ''}</pre>
      </section>

      <section className="card card-pad">
        <h2 className="h-title">٢. الصق محتوى الملف</h2>
        <form action={previewImportAction} className="mt-3 space-y-3">
          <input type="hidden" name="kind" value={k} />
          <textarea name="csv" rows={8} required dir="ltr" defaultValue={csv} className="input font-mono text-xs" placeholder="الاسم,الهاتف,..." />
          <button className="btn-gold" type="submit">اعرض المعاينة</button>
        </form>
      </section>

      {preview ? (
        <section className="card overflow-hidden">
          <div className="border-b px-5 py-4" style={{ borderColor: 'var(--line)' }}>
            <h2 className="h-title">٣. المعاينة</h2>
            <p className="muted mt-0.5 text-sm">{preview.total} صف — سليم {preview.valid} · فيه أخطاء {preview.invalid}</p>
          </div>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>صف</th><th>الحالة</th><th>البيانات</th></tr></thead>
              <tbody>
                {preview.rows.map((r: any) => (
                  <tr key={r.row}>
                    <td className="text-xs">{r.row}</td>
                    <td>{r.errors.length ? <span className="pill pill-red">خطأ</span> : <span className="pill">سليم</span>}</td>
                    <td className="text-xs">
                      {Object.entries(r.values).filter(([, v]) => v).map(([key, v]) => (
                        <span key={key} className="ml-2 inline-block"><span className="muted">{key}:</span> {String(v)}</span>
                      ))}
                      {r.errors.length ? <div style={{ color: '#B3403A' }}>{r.errors.join(' · ')}</div> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between gap-3 px-5 py-4">
            <p className="muted text-xs">الحفظ مرة واحدة — لو أي صف فيه خطأ مفيش حاجة بتتحفظ.</p>
            {preview.invalid === 0 ? (
              <form action={commitImportAction}>
                <input type="hidden" name="kind" value={k} />
                <button className="btn-gold" type="submit">استورد {preview.valid} صف</button>
              </form>
            ) : (
              <span className="text-xs" style={{ color: '#B3403A' }}>صلّح الصفوف اللي فيها خطأ الأول</span>
            )}
          </div>
        </section>
      ) : null}

      <Link href="/settings" className="text-sm font-semibold text-gold">رجوع للإعدادات ←</Link>
    </div>
  );
}
