import Link from 'next/link';
import { STATUS_LABEL, STATUS_STYLE } from '@/lib/format';

export function StatusBadge({ status }: { status: string }) {
  return <span className={`badge ${STATUS_STYLE[status] ?? 'bg-slate-100 text-slate-600'}`}>{STATUS_LABEL[status] ?? status}</span>;
}

export function StatCard({ label, value, hint, href, tone = 'navy' }: { label: string; value: number | string; hint?: string; href?: string; tone?: 'navy' | 'gold' | 'ok' | 'warn' | 'danger' }) {
  const tones: Record<string, string> = {
    navy: 'text-navy',
    gold: 'text-gold',
    ok: 'text-ok',
    warn: 'text-warn',
    danger: 'text-danger',
  };
  const inner = (
    <div className="card card-pad h-full transition hover:shadow-md">
      <div className="muted">{label}</div>
      <div className={`mt-1 text-2xl font-bold ${tones[tone]}`}>{value}</div>
      {hint ? <div className="mt-1 text-xs text-slate-400">{hint}</div> : null}
    </div>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}

export function Section({ title, action, children, id }: { title: string; action?: React.ReactNode; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="card">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <h2 className="h-title">{title}</h2>
        {action}
      </div>
      <div className="card-pad">{children}</div>
    </section>
  );
}

export function Flash({ ok, error }: { ok?: string; error?: string }) {
  if (!ok && !error) return null;
  return (
    <div className={`rounded-lg border px-4 py-3 text-sm ${error ? 'border-danger/30 bg-red-50 text-danger' : 'border-ok/30 bg-emerald-50 text-ok'}`}>
      {error ?? ok}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-4 py-8 text-center text-sm" style={{ background: 'var(--soft)', color: 'var(--muted)' }}>
      {children}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-slate-400">{hint}</span> : null}
    </label>
  );
}
