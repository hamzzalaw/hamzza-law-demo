'use client';

import { useEffect, useState } from 'react';
import { currentPushState, disablePush, enablePush, PushState } from '@/lib/push';

const LABEL: Record<PushState, string> = {
  unsupported: 'المتصفح ده مش بيدعم الإشعارات',
  blocked: 'الإشعارات مرفوضة من إعدادات المتصفح',
  subscribed: 'الإشعارات مفعّلة على الجهاز ده',
  unsubscribed: 'الإشعارات مش مفعّلة',
};

export function PushToggle({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<PushState>('unsubscribed');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    currentPushState().then(setState).catch(() => setState('unsupported'));
  }, []);

  async function toggle() {
    setBusy(true);
    setMsg(null);
    try {
      const next = state === 'subscribed' ? await disablePush() : await enablePush();
      setState(next);
      setMsg(next === 'subscribed' ? 'اتفعّلت. هنبعتلك إشعار تجريبي دلوقتي.' : 'اتقفلت على الجهاز ده.');
      if (next === 'subscribed') {
        const res = await fetch('/api/push/test', { method: 'POST' });
        const body = await res.json();
        setMsg(body?.sent ? 'الإشعار التجريبي اتبعت — المفروض يظهر خلال ثواني.' : 'الاشتراك اتسجل بس الإرسال مرجّع ٠ — راجع السيرفر.');
      }
    } catch (e: any) {
      setMsg(e?.message ?? 'حصلت مشكلة في تفعيل الإشعارات');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={compact ? '' : 'card card-pad'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-bold">إشعارات المتصفح والموبايل</div>
          <div className="muted mt-0.5">{LABEL[state]}</div>
        </div>
        <button
          type="button"
          onClick={toggle}
          disabled={busy || state === 'unsupported' || state === 'blocked'}
          className={state === 'subscribed' ? 'btn-ghost' : 'btn-gold'}
        >
          {busy ? '...' : state === 'subscribed' ? 'إيقاف الإشعارات' : 'تفعيل الإشعارات'}
        </button>
      </div>
      {msg ? <p className="mt-2 text-xs" style={{ color: 'var(--muted)' }}>{msg}</p> : null}
    </div>
  );
}
