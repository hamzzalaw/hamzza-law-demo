import Link from 'next/link';
import { apiSafe } from '@/lib/api';
import { PushToggle } from '@/components/PushToggle';
import { Flash } from '@/components/ui';
import { setSecurityStepAction, logoutAllDevicesAction, revokeDeviceAction, saveAccessAction, issueOtpAction } from '../../actions';
import { AccessToggles } from '@/components/AccessToggles';
import { dt } from '@/lib/format';

export const dynamic = 'force-dynamic';

function CheckBox({ checked, locked }: { checked: boolean; locked?: boolean }) {
  return (
    <span
      aria-hidden
      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-sm font-bold"
      style={{
        borderColor: checked ? 'var(--gold)' : 'var(--line)',
        background: checked ? 'linear-gradient(135deg,#D7B368,#B98F3C)' : 'transparent',
        color: checked ? '#1E1707' : 'transparent',
        opacity: locked ? 0.85 : 1,
      }}
    >
      ✓
    </span>
  );
}

function SecurityRow(props: {
  title: string;
  note?: string;
  checked: boolean;
  locked?: boolean;
  actionKey?: string;
  next?: boolean;
  extra?: React.ReactNode;
}) {
  const { title, note, checked, locked, actionKey, next, extra } = props;
  const body = (
    <>
      <div>
        <div className="text-sm font-semibold">
          {title}
          {locked ? <span className="muted mr-2 text-[11px]">(مقفول)</span> : null}
        </div>
        {note ? <div className="muted text-xs">{note}</div> : null}
        {extra ? <div className="mt-1">{extra}</div> : null}
      </div>
      <div className="flex items-center gap-3">
        {locked || !actionKey ? (
          <CheckBox checked={checked} locked={locked} />
        ) : (
          <button type="submit" aria-label={`${next ? 'شغّل' : 'وقّف'} ${title}`} aria-pressed={checked} title={next ? 'شغّل' : 'وقّف'}>
            <CheckBox checked={checked} />
          </button>
        )}
      </div>
    </>
  );

  if (locked || !actionKey) {
    return <li className="flex items-center justify-between gap-3 py-3">{body}</li>;
  }
  return (
    <li>
      <form action={setSecurityStepAction} className="flex items-center justify-between gap-3 py-3">
        <input type="hidden" name="key" value={actionKey} />
        <input type="hidden" name="enabled" value={String(!!next)} />
        {body}
      </form>
    </li>
  );
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; all?: string }> }) {
  const { ok, error, all } = await searchParams;
  const [me, subs, pushStatus, sec] = await Promise.all([
    apiSafe<any>('/auth/me'),
    apiSafe<any[]>('/push/subscriptions'),
    apiSafe<{ enabled: boolean }>('/push/public-key'),
    apiSafe<any>('/auth/security'),
  ]);
  const showAll = all === '1' && sec?.role === 'ADMIN';
  const devices = (await apiSafe<any[]>(`/auth/security/devices${showAll ? '?all=1' : ''}`)) ?? [];
  const access = await apiSafe<any>('/settings/access');
  const pendingOtps = (await apiSafe<any[]>('/settings/access/otp')) ?? [];

  return (
    <div className="space-y-5">
      <header>
        <div className="kicker">الإعدادات</div>
        <h1 className="display mt-2 text-[28px] sm:text-[34px]">إعدادات الحساب</h1>
        <p className="muted mt-1">الأمان والتنبيهات والمظهر وبيانات الحساب.</p>
      </header>

      <Flash ok={ok} error={error} />

      <section className="card card-pad">
        <h2 className="h-title">طرق الدخول والتسجيل</h2>
        <p className="muted mt-0.5">
          كل طريقة ليها مفتاح لوحدها. القاعدة الأمنية: النظام بيرفض تقفيل آخر طريقة مفتوحة، عشان محدش يقفل الباب على نفسه.
        </p>
        {access ? (
          <div className="mt-3">
            <AccessToggles initial={access} action={saveAccessAction} />
          </div>
        ) : (
          <p className="muted mt-3 text-sm">محتاج صلاحية إعدادات عشان تشوف القسم ده.</p>
        )}
        {pendingOtps.length > 0 ? (
          <div className="mt-5 border-t pt-4" style={{ borderColor: 'var(--line)' }}>
            <h3 className="text-sm font-bold">أكواد الدخول بالموبايل الشغالة</h3>
            <p className="muted mt-0.5 text-xs">مفيش مزوّد SMS متوصل — الكود بيظهر هنا وتقولّه للموظف بنفسك.</p>
            <ul className="mt-2 space-y-1 text-sm">
              {pendingOtps.map((o: any) => (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2" style={{ borderColor: 'var(--line)' }}>
                  <span>{o.user} {o.phone ? `· ${o.phone}` : ''}</span>
                  <span className="font-mono text-base font-bold text-gold">{o.code}</span>
                  <span className="muted text-xs">ينتهي {dt(o.expiresAt)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <section className="card card-pad">
        <h2 className="h-title">خطوات الأمان</h2>
        <p className="muted mt-0.5">الحالة اللي تحت دي من السيرفر مباشرة. العلامة = الخطوة شغالة.</p>
        <ul className="mt-3 divide-y" style={{ borderColor: 'var(--line)' }}>
          <SecurityRow title="كلمة المرور" note={sec?.password?.note ?? 'أساسي — مينفعش يتوقف'} checked locked />
          <SecurityRow
            title="التحقق بخطوتين"
            note={sec?.twoFactor?.note ?? '—'}
            checked={!!sec?.twoFactor?.enabled}
            locked={!!sec?.twoFactor?.locked}
            actionKey="twoFactor"
            next={!sec?.twoFactor?.enabled}
          />
          <SecurityRow
            title="أكواد الاسترجاع"
            note={
              sec?.recoveryCodes?.available
                ? `${sec?.recoveryCodes?.remaining ?? 0} كود لسه مستخدمش — ${sec?.recoveryCodes?.note ?? ''}`
                : sec?.recoveryCodes?.note ?? '—'
            }
            checked={!!sec?.recoveryCodes?.enabled}
            locked={!sec?.recoveryCodes?.available}
            actionKey="recoveryCodes"
            next={!sec?.recoveryCodes?.enabled}
          />
          <SecurityRow
            title="القفل بعد المحاولات الفاشلة"
            note={sec?.lockout?.note ?? '—'}
            checked={!!sec?.lockout?.enabled}
            actionKey="lockout"
            next={!sec?.lockout?.enabled}
          />
          <li className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <div className="text-sm font-semibold">الخروج من كل الأجهزة</div>
              <div className="muted text-xs">
                {sec?.sessions?.active ?? 0} جلسة مفتوحة دلوقتي — الزرار بيقفل كل الأجهزة ما عدا الجهاز اللي إنت عليه.
              </div>
            </div>
            <form action={logoutAllDevicesAction}>
              <button className="btn-ghost text-xs" type="submit">
                اخرج من كل الأجهزة
              </button>
            </form>
          </li>
          <SecurityRow
            title="سجل الدخول"
            note={sec?.loginAudit?.note ?? '—'}
            checked={!!sec?.loginAudit?.enabled}
            actionKey="loginAudit"
            next={!sec?.loginAudit?.enabled}
            extra={
              <Link href="/audit" className="text-xs font-semibold text-gold">
                افتح السجل ←
              </Link>
            }
          />
        </ul>
      </section>

      <section className="card card-pad">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="h-title">الأجهزة</h2>
            <p className="muted mt-0.5">
              {showAll ? 'كل الأجهزة اللي دخلت من أي حساب (آخر ٣٠ يوم).' : 'الأجهزة اللي دخلت على حسابك (آخر ٣٠ يوم).'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {sec?.role === 'ADMIN' ? (
              <Link href={showAll ? '/settings' : '/settings?all=1'} className="text-xs font-semibold text-gold">
                {showAll ? 'أجهزتي أنا بس ←' : 'أجهزة كل المستخدمين ←'}
              </Link>
            ) : null}
            <form action={logoutAllDevicesAction}>
              <button className="btn-ghost text-xs" type="submit">اخرج من كل الأجهزة التانية</button>
            </form>
          </div>
        </div>
        {devices.length === 0 ? (
          <p className="muted mt-3 text-sm">مفيش أجهزة مسجّلة.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {devices.map((d: any) => (
              <li
                key={d.id}
                className="flex flex-col gap-2 rounded-lg border px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                style={{ borderColor: d.current ? 'var(--gold)' : 'var(--line)', background: d.current ? 'var(--soft)' : 'transparent' }}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                    <span>{d.kind} · {d.browser}</span>
                    <span className="muted text-xs">{d.os}</span>
                    {d.current ? (
                      <span className="rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: 'var(--gold)', color: '#1E1707' }}>
                        ده الجهاز اللي أنت عليه دلوقتي
                      </span>
                    ) : null}
                    <span
                      className="rounded-full px-2 py-0.5 text-[11px] font-bold"
                      style={
                        d.status === 'active'
                          ? { background: '#E7F3EA', color: '#1F6B3B' }
                          : { background: '#F1EFEA', color: '#6B6558' }
                      }
                    >
                      {d.status === 'active' ? 'نشط' : 'انتهت'}
                    </span>
                  </div>
                  <div className="muted mt-0.5 text-xs">
                    {showAll ? `${d.user} (${d.username}) · ` : ''}
                    آخر ظهور {new Date(d.lastSeenAt).toLocaleString('ar-EG')} · بدأت {new Date(d.createdAt).toLocaleString('ar-EG')}
                  </div>
                  {d.ip ? (
                    <div className="muted mt-0.5 text-[11px]" dir="ltr" style={{ opacity: 0.75 }}>
                      IP: {d.ip}
                    </div>
                  ) : null}
                </div>
                {d.status === 'active' && !d.current ? (
                  <form action={revokeDeviceAction} className="shrink-0">
                    <input type="hidden" name="id" value={d.id} />
                    <button
                      type="submit"
                      className="font-semibold"
                      style={{
                        color: '#B3403A',
                        border: '1px solid #B3403A',
                        borderRadius: 8,
                        padding: '7px 16px',
                        display: 'inline-block',
                        whiteSpace: 'nowrap',
                        lineHeight: 1.7,
                        fontSize: 13,
                      }}
                    >
                      اخرج من الجهاز ده
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card card-pad">
        <h2 className="h-title">الأدوار والصلاحيات</h2>
        <p className="muted mt-0.5">إنشاء أدوار مخصصة وتحديد صلاحياتها، وصلاحيات كل مستخدم على حدة.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/settings/roles" className="btn-ghost text-xs">الأدوار</Link>
          <Link href="/settings/users?tab=permissions" className="btn-ghost text-xs">صلاحيات المستخدمين</Link>
          <Link href="/import" className="btn-ghost text-xs">استيراد من Excel</Link>
          <Link href="/settings/branches" className="btn-ghost text-xs">الفروع</Link>
          <Link href="/settings/notifications" className="btn-ghost text-xs">قنوات الإشعارات</Link>
        </div>
      </section>

      <PushToggle />

      <section className="card card-pad">
        <h2 className="h-title">الأجهزة المشتركة في الإشعارات</h2>
        <p className="muted mt-0.5">كل جهاز أو متصفح فعّلت عليه الإشعارات بيظهر هنا.</p>
        {(subs ?? []).length === 0 ? (
          <p className="muted mt-3 text-sm">مفيش أجهزة مسجّلة لحد دلوقتي.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {(subs ?? []).map((s: any) => (
              <li key={s.id} className="rounded-lg border px-3 py-2 text-xs" style={{ borderColor: 'var(--line)' }}>
                <div className="font-semibold">{s.userAgent ?? 'جهاز غير معروف'}</div>
                <div style={{ color: 'var(--muted)' }}>
                  اتسجل {new Date(s.createdAt).toLocaleDateString('ar-EG')} · آخر استخدام{' '}
                  {s.lastUsedAt ? new Date(s.lastUsedAt).toLocaleString('ar-EG') : 'لسه'}
                </div>
              </li>
            ))}
          </ul>
        )}
        {pushStatus && !pushStatus.enabled ? (
          <p className="mt-3 text-xs" style={{ color: '#B3403A' }}>
            مفاتيح VAPID مش متظبطة على السيرفر، فالإرسال متوقف.
          </p>
        ) : null}
      </section>

      <section className="card card-pad">
        <h2 className="h-title">المظهر</h2>
        <p className="muted mt-0.5">الوضع النهاري أو الليلي بيتحفظ على حسابك، والتبديل من الشريط الجانبي.</p>
      </section>

      <section className="card card-pad">
        <h2 className="h-title">الحساب</h2>
        <p className="muted mt-0.5">
          {me?.fullNameAr} — {me?.jobTitle ?? '—'}
        </p>
      </section>

      <Link href="/notifications" className="text-sm font-semibold text-gold">
        كل التنبيهات ←
      </Link>
    </div>
  );
}
