'use client';

import { useState } from 'react';
import { enqueueNote, newClientKey, pushNote } from '@/lib/offline-queue';

/**
 * كتابة ملاحظة على قضية — بتشتغل من غير نت: بتتحفظ على الجهاز الأول،
 * وبعدين تتجرّب تترفع. لو النت مقطوع بتفضل في الطابور وتترفع لما يرجع.
 */
export function OfflineNoteForm({ cases }: { cases: Array<{ id: string; label: string }> }) {
  const [caseId, setCaseId] = useState(cases[0]?.id ?? '');
  const [body, setBody] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'queued' | 'sent' | 'error'>('idle');
  const [message, setMessage] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!caseId || body.trim().length < 2) return;
    setState('saving');
    const note = {
      clientKey: newClientKey(),
      caseId,
      caseLabel: cases.find((c) => c.id === caseId)?.label ?? '',
      body: body.trim(),
      createdAt: new Date().toISOString(),
      status: 'pending' as const,
    };
    await enqueueNote(note);
    const res = await pushNote(note);
    if (res.ok) {
      setState('sent');
      setMessage('الملاحظة اتحفظت على السيرفر.');
      setBody('');
      return;
    }
    if (res.error === 'مفيش اتصال') {
      setState('queued');
      setMessage('مفيش نت — الملاحظة اتحفظت على الجهاز وهتترفع لوحدها لما النت يرجع.');
      setBody('');
      return;
    }
    setState('error');
    setMessage(res.error ?? 'حصلت مشكلة في الرفع');
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block">
        <span className="label">القضية</span>
        <select className="input" value={caseId} onChange={(e) => setCaseId(e.target.value)}>
          {cases.map((c) => (
            <option key={c.id} value={c.id}>{c.label}</option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="label">الملاحظة</span>
        <textarea className="input" rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="مثال: اتصلت بالموكل، طلب تأجيل المرافعة للجلسة الجاية" />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-gold" type="submit" disabled={state === 'saving' || body.trim().length < 2}>
          {state === 'saving' ? 'بيتحفظ…' : 'احفظ الملاحظة'}
        </button>
        {message ? (
          <span className="text-xs" style={{ color: state === 'error' ? '#B42318' : 'var(--muted)' }}>{message}</span>
        ) : null}
      </div>
    </form>
  );
}
