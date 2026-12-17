'use client';

import { useState } from 'react';

/** عارض صور داخلي بتكبير وتصغير، بيشتغل باللمس على الموبايل. */
export function ImageZoom({ src, alt }: { src: string; alt: string }) {
  const [zoom, setZoom] = useState(1);
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="p-8 text-center">
        <p className="font-bold" style={{ color: '#B3403A' }}>
          تعذر عرض الصورة
        </p>
        <a href={src.replace('/api/preview/', '/api/download/')} className="btn-gold mt-3 inline-flex">
          تحميل الملف
        </a>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center gap-2 border-b px-3 py-2" style={{ borderColor: 'var(--line)' }}>
        <button type="button" className="btn-ghost !px-2 !py-1 !text-xs" onClick={() => setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))}>
          تكبير +
        </button>
        <button type="button" className="btn-ghost !px-2 !py-1 !text-xs" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}>
          تصغير −
        </button>
        <span className="text-xs" style={{ color: 'var(--muted)' }}>
          {Math.round(zoom * 100)}%
        </span>
        <button type="button" className="btn-ghost !px-2 !py-1 !text-xs" onClick={() => setZoom(1)}>
          الحجم الأصلي
        </button>
      </div>
      <div className="overflow-auto p-4" style={{ background: 'var(--soft)', minHeight: '50vh' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          onError={() => setFailed(true)}
          style={{ width: `${zoom * 100}%`, maxWidth: zoom === 1 ? '100%' : 'none' }}
          className="mx-auto block rounded shadow-sm"
        />
      </div>
    </div>
  );
}
