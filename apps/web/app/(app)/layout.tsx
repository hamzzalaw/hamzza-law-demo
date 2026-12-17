import Link from 'next/link';
import { redirect } from 'next/navigation';
import { apiSafe } from '@/lib/api';
import { logoutAction } from '../actions';
import { ThemeToggle } from '@/components/ThemeToggle';

const ROLE_LABEL: Record<string, string> = {
  ADMIN: 'مدير المكتب',
  LAWYER: 'محامي',
  SECRETARY: 'موظف إداري',
  ACCOUNTANT: 'محاسب',
};

const NAV: Array<{ href: string; label: string; icon: string; countKey?: string }> = [
  { href: '/', label: 'الرئيسية', icon: '⌂' },
  { href: '/calendar', label: 'الأجندة المركزية', icon: '▤' },
  { href: '/cases', label: 'جميع القضايا', icon: '§' },
  { href: '/clients', label: 'الموكلون', icon: '☰' },
  { href: '/notifications', label: 'التنبيهات', icon: '◔', countKey: 'notifications' },
  { href: '/tasks', label: 'المهام', icon: '✓' },
  { href: '/bookmarks/experts', label: 'الخبراء', icon: '⚗', countKey: 'experts' },
  { href: '/bookmarks/reserved', label: 'محجوز للحكم', icon: '◈', countKey: 'reserved' },
  { href: '/bookmarks/suspended', label: 'القضايا الموقوفة', icon: '⏸', countKey: 'suspended' },
  { href: '/bookmarks/appeal', label: 'مواعيد الطعون', icon: '⏱', countKey: 'appeal' },
  { href: '/bookmarks/missed', label: 'جلسات بدون نتيجة', icon: '!', countKey: 'missed' },
  { href: '/bookmarks/archive', label: 'الأرشيف', icon: '▣', countKey: 'archive' },
  { href: '/search', label: 'بحث المستندات', icon: '⌕' },
  { href: '/sync', label: 'مزامنة الملاحظات', icon: '⇄' },
  { href: '/finance', label: 'المالية', icon: '₪' },
  { href: '/reports', label: 'التقارير', icon: '▦' },
  { href: '/audit', label: 'سجل التدقيق', icon: '≡' },
  { href: '/settings', label: 'الإعدادات', icon: '⚙' },
  { href: '/about', label: 'عن المكتب', icon: 'ⓘ' },
];

function NavLinks({ counts }: { counts: Record<string, number> }) {
  return (
    <>
      {NAV.map((item) => (
        <Link key={item.href} href={item.href} className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-white/80 transition hover:bg-white/10 hover:text-white">
          <span className="flex items-center gap-2">
            <span className="w-4 text-center text-white/50">{item.icon}</span>
            {item.label}
          </span>
          {item.countKey && counts[item.countKey] ? <span className="rounded-full bg-gold px-2 text-xs font-bold text-white">{counts[item.countKey]}</span> : null}
        </Link>
      ))}
    </>
  );
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await apiSafe<any>('/auth/me');
  if (!me) redirect('/login');
  // جلسة المعاينة بتدخل على طول من غير تغيير باسورد ولا تفعيل 2FA — من غير ما تغيّر إعدادات الحساب
  if (me.previewSession !== true) {
    if (me.mustChangePassword) redirect('/change-password');
    // إجباري على مدير المكتب: مفيش شاشات قبل تفعيل التحقق بخطوتين
    if (me.twoFactorSetupRequired) redirect('/two-factor');
  }
  const [bookmarkCounts, notif] = await Promise.all([
    apiSafe<Record<string, number>>('/bookmarks/counts'),
    apiSafe<{ unread: number }>('/notifications?unread=1'),
  ]);
  const counts: Record<string, number> = { ...(bookmarkCounts ?? {}), notifications: notif?.unread ?? 0 };

  return (
    <div className="min-h-screen md:flex">
      <aside className="w-full shrink-0 bg-navy text-white md:sticky md:top-0 md:h-screen md:w-64 md:overflow-y-auto">
        <div className="flex items-center gap-3 px-4 py-4">
          <img src="/mark.png" alt="HAMZZA LAW" width={42} height={42} className="shrink-0 rounded-full" />
          <div>
            <div className="font-bold leading-tight">HAMZZA LAW</div>
            <div className="text-xs text-white/50">{me.firmNameAr}</div>
          </div>
        </div>
        <nav className="hidden px-2 pb-4 md:block">
          <NavLinks counts={counts} />
        </nav>
        <details className="mx-3 mb-3 rounded-lg bg-white/5 md:hidden">
          <summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-white">القائمة</summary>
          <div className="px-1 pb-2">
            <NavLinks counts={counts} />
            <div className="mt-2 border-t border-white/10 px-2 pt-2 text-xs text-white/60">
              <ThemeToggle initial={me.themePreference ?? 'light'} />
              <div className="font-semibold text-white">{me.fullNameAr}</div>
              <div className="mt-0.5">{(me.roles ?? []).map((r: string) => ROLE_LABEL[r] ?? r).join(' · ')}</div>
              <form action={logoutAction} className="mt-2">
                <button className="rounded-lg bg-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/20">تسجيل الخروج</button>
              </form>
            </div>
          </div>
        </details>
        <div className="hidden border-t border-white/10 px-4 py-4 text-xs text-white/60 md:block">
          <ThemeToggle initial={me.themePreference ?? 'light'} />
          <div className="font-semibold text-white">{me.fullNameAr}</div>
          <div className="mt-0.5">{(me.roles ?? []).map((r: string) => ROLE_LABEL[r] ?? r).join(' · ')}</div>
          <form action={logoutAction} className="mt-3">
            <button className="rounded-lg bg-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/20">تسجيل الخروج</button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-6">{children}</main>
    </div>
  );
}
