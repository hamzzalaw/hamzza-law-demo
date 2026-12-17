import { redirect } from 'next/navigation';
import { apiSafe } from '@/lib/api';
import { changePasswordAction } from '../actions';

export const dynamic = 'force-dynamic';

export default async function ChangePasswordPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error } = await searchParams;
  const me = await apiSafe<any>('/auth/me');
  if (!me) redirect('/login');
  if (!me.mustChangePassword) redirect('/');

  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center p-6">
      <div className="card card-pad">
        <div className="kicker">أول دخول</div>
        <h1 className="display mt-2 text-[28px]">غيّر باسوردك قبل ما تبدأ</h1>
        <p className="muted mt-1.5">
          الباسورد اللي دخلت بيه مؤقت. حدد باسورد خاص بيك (١٠ حروف على الأقل) وبعدها تقدر تدخل عادي.
        </p>

        {error ? <div className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div> : null}

        <form action={changePasswordAction} className="mt-4 space-y-3">
          <label className="block">
            <span className="label">الباسورد الحالي</span>
            <input name="currentPassword" type="password" required className="input" dir="ltr" autoComplete="current-password" />
          </label>
          <label className="block">
            <span className="label">الباسورد الجديد (١٠ حروف على الأقل)</span>
            <input name="newPassword" type="password" required minLength={10} className="input" dir="ltr" autoComplete="new-password" />
          </label>
          <label className="block">
            <span className="label">تأكيد الباسورد الجديد</span>
            <input name="confirm" type="password" required minLength={10} className="input" dir="ltr" autoComplete="new-password" />
          </label>
          <button className="btn-gold w-full" type="submit">
            حفظ الباسورد
          </button>
        </form>
      </div>
    </div>
  );
}
