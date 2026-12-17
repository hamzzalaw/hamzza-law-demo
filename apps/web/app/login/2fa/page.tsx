import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { verifyTwoFactorAction, cancelTwoFactorAction } from '../../actions';
import { Flash } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function TwoFactorLoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const jar = await cookies();
  if (!jar.get('hl_2fa')?.value) redirect('/login');

  return (
    <main className="flex min-h-screen items-center justify-center bg-navy px-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center text-white">
          <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-white/10 text-3xl">🔐</div>
          <h1 className="text-2xl font-bold">خطوة تحقق إضافية</h1>
          <p className="mt-1 text-sm text-white/60">افتح تطبيق المصادقة على موبايلك واكتب الكود اللي ظاهر دلوقتي.</p>
        </div>
        <form action={verifyTwoFactorAction} className="card card-pad space-y-4">
          <div>
            <label className="label">كود التحقق</label>
            <input
              name="code"
              type="text"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              className="input text-center text-2xl tracking-[0.4em]"
              placeholder="000000"
              maxLength={9}
            />
            <p className="muted mt-2 text-xs">لو مش معاك الموبايل، اكتب كود استرجاع بدل الكود (شكله XXXX-XXXX).</p>
          </div>
          <Flash error={error} />
          <button className="btn-gold w-full" type="submit">تأكيد ودخول</button>
        </form>
        <form action={cancelTwoFactorAction} className="mt-4 text-center">
          <button className="text-xs text-white/50 underline" type="submit">رجوع لصفحة الدخول</button>
        </form>
      </div>
    </main>
  );
}
