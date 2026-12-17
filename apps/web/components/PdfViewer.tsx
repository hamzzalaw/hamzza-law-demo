'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type PdfDoc = any;

/**
 * عارض PDF مبني على pdf.js مستضاف محليًا (/pdfjs) — بيتحمّل lazy أول ما الصفحة تفتح.
 * بيشتغل على الموبايل من غير ما نعتمد على عارض المتصفح (أندرويد بتحمّل الملف وسفاري بيعرض صفحة واحدة).
 */
export function PdfViewer({ src, title, downloadHref }: { src: string; title: string; downloadHref: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const docRef = useRef<PdfDoc>(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [rotate, setRotate] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [rendering, setRendering] = useState(false);

  // تحميل pdf.js مرة واحدة عند الحاجة
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // @ts-expect-error -- موديول بيتحمّل من /public وقت التشغيل، مش من الحزمة
        const pdfjs = await import(/* webpackIgnore: true */ '/pdfjs/pdf.min.mjs');
        if (cancelled) return;
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
        const doc = await pdfjs.getDocument({ url: src, withCredentials: true }).promise;
        if (cancelled) return;
        docRef.current = doc;
        setPages(doc.numPages);
        setStatus('ready');
      } catch (e: any) {
        if (cancelled) return;
        setStatus('error');
        setMessage(e?.message ?? 'تعذر تحميل الملف');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [src]);

  const render = useCallback(async () => {
    const doc = docRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas) return;
    setRendering(true);
    try {
      const pdfPage = await doc.getPage(page);
      const base = pdfPage.getViewport({ scale: 1, rotation: rotate });
      const maxWidth = Math.min(window.innerWidth - 60, 980);
      const fit = maxWidth / base.width;
      const viewport = pdfPage.getViewport({ scale: fit * zoom, rotation: rotate });
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.floor(viewport.width * ratio);
      canvas.height = Math.floor(viewport.height * ratio);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      await pdfPage.render({ canvasContext: ctx, viewport, transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined }).promise;
    } catch (e: any) {
      setStatus('error');
      setMessage(e?.message ?? 'تعذر عرض الصفحة');
    } finally {
      setRendering(false);
    }
  }, [page, zoom, rotate]);

  useEffect(() => {
    if (status === 'ready') void render();
  }, [status, render]);

  if (status === 'error') {
    return (
      <div className="p-8 text-center">
        <p className="font-bold" style={{ color: '#B3403A' }}>
          تعذر عرض الملف داخل الصفحة
        </p>
        <p className="muted mt-1 text-xs">{message}</p>
        <a href={downloadHref} className="btn-gold mt-3 inline-flex">
          تحميل الملف
        </a>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2" style={{ borderColor: 'var(--line)' }}>
        <button type="button" className="btn-ghost !px-2 !py-1 !text-xs" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}>
          ‹ السابق
        </button>
        <span className="text-xs" style={{ color: 'var(--muted)' }}>
          صفحة {page} من {pages || '…'}
        </span>
        <button type="button" className="btn-ghost !px-2 !py-1 !text-xs" onClick={() => setPage((p) => Math.min(pages || 1, p + 1))} disabled={page >= pages}>
          التالي ›
        </button>
        <span className="mx-1 h-4 w-px" style={{ background: 'var(--line)' }} />
        <button type="button" className="btn-ghost !px-2 !py-1 !text-xs" onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))}>
          تكبير +
        </button>
        <button type="button" className="btn-ghost !px-2 !py-1 !text-xs" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}>
          تصغير −
        </button>
        <span className="text-xs" style={{ color: 'var(--muted)' }}>
          {Math.round(zoom * 100)}%
        </span>
        <button type="button" className="btn-ghost !px-2 !py-1 !text-xs" onClick={() => setRotate((r) => (r + 90) % 360)}>
          دوران
        </button>
        <span className="mx-1 h-4 w-px" style={{ background: 'var(--line)' }} />
        <button type="button" className="btn-ghost !px-2 !py-1 !text-xs" onClick={() => window.print()}>
          طباعة
        </button>
        <a href={downloadHref} className="btn-gold !px-2 !py-1 !text-xs">
          تحميل
        </a>
        {rendering ? (
          <span className="text-[11px]" style={{ color: 'var(--muted)' }}>
            … جاري الرسم
          </span>
        ) : null}
      </div>

      <div className="overflow-auto p-4" style={{ background: 'var(--soft)', minHeight: '60vh' }}>
        {status === 'loading' ? <p className="muted text-center text-sm">جاري تحميل المستند…</p> : null}
        <canvas ref={canvasRef} className="mx-auto block rounded shadow-sm" aria-label={title} />
      </div>
    </div>
  );
}
