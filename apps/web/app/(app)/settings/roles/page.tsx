import Link from 'next/link';
import { apiSafe } from '@/lib/api';
import { Flash } from '@/components/ui';
import { createRoleAction, updateRolePermissionsAction, deleteRoleAction } from '../../../actions';

export const dynamic = 'force-dynamic';

const MODULE_LABEL: Record<string, string> = {
  client: 'الموكلون', case: 'القضايا', session: 'الجلسات', calendar: 'الأجندة', task: 'المهام',
  document: 'المستندات', financial: 'المالية', deadline: 'المواعيد القانونية', expert: 'الخبراء',
  report: 'التقارير', user: 'المستخدمون', role: 'الأدوار', audit: 'سجل التدقيق', settings: 'الإعدادات',
};
const ACTION_LABEL: Record<string, string> = {
  read: 'عرض', create: 'إضافة', update: 'تعديل', delete: 'حذف', status: 'تغيير حالة', archive: 'أرشفة',
  restore: 'استرجاع', decision: 'قرار', upload: 'رفع', write: 'إدارة', review: 'مراجعة', manage: 'إدارة', all: 'الكل',
};

export default async function RolesPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; role?: string }> }) {
  const { ok, error, role: roleParam } = await searchParams;
  const [me, roles, catalog] = await Promise.all([apiSafe<any>('/auth/me'), apiSafe<any[]>('/roles'), apiSafe<any[]>('/roles/catalog')]);
  const canManage = (me?.permissions ?? []).includes('role:manage');
  const selected = (roles ?? []).find((r: any) => r.id === roleParam) ?? (roles ?? []).find((r: any) => r.key !== 'ADMIN');

  if (!canManage) {
    return (
      <div className="space-y-4">
        <h1 className="display text-[28px]">الأدوار والصلاحيات</h1>
        <p className="muted">الشاشة دي لمدير المكتب بس.</p>
        <Link href="/settings" className="text-sm font-semibold text-gold">رجوع للإعدادات ←</Link>
      </div>
    );
  }

  const groups = new Map<string, any[]>();
  for (const p of catalog ?? []) {
    const arr = groups.get(p.module) ?? [];
    arr.push(p);
    groups.set(p.module, arr);
  }

  return (
    <div className="space-y-5">
      <header>
        <div className="kicker">الإعدادات · الأدوار</div>
        <h1 className="display mt-2 text-[28px] sm:text-[34px]">الأدوار والصلاحيات</h1>
        <p className="muted mt-1">كل دور بيجمع صلاحيات، والمستخدمين بياخدوا الدور. الصلاحيات الفردية بتتظبط من شاشة المستخدمين.</p>
      </header>

      <Flash ok={ok} error={error} />

      <section className="card overflow-hidden">
        <div className="border-b px-5 py-4" style={{ borderColor: 'var(--line)' }}><h2 className="h-title">الأدوار</h2></div>
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>الدور</th><th>النوع</th><th>عدد المستخدمين</th><th>عدد الصلاحيات</th><th>إجراءات</th></tr></thead>
            <tbody>
              {(roles ?? []).map((r: any) => (
                <tr key={r.id}>
                  <td className="font-semibold">{r.nameAr}</td>
                  <td>{r.isSystem ? <span className="pill pill-gold">أساسي</span> : <span className="pill">مخصص</span>}</td>
                  <td>{r.usersCount}</td>
                  <td>{r.permissions.length}</td>
                  <td>
                    <div className="flex items-center gap-2">
                      <Link href={`/settings/roles?role=${r.id}`} className="text-xs font-semibold text-gold">تعديل الصلاحيات</Link>
                      {!r.isSystem && r.usersCount === 0 ? (
                        <form action={deleteRoleAction}>
                          <input type="hidden" name="id" value={r.id} />
                          <button className="text-xs font-semibold" style={{ color: '#B3403A' }} type="submit">حذف</button>
                        </form>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {selected ? (
        <section className="card card-pad">
          <h2 className="h-title">صلاحيات «{selected.nameAr}»</h2>
          <p className="muted mt-0.5">{selected.key === 'ADMIN' ? 'مدير المكتب كامل دايمًا — مش بيتعدل.' : 'علّم اللي الدور ده مسموح يعمله.'}</p>
          {selected.key === 'ADMIN' ? null : (
            <form action={updateRolePermissionsAction} className="mt-4">
              <input type="hidden" name="id" value={selected.id} />
              <div className="grid gap-4 sm:grid-cols-2">
                {[...groups.entries()].map(([module, perms]) => (
                  <div key={module} className="rounded-lg border p-3" style={{ borderColor: 'var(--line)' }}>
                    <div className="mb-2 text-sm font-semibold">{MODULE_LABEL[module] ?? module}</div>
                    <div className="flex flex-wrap gap-3">
                      {perms.map((p: any) => (
                        <label key={p.key} className="flex items-center gap-1.5 text-xs">
                          <input type="checkbox" name="permissions" value={p.key} defaultChecked={selected.permissions.includes(p.key)} />
                          <span>{ACTION_LABEL[p.action] ?? p.action}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <button className="btn-gold mt-4" type="submit">حفظ الصلاحيات</button>
            </form>
          )}
        </section>
      ) : null}

      <section className="card card-pad">
        <h2 className="h-title">دور جديد</h2>
        <form action={createRoleAction} className="mt-3 space-y-3">
          <label className="block"><span className="label">اسم الدور</span><input name="nameAr" required className="input" placeholder="محامي متدرب" /></label>
          <div className="grid gap-4 sm:grid-cols-2">
            {[...groups.entries()].map(([module, perms]) => (
              <div key={module} className="rounded-lg border p-3" style={{ borderColor: 'var(--line)' }}>
                <div className="mb-2 text-sm font-semibold">{MODULE_LABEL[module] ?? module}</div>
                <div className="flex flex-wrap gap-3">
                  {perms.map((p: any) => (
                    <label key={p.key} className="flex items-center gap-1.5 text-xs">
                      <input type="checkbox" name="permissions" value={p.key} />
                      <span>{ACTION_LABEL[p.action] ?? p.action}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <button className="btn-gold" type="submit">أضف الدور</button>
        </form>
      </section>

      <Link href="/settings" className="text-sm font-semibold text-gold">رجوع للإعدادات ←</Link>
    </div>
  );
}
