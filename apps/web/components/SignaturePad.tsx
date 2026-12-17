'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * لوحة توقيع باللمس أو الماوس. بترسم على canvas وتبعث الصورة كـ PNG (data URL)
 * في حقل مخفي جوه الفورم، فالبيانات بتروح للسيرفر مع نفس الفورم.
 */
export function SignaturePad({ action }: { action: (formData: FormData) => void }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [image, setImage] = useState('');
  const [drawn, setDrawn] = useState(false);
  const [name, setName] = useState('');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.round(rect.width * ratio);
    canvas.height = Math.round(rect.height * ratio);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0B1F3A';
  }, []);

  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function start(e: React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    const ctx = e.currentTarget.getContext('2d');
    if (!ctx) return;
    const p = point(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    setDrawn(true);
  }

  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.buttons === 0) return;
    const ctx = e.currentTarget.getContext('2d');
    if (!ctx) return;
    const p = point(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }

  function end() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setImage(canvas.toDataURL('image/png'));
  }

  function clear() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setDrawn(false);
    setImage('');
  }

  return (
    <form action={action} className="mt-3 space-y-3">
      <label className="block">
        <span className="label">اسم الموقّع *</span>
        <input
          name="signerName"
          className="input"
          required
          minLength={3}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="الاسم كما يظهر في المستند"
        />
      </label>

      <div>
        <span className="label">التوقيع باللمس</span>
        <canvas
          ref={canvasRef}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerLeave={end}
          className="mt-1 block h-40 w-full touch-none rounded-lg border"
          style={{ borderColor: 'var(--line)', background: '#fff' }}
        />
        <div className="mt-2 flex items-center gap-3">
          <button type="button" className="btn-ghost !px-3 !py-1 !text-xs" onClick={clear}>
            امسح التوقيع
          </button>
          <span className="muted text-xs">{drawn ? 'التوقيع جاهز — اضغط «وقّع المستند»' : 'ارسم توقيعك بإصبعك أو بالماوس داخل المربع'}</span>
        </div>
      </div>

      <input type="hidden" name="image" value={image} />
      <button className="btn-gold" type="submit" disabled={!drawn || image.length < 100 || name.trim().length < 3}>
        وقّع المستند
      </button>
    </form>
  );
}
