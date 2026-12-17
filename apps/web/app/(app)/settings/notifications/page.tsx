import Link from 'next/link';
import { apiSafe } from '@/lib/api';
import { Flash } from '@/components/ui';
import { saveChannelAction, retryDeliveryAction } from '../../../actions';

export const dynamic = 'force-dynamic';

const LABEL: Record<string, string> = { EMAIL: 'إيميل (SMTP)', SMS: 'رسائل SMS', WHATSAPP: 'واتساب' };
const STATUS_LABEL: Record<string, string> = { SENT: 'اتبعت', FAILED: 'فشل', SKIPPED: 'اتخطى (القناة متوقفة)', QUEUED: 'في الطابور' };

export default async function NotificationChannelsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { ok, error } = await searchParams;
  const [channels, deliveries] = await Promise.all([
    apiSafe<any[]>('/notifications/channels'),
    apiSafe<any[]>('/notifications/deliveries'),
  ]);

  return (
    <div className="space-y-5">
      <header>
        <div className="kicker">الإعدادات · الإشعارات</div>
        <h1 className="display mt-2 text-[28px] sm:text-[34px]">قنوات الإرسال</h1>
        <p className="muted mt-1">
          الإشعارات بتتسجل دايمًا داخل النظام. لو ظبطت قناة هنا، بتتبعت كمان على الإيميل أو الموبايل. مفيش مزود مدفوع متثبت — بتحط إعدادات المزود اللي إنت مشترك فيه.
        </p>
      </header>

      <Flash ok={ok} error={error} />

      {(channels ?? []).map((c: any) => (
        <section key={c.channel} className="card card-pad">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="h-title">{LABEL[c.channel] ?? c.channel}</h2>
            <span className="pill" style={c.enabled ? { background: '#E7F3EA', color: '#1F6B3B' } : undefined}>
              {c.enabled ? 'مفعّلة' : 'متوقفة'}
            </span>
          </div>
          <p className="muted mt-0.5 text-sm">
            {c.configured ? 'الإعدادات محفوظة.' : 'لسه مش مضبوطة.'} {c.hasSecret ? 'فيه مفتاح/باسورد محفوظ.' : ''}
          </p>
          <form action={saveChannelAction} className="mt-3 grid gap-3 sm:grid-cols-3">
            <input type="hidden" name="channel" value={c.channel} />
            {c.channel === 'EMAIL' ? (
              <>
                <label className="block"><span className="label">خادم SMTP</span><input name="host" defaultValue={c.host ?? ''} className="input" dir="ltr" placeholder="smtp.example.com" /></label>
                <label className="block"><span className="label">المنفذ</span><input name="port" type="number" defaultValue={587} className="input" dir="ltr" /></label>
                <label className="block"><span className="label">المُرسل (From)</span><input name="from" defaultValue={c.from ?? ''} className="input" dir="ltr" placeholder="office@hamzza-demo.example.com" /></label>
                <label className="block"><span className="label">المستخدم</span><input name="user" className="input" dir="ltr" autoComplete="off" /></label>
                <label className="block"><span className="label">الباسورد (سيبه فاضي للإبقاء على القديم)</span><input name="pass" type="password" className="input" dir="ltr" autoComplete="new-password" /></label>
              </>
            ) : (
              <>
                <label className="block sm:col-span-2"><span className="label">رابط المزوّد</span><input name="url" defaultValue={c.url ?? ''} className="input" dir="ltr" placeholder="https://provider.example/send" /></label>
                <label className="block"><span className="label">الطريقة</span>
                  <select name="method" className="input" defaultValue="POST"><option value="POST">POST</option><option value="PUT">PUT</option></select>
                </label>
                <label className="block sm:col-span-3"><span className="label">قالب الرسالة (JSON) — استخدم {'{{to}}'} و{'{{body}}'}</span>
                  <input name="bodyTemplate" className="input font-mono text-xs" dir="ltr" defaultValue={'{"to":"{{to}}","message":"{{body}}"}'} />
                </label>
                <label className="block sm:col-span-3"><span className="label">هيدرز المزوّد (JSON)</span>
                  <input name="headersJson" className="input font-mono text-xs" dir="ltr" placeholder='{"Authorization":"Bearer ..."}' />
                </label>
              </>
            )}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="enabled" value="true" defaultChecked={c.enabled} /> <span>مفعّلة</span>
            </label>
            <div className="flex items-end sm:col-span-2"><button className="btn-gold" type="submit">حفظ الإعدادات</button></div>
          </form>
        </section>
      ))}

      <section className="card overflow-hidden">
        <div className="border-b px-5 py-4" style={{ borderColor: 'var(--line)' }}><h2 className="h-title">سجل الإرسال</h2></div>
        {(deliveries ?? []).length === 0 ? (
          <p className="muted px-5 py-6 text-sm">مفيش محاولات إرسال لسه.</p>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>الوقت</th><th>القناة</th><th>إلى</th><th>النص</th><th>الحالة</th><th></th></tr></thead>
              <tbody>
                {(deliveries ?? []).slice(0, 40).map((d: any) => (
                  <tr key={d.id}>
                    <td className="text-xs">{new Date(d.createdAt).toLocaleString('ar-EG')}</td>
                    <td className="text-xs">{LABEL[d.channel] ?? d.channel}</td>
                    <td className="text-xs" dir="ltr">{d.toAddress}</td>
                    <td className="text-xs">{d.body.slice(0, 60)}</td>
                    <td>
                      <span className="pill" style={d.status === 'SENT' ? { background: '#E7F3EA', color: '#1F6B3B' } : d.status === 'FAILED' ? { background: '#FBEAE9', color: '#B3403A' } : undefined}>
                        {STATUS_LABEL[d.status] ?? d.status}
                      </span>
                      {d.error ? <div className="muted text-[10px]">{d.error}</div> : null}
                    </td>
                    <td>
                      {d.status !== 'SENT' ? (
                        <form action={retryDeliveryAction}>
                          <input type="hidden" name="id" value={d.id} />
                          <button className="text-xs font-semibold text-gold" type="submit">أعد المحاولة</button>
                        </form>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Link href="/settings" className="text-sm font-semibold text-gold">رجوع للإعدادات ←</Link>
    </div>
  );
}
