import Link from 'next/link';
import { notFound } from 'next/navigation';
import { apiSafe } from '@/lib/api';
import { d, dt } from '@/lib/format';
import { PdfViewer } from '@/components/PdfViewer';
import { ImageZoom } from '@/components/ImageZoom';
import { Flash } from '@/components/ui';
import { uploadDocumentVersionAction, restoreDocumentVersionAction, runOcrAction, signDocumentAction } from '@/app/actions';
import { SignaturePad } from '@/components/SignaturePad';

export const dynamic = 'force-dynamic';

export default async function DocumentViewerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; docId: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { id, docId } = await params;
  const { ok, error } = await searchParams;
  const [docs, versions, signatures] = await Promise.all([
    apiSafe<any[]>(`/documents/case/${id}`),
    apiSafe<any[]>(`/documents/${docId}/versions`),
    apiSafe<any[]>(`/signatures/document/${docId}`),
  ]);
  const sigs = signatures ?? [];
  const checks = await Promise.all(sigs.map((s: any) => apiSafe<any>(`/signatures/${s.id}/verify`)));
  const verifyBySig: Record<string, any> = {};
  sigs.forEach((s: any, i: number) => { verifyBySig[s.id] = checks[i]; });
  const doc = (docs ?? []).find((x: any) => x.id === docId);
  if (!doc) notFound();

  const isPdf = doc.mimeType === 'application/pdf';
  const isImage = String(doc.mimeType).startsWith('image/');
  const src = `/api/preview/${doc.id}`;
  const upload = uploadDocumentVersionAction.bind(null, doc.id, id);
  const sign = signDocumentAction.bind(null, doc.id, id);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="kicker">مستند القضية</div>
          <h1 className="display mt-1.5 text-[26px]">{doc.title}</h1>
          <p className="muted mt-1">
            {doc.category} · {doc.fileName} · {Math.max(1, Math.round(doc.byteSize / 1024))} ك.ب · الإصدار {doc.version} · أضيف{' '}
            {d(doc.uploadedAt ?? doc.createdAt)}
          </p>
          {doc.scanStatus === 'unscanned' ? <span className="pill mt-2 inline-flex">لم يُفحص ضد الفيروسات</span> : null}
          {doc.scanStatus === 'clean' ? <span className="pill mt-2 inline-flex">مفحوص — سليم</span> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`/api/download/${doc.id}`} className="btn-gold">
            تحميل الملف
          </a>
          <Link href={`/cases/${id}#documents`} className="btn-ghost">
            رجوع للقضية
          </Link>
        </div>
      </div>

      <Flash ok={ok} error={error} />

      <div className="card overflow-hidden" style={{ minHeight: '60vh' }}>
        {isPdf ? (
          <PdfViewer src={src} title={doc.title} downloadHref={`/api/download/${doc.id}`} />
        ) : isImage ? (
          <ImageZoom src={src} alt={doc.title} />
        ) : (
          <div className="p-8 text-center">
            <p className="muted">نوع الملف ده مش بيتعرض في المتصفح ({doc.mimeType}).</p>
            <a href={`/api/download/${doc.id}`} className="btn-gold mt-3 inline-flex">
              نزّل الملف
            </a>
          </div>
        )}
      </div>

      <section className="card overflow-hidden">
        <div className="border-b px-5 py-4" style={{ borderColor: 'var(--line)' }}>
          <h2 className="h-title">الإصدارات</h2>
          <p className="muted mt-0.5">كل رفع جديد بيبقى إصدار لوحده، والقديم مبيتحذفش. استرجاع إصدار قديم بيتحفظ كإصدار جديد.</p>
        </div>
        <ul className="p-5">
          {(versions ?? []).map((v: any) => (
            <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-2 text-sm last:border-0" style={{ borderColor: 'var(--line)' }}>
              <div>
                <span className="font-bold">إصدار {v.version}</span>{' '}
                <span className="text-xs" style={{ color: 'var(--muted)' }}>
                  {v.fileName} · {Math.max(1, Math.round(v.byteSize / 1024))} ك.ب · {dt(v.uploadedAt)} · {v.uploadedBy ?? '—'}
                </span>
              </div>
              <div className="flex items-center gap-3">
                {v.version === doc.version ? (
                  <span className="pill pill-gold">الحالي</span>
                ) : (
                  <form action={restoreDocumentVersionAction.bind(null, doc.id, id, v.id)}>
                    <button className="text-xs font-semibold text-gold" type="submit">
                      استرجاع
                    </button>
                  </form>
                )}
              </div>
            </li>
          ))}
          {(versions ?? []).length === 0 ? <li className="muted text-sm">مفيش إصدارات مسجّلة للمستند ده.</li> : null}
        </ul>
        <form action={upload} className="flex flex-wrap items-center gap-2 border-t px-5 py-4" style={{ borderColor: 'var(--line)' }}>
          <input name="file" type="file" required className="input !w-auto !py-1 !text-xs" />
          <button className="btn-gold !px-3 !py-1 !text-xs" type="submit">
            رفع إصدار جديد
          </button>
        </form>
      </section>


      <section className="card overflow-hidden">
        <div className="border-b px-5 py-4" style={{ borderColor: 'var(--line)' }}>
          <h2 className="h-title">التوقيع الإلكتروني</h2>
          <p className="muted mt-0.5">
            التوقيع بيتم باللمس أو بالماوس، وبيتختم على آخر صفحة من الـPDF مع الاسم والتاريخ وبصمة المستند. بنحفظ بصمة SHA-256
            للمستند وقت التوقيع، فلو المستند اتغيّر بعد كده التحقق بيقولك.
          </p>
        </div>
        <div className="p-5">
          {sigs.length === 0 ? (
            <p className="muted text-sm">المستند ده لسه ما اتوقّعش.</p>
          ) : (
            <ul className="space-y-3">
              {sigs.map((s: any) => {
                const chk = verifyBySig[s.id];
                return (
                  <li key={s.id} className="rounded-lg border p-3" style={{ borderColor: 'var(--line)' }}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold">{s.signerName}</div>
                        <div className="muted text-xs">{dt(s.signedAt)} · {s.method === 'TOUCH' ? 'توقيع باللمس' : s.method}</div>
                        <div className="muted mt-1 text-[11px]" style={{ wordBreak: 'break-all' }}>
                          بصمة المستند: {String(s.documentHash).slice(0, 24)}…
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {chk ? (
                          chk.matches ? (
                            <span className="pill pill-gold">المستند كما هو وقت التوقيع</span>
                          ) : (
                            <span className="pill">المستند اتغيّر بعد التوقيع</span>
                          )
                        ) : null}
                        <a href={`/api/signatures/${s.id}/stamped`} className="btn-ghost !px-3 !py-1 !text-xs">
                          النسخة الموقعة (PDF)
                        </a>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {isPdf ? (
            <div className="mt-4 border-t pt-4" style={{ borderColor: 'var(--line)' }}>
              <SignaturePad action={sign} />
            </div>
          ) : (
            <p className="muted mt-4 text-xs">التوقيع الإلكتروني بيدعم PDF بس حاليًا.</p>
          )}
        </div>
      </section>
      <section className="card card-pad">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="h-title">النص المستخرج (OCR)</h2>
          <form action={runOcrAction.bind(null, doc.id, id)}>
            <button className="btn-ghost !px-3 !py-1 !text-xs" type="submit">
              {doc.ocrStatus === 'done' ? 'أعد المسح الضوئي' : 'امسح المستند ضوئيًا'}
            </button>
          </form>
        </div>
        <p className="muted mt-0.5 text-xs">
          المسح بيشتغل على السيرفر (Tesseract) بالعربي والإنجليزي — مفيش أي خدمة خارجية. الحالة: {doc.ocrStatus ?? 'pending'}
        </p>
        {doc.ocrText ? (
          <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg p-3 text-xs" style={{ background: 'var(--soft)' }}>{doc.ocrText}</pre>
        ) : (
          <p className="muted mt-3 text-sm">مفيش نص مستخرج لحد دلوقتي.</p>
        )}
      </section>
    </div>
  );
}
