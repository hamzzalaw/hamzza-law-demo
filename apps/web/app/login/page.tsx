import { redirect } from 'next/navigation';
import { apiSafe } from '@/lib/api';
import { loginAction } from '../actions';
import { Flash } from '@/components/ui';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const me = await apiSafe('/auth/me');
  if (me) redirect('/');

  return (
    <main className="flex min-h-screen items-center justify-center bg-navy px-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center text-white">
          <img src="/mark.png" alt="HAMZZA LAW" width={112} height={112} className="mx-auto mb-3 block rounded-full shadow-lg ring-1 ring-white/20" />
          <h1 className="text-2xl font-bold">HAMZZA LAW</h1>
          <p className="mt-1 text-sm text-white/60">كل قضية في مكانها، وكل موعد تحت السيطرة.</p>
        </div>
        <form action={loginAction} className="card card-pad space-y-4">
          <div>
            <label className="label">اسم المستخدم</label>
            <input name="email" type="text" required className="input" placeholder="اسم المستخدم" autoComplete="username" />
          </div>
          <div>
            <label className="label">كلمة المرور</label>
            <input name="password" type="password" required className="input" autoComplete="current-password" />
          </div>
          <Flash error={error} />
          <button className="btn-gold w-full" type="submit">تسجيل الدخول</button>
        </form>
        <p className="mt-4 text-center text-xs text-white/40">الاتصال مشفر، وكل عملية تُسجَّل في سجل التدقيق.</p>
      </div>
    </main>
  );
}
