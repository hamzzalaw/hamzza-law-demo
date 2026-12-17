'use client';

import { useCallback, useEffect, useState } from 'react';
import { listNotes, pushNote, removeNote, updateNote, type QueuedNote } from '@/lib/offline-queue';

/**
 * طابور المزامنة: بيقرا الملاحظات المحفوظة على الجهاز، وبيحاول يرفعها لما يكون في نت.
 */
export function SyncQueuePanel() {
  const [rows, setRows] = useState<QueuedNote[]>([]);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [lastResult, setLastResult] = useState('');

  const refresh = useCallback(async () => {
    setRows(await listNotes());
  }, []);

  const flush = useCallback(async () => {
    setBusy(true);
    const all = await listNotes();
    let sent = 0;
    let failed = 0;
    for (const note of all) {
      if (note.status === 'sent') continue;
      const res = await pushNote(note);
      if (res.ok) {
        await removeNote(note.clientKey);
        sent += 1;
      } else {
        failed += 1;
        await updateNote({ ...note, status: res.error === 'مفيش اتصال' ? 'pending' : 'error', error: res.error });
      }
    }
    await refresh();
    setBusy(false);
    setLastResult(
      sent === 0 && failed === 0
        ? 'مفيش حاجة مستنية تترفع'
        : `اترفع ${sent}${failed ? ` · فشل ${failed}` : ''}`,
    );
  }, [refresh]);

  useEffect(() => {
    setOnline(navigator.onLine);
    void refresh();
    const on = () => {
      setOnline(true);
      void flush();
    };
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, [refresh, flush]);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-gold" type="button" onClick={flush} disabled={busy || !online || rows.length === 0}>
          {busy ? 'بيزامن…' : 'زامن دلوقتي'}
        </button>
        <span className="muted text-xs">
          {online ? 'النت شغال' : 'مفيش نت — كل حاجة بتتحفظ على الجهاز'} · {rows.length} ملاحظة في الطابور
        </span>
        {lastResult ? <span className="text-xs font-semibold" style={{ color: '#8A6A21' }}>{lastResult}</span> : null}
      </div>

      {rows.length === 0 ? (
        <p className="muted mt-3 text-sm">مفيش ملاحظات مستنية — كل اللي اتكتب اترفع.</p>
      ) : (
        <ul className="mt-3 divide-y" style={{ borderColor: 'var(--line)' }}>
          {rows.map((r) => (
            <li key={r.clientKey} className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm">
              <div>
                <div className="font-semibold">{r.caseLabel || r.caseId}</div>
                <p className="muted mt-0.5 text-xs">{r.body}</p>
                <div className="muted mt-0.5 text-[11px]">
                  {new Date(r.createdAt).toLocaleString('ar-EG')} · {r.status === 'error' ? `فشل: ${r.error ?? ''}` : 'مستنية الرفع'}
                </div>
              </div>
              <button
                type="button"
                className="text-xs font-semibold"
                style={{ color: '#8A6A21' }}
                onClick={async () => {
                  await removeNote(r.clientKey);
                  await refresh();
                }}
              >
                امسح من الجهاز
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
