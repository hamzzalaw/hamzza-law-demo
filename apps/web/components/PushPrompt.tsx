'use client';

import { useEffect, useState } from 'react';
import { currentPushState, enablePush } from '@/lib/push';

/**
 * بيسأل عن إذن الإشعارات بعد الدخول، مش أول ما الصفحة تفتح:
 * بيظهر كارت صغير بعد ٣ ثواني، ولو المستخدم رفض أو قفل الكارت مش بيرجع تاني.
 */
export function PushPrompt() {
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (localStorage.getItem('hl_push_prompt') === 'done') return;
    const timer = setTimeout(async () => {
      const state = await currentPushState();
      if (state === 'unsubscribed') setShow(true);
      else localStorage.setItem('hl_push_prompt', 'done');
    }, 3000);
    return () => clearTimeout(timer);
  }, []);

  async function accept() {
    setBusy(true);
    try {
      await enablePush();
    } catch {
      /* the settings page explains what failed */
    }
    localStorage.setItem('hl_push_prompt', 'done');
    setShow(false);
    setBusy(false);
  }

  function dismiss() {
    localStorage.setItem('hl_push_prompt', 'done');
    setShow(false);
  }

  if (!show) return null;
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2" style={{ background: 'var(--paper)', borderColor: 'var(--line)' }}>
      <div className="text-xs">
        <span className="font-bold">تنبيهات الجلسات على جهازك</span>{' '}
        <span className="muted">هنبعتلك تنبيه قبل الجلسة وقبل ميعاد الطعن.</span>
      </div>
      <div className="flex gap-2">
        <button type="button" className="btn-gold !px-3 !py-1 !text-xs" onClick={accept} disabled={busy}>
          {busy ? '...' : 'تفعيل'}
        </button>
        <button type="button" className="btn-ghost !px-3 !py-1 !text-xs" onClick={dismiss}>
          بعدين
        </button>
      </div>
    </div>
  );
}
