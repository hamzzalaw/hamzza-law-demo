import Link from 'next/link';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { apiSafe } from '@/lib/api';
import { Flash } from '@/components/ui';
import {
  startTwoFactorAction,
  enableTwoFactorAction,
  disableTwoFactorAction,
  regenerateRecoveryCodesAction,
  clearRecoveryCodesCookieAction,
} from '../actions';

export const dynamic = 'force-dynamic';

export default async function TwoFactorPage({ searchParams }: { searchParams: Promise<{ error?: string; codes?: string }> }) {
  const { error, codes: showCodes } = await searchParams;
  const jar = await cookies();
  const me = await apiSafe<any>('/auth/me');
  if (!me) redirect('/login');
  const status = await apiSafe<{ enabled: boolean; pending: boolean; recoveryCodesRemaining: number }>('/auth/2fa/status');
  const setup = await apiSafe<any>('/auth/2fa/setup');
  const freshCodes: string[] = (() => {
    const raw = jar.get('hl_2fa_codes')?.value;
    if (!raw) return [];
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  })();

  return (
    <div className="mx-auto max-w-2xl space-y-5 p-4 sm:p-6">
      <header>
        <div className="kicker">الأمان</div>
        <h1 className="display mt-2 text-[28px] sm:text-[34px]">التحقق بخطوتين</h1>
        <p className="muted mt-1">كود من موبايلك مع الباسورد، عشان حد ما يقدرش يدخل بحسابك لو الباسورد اتكشف.</p>
        {!status?.enabled ? (
          <p className="mt-2 rounded-lg px-3 py-2 text-sm" style={{ background: '#FBF3E2', color: '#7A5A12' }}>
            إجباري على حساب مدير المكتب: مش هتقدر تفتح أي شاشة تانية قبل ما تخلّص التفعيل.
          </p>
        ) : null}
      </header>

      <Flash error={error} />

      {showCodes && freshCodes.length > 0 ? (
        <section className="card card-pad" style={{ borderColor: 'var(--gold)' }}>
          <h2 className="h-title">أكواد الاسترجاع — شوفها مرة واحدة بس</h2>
          <p className="muted mt-1 text-sm">
            كل كود يشتغل مرة واحدة لو مش معاك الموبايل. اطبعها أو احفظها في مكان آمن، ومش هتظهر تاني.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2 font-mono text-sm sm:grid-cols-5">
            {freshCodes.map((c) => (
              <div key={c} className="rounded-lg border px-3 py-2 text-center" style={{ borderColor: 'var(--line)', background: 'var(--soft)' }}>
                {c}
              </div>
            ))}
          </div>
          <form action={clearRecoveryCodesCookieAction} className="mt-4">
            <button className="btn-gold" type="submit">حفظتهم — كمّل</button>
          </form>
        </section>
      ) : null}

      {status?.enabled ? (
        <>
          <section className="card card-pad">
            <h2 className="h-title">الحالة: شغّال</h2>
            <p className="muted mt-1 text-sm">
              حسابك محمي بكود من تطبيق المصادقة. باقي عندك {status.recoveryCodesRemaining} كود استرجاع مستخدمش.
            </p>
          </section>

          <section className="card card-pad">
            <h2 className="h-title">أكواد استرجاع جديدة</h2>
            <p className="muted mt-0.5 text-sm">لما الأكواد القديمة تخلص أو تضيع. الأكواد القديمة كلها هتتبطّل.</p>
            <form action={regenerateRecoveryCodesAction} className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label className="label">كود من تطبيق المصادقة</label>
                <input name="code" required inputMode="numeric" className="input text-center tracking-[0.3em]" placeholder="000000" maxLength={9} />
              </div>
              <button className="btn-ghost" type="submit">أصدر أكواد جديدة</button>
            </form>
          </section>

          <section className="card card-pad">
            <h2 className="h-title">إيقاف التحقق بخطوتين</h2>
            <p className="muted mt-0.5 text-sm">محتاج باسوردك وكود حالي (أو كود استرجاع) — عشان حد ما يقدرش يوقفه لوحده.</p>
            <form action={disableTwoFactorAction} className="mt-3 grid gap-3 sm:grid-cols-3 sm:items-end">
              <div>
                <label className="label">كلمة المرور</label>
                <input name="password" type="password" required className="input" autoComplete="current-password" />
              </div>
              <div>
                <label className="label">الكود</label>
                <input name="code" required inputMode="numeric" className="input text-center tracking-[0.3em]" placeholder="000000" maxLength={9} />
              </div>
              <button className="btn-ghost" type="submit" style={{ borderColor: '#B3403A', color: '#B3403A' }}>
                إيقاف
              </button>
            </form>
          </section>
        </>
      ) : setup?.pending ? (
        <section className="card card-pad">
          <h2 className="h-title">امسح الكود بتطبيق المصادقة</h2>
          <p className="muted mt-0.5 text-sm">
            افتح Google Authenticator أو Authy أو 1Password، اختار «إضافة حساب» وامسح الصورة. بعدها اكتب الكود اللي هيظهر.
          </p>
          <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row sm:items-start">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={setup.qr} alt="QR للتحقق بخطوتين" width={220} height={220} className="rounded-xl border" style={{ borderColor: 'var(--line)' }} />
            <div className="flex-1 space-y-2 text-sm">
              <div>
                <div className="label">أو اكتب السر بإيدك</div>
                <code className="mt-1 block break-all rounded-lg px-3 py-2 font-mono text-xs" style={{ background: 'var(--soft)' }}>
                  {setup.secret}
                </code>
              </div>
              <div className="muted text-xs">الحساب: {setup.account} · {setup.issuer}</div>
              <a href={setup.otpauth} className="text-xs font-semibold text-gold">فتح الرابط في تطبيق المصادقة ←</a>
            </div>
          </div>
          <form action={enableTwoFactorAction} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label className="label">الكود اللي في التطبيق</label>
              <input name="code" required inputMode="numeric" autoFocus className="input text-center tracking-[0.3em]" placeholder="000000" maxLength={9} />
            </div>
            <button className="btn-gold" type="submit">فعّل التحقق بخطوتين</button>
          </form>
        </section>
      ) : (
        <section className="card card-pad">
          <h2 className="h-title">مش مفعّل</h2>
          <p className="muted mt-1 text-sm">فعّله وهتاخد ١٠ أكواد استرجاع، وكل دخول بعد كده هيطلب كود من موبايلك.</p>
          <form action={startTwoFactorAction} className="mt-3">
            <button className="btn-gold" type="submit">ابدأ التفعيل</button>
          </form>
        </section>
      )}

      {status?.enabled ? <Link href="/settings" className="text-sm font-semibold text-gold">رجوع للإعدادات ←</Link> : null}
    </div>
  );
}
