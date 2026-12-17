import Link from 'next/link';
import { notFound } from 'next/navigation';
import { apiSafe } from '@/lib/api';

export const dynamic = 'force-dynamic';

const METHOD_LABEL: Record<string, string> = { CASH: 'نقدي', BANK: 'بنك', TRANSFER: 'تحويل', CHEQUE: 'شيك' };

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await apiSafe<any>(`/finance/payments/${id}`);
  if (!p) notFound();
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="card card-pad">
        <div className="text-center">
          <div className="kicker">HAMZZA LAW</div>
          <h1 className="display mt-1 text-2xl">إيصال استلام</h1>
          <p className="muted mt-1 text-sm">رقم الإيصال: <span dir="ltr" className="font-semibold">{p.receiptNo}</span></p>
        </div>
        <dl className="mt-5 space-y-2 text-sm">
          <Row label="التاريخ" value={new Date(p.paidAt).toLocaleString('ar-EG')} />
          <Row label="البيان" value={`${p.feeTitle} (${p.feeKind === 'FEE' ? 'أتعاب' : 'مصروف'})`} />
          {p.clientName ? <Row label="الموكل" value={p.clientName} /> : null}
          {p.caseNumber ? <Row label="القضية" value={p.caseNumber} /> : null}
          <Row label="طريقة الدفع" value={METHOD_LABEL[p.method] ?? p.method} />
          {p.notes ? <Row label="ملاحظات" value={p.notes} /> : null}
          <Row label="سجّلها" value={p.recordedBy ?? '—'} />
        </dl>
        <div className="mt-5 rounded-xl border p-4 text-center" style={{ borderColor: 'var(--gold)', background: 'var(--soft)' }}>
          <div className="muted text-xs">المبلغ المستلم</div>
          <div dir="ltr" className="display text-3xl">{new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2 }).format(p.amount)} <span className="text-base">جنيه</span></div>
        </div>
        <p className="muted mt-4 text-center text-[11px]">إيصال إلكتروني من نظام HAMZZA LAW — كل الدفعات مسجلة في سجل التدقيق.</p>
      </div>
      <div className="flex justify-between text-sm">
        <Link href="/finance" className="font-semibold text-gold">رجوع للمالية ←</Link>
        <span className="muted text-xs">للطباعة: Ctrl+P</span>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 border-b pb-2" style={{ borderColor: 'var(--line)' }}>
      <dt className="muted">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}
