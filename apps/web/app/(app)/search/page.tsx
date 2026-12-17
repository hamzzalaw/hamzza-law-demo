import Link from 'next/link';
import { apiSafe } from '@/lib/api';

export const dynamic = 'force-dynamic';

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const term = (q ?? '').trim();
  const results = term.length >= 2 ? (await apiSafe<any[]>(`/ocr/search?q=${encodeURIComponent(term)}`)) ?? [] : [];

  return (
    <div className="space-y-5">
      <header>
        <div className="kicker">البحث</div>
        <h1 className="display mt-2 text-[28px] sm:text-[34px]">بحث في المستندات</h1>
        <p className="muted mt-1">بيدور في عنوان المستند وفي النص المستخرج بالمسح الضوئي (عربي وإنجليزي).</p>
      </header>

      <form className="card card-pad flex flex-wrap items-center gap-2">
        <input name="q" defaultValue={term} className="input flex-1" placeholder="كلمة في مستند أو عنوانه…" />
        <button className="btn-gold" type="submit">ابحث</button>
      </form>

      {term.length >= 2 ? (
        <section className="card overflow-hidden">
          <div className="border-b px-5 py-4" style={{ borderColor: 'var(--line)' }}>
            <h2 className="h-title">{results.length} نتيجة عن «{term}»</h2>
          </div>
          {results.length === 0 ? (
            <p className="muted px-5 py-6 text-sm">مفيش نتائج. جرّب كلمة أقصر أو تأكد إن المستند اتعمله مسح ضوئي.</p>
          ) : (
            <ul className="divide-y" style={{ borderColor: 'var(--line)' }}>
              {results.map((r: any) => {
                const idx = (r.ocrText ?? '').indexOf(term);
                const snippet = idx >= 0 ? r.ocrText.slice(Math.max(0, idx - 60), idx + 120) : (r.ocrText ?? '').slice(0, 120);
                return (
                  <li key={r.id} className="px-5 py-3">
                    <Link href={`/cases/${r.caseId}/documents/${r.id}`} className="font-semibold text-gold">
                      {r.title}
                    </Link>
                    <div className="muted text-xs">{r.fileName} · {new Date(r.uploadedAt).toLocaleDateString('ar-EG')}</div>
                    {snippet ? <p className="mt-1 text-xs">{snippet}</p> : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}
