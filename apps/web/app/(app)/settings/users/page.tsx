import Link from 'next/link';
import { apiSafe } from '@/lib/api';
import { Flash } from '@/components/ui';
import { createUserAction, setUserActiveAction, resetUserPasswordAction, deleteUserAction, setPermissionAction } from '@/app/actions';

export const dynamic = 'force-dynamic';



export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string; tab?: string; user?: string }>;
}) {
  const { ok, error, tab, user: userParam } = await searchParams;
  const [me, users, roles] = await Promise.all([apiSafe<any>('/auth/me'), apiSafe<any[]>('/users'), apiSafe<any[]>('/roles')]);
  const assignableRoles = (roles ?? []).filter((r: any) => r.key !== 'ADMIN');
  const isAdmin = (me?.roles ?? []).includes('ADMIN');
  const activeTab = tab === 'permissions' ? 'permissions' : 'users';
  const editable = (users ?? []).filter((u: any) => !u.isAdmin);
  const selectedId = userParam && editable.some((u: any) => u.id === userParam) ? userParam : editable[0]?.id;
  const matrix = activeTab === 'permissions' && selectedId ? await apiSafe<any>(`/users/${selectedId}/permissions`) : null;

  if (!isAdmin) {
    return (
      <div className="space-y-4">
        <h1 className="display text-[28px]">إدارة المستخدمين</h1>
        <p className="muted">الشاشة دي لمدير المكتب بس.</p>
        <Link href="/settings" className="text-sm font-semibold text-gold">رجوع للإعدادات ←</Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <header>
        <div className="kicker">الإعدادات · المستخدمون</div>
        <h1 className="display mt-2 text-[28px] sm:text-[34px]">إدارة المستخدمين</h1>
        <p className="muted mt-1">تضيف مستخدم باسم مستخدم وباسورد (مش إيميل)، وتحدد دوره وصلاحياته، وتوقف أو تحذف الحساب، وتعيد تعيين الباسورد.</p>
      </header>

      <Flash ok={ok} error={error} />

      <nav className="flex gap-2 text-sm">
        <Link
          href="/settings/users"
          className="rounded-lg px-3 py-2 font-semibold"
          style={activeTab === 'users' ? { background: 'var(--navy)', color: '#fff' } : { border: '1px solid var(--line)' }}
        >
          المستخدمون
        </Link>
        <Link
          href="/settings/users?tab=permissions"
          className="rounded-lg px-3 py-2 font-semibold"
          style={activeTab === 'permissions' ? { background: 'var(--navy)', color: '#fff' } : { border: '1px solid var(--line)' }}
        >
          الصلاحيات
        </Link>
      </nav>

      {activeTab === 'permissions' ? (
        <section className="card card-pad">
          <h2 className="h-title">صلاحيات المستخدم</h2>
          <p className="muted mt-0.5">
            اختر المستخدم، وبعدين حدد لكل وحدة إيه المسموح. الحالة الفعلية = صلاحيات الدور + المسموح − الممنوع، والأدمن دايمًا كامل.
          </p>
          {editable.length === 0 ? (
            <p className="muted mt-3 text-sm">مفيش مستخدمين غير الأدمن لحد دلوقتي.</p>
          ) : (
            <>
              <div className="mt-3 flex flex-wrap gap-2">
                {editable.map((u: any) => (
                  <Link
                    key={u.id}
                    href={`/settings/users?tab=permissions&user=${u.id}`}
                    className="rounded-lg px-3 py-1.5 text-xs font-semibold"
                    style={
                      u.id === selectedId
                        ? { background: 'var(--gold)', color: '#1E1707' }
                        : { border: '1px solid var(--line)' }
                    }
                  >
                    {u.fullNameAr}
                    {u.username ? <span className="muted"> · {u.username}</span> : null}
                  </Link>
                ))}
              </div>

              {matrix ? (
                <>
                  <div className="muted mt-4 text-xs">
                    {matrix.user.fullNameAr} — {matrix.user.roles.join(' · ')} {matrix.user.username ? `· ${matrix.user.username}` : ''}
                  </div>
                  <div className="table-wrap mt-2">
                    <table className="data">
                      <thead>
                        <tr>
                          <th>الوحدة</th>
                          <th>عرض</th>
                          <th>إضافة</th>
                          <th>تعديل</th>
                          <th>حذف</th>
                        </tr>
                      </thead>
                      <tbody>
                        {matrix.modules.map((m: any) => (
                          <tr key={m.key}>
                            <td>
                              <div className="font-semibold">{m.nameAr}</div>
                              {m.note ? <div className="muted text-[11px]">{m.note}</div> : null}
                            </td>
                            {m.cells.map((c: any) => (
                              <td key={c.action}>
                                {!c.available ? (
                                  <span className="muted text-[11px]" title={c.note ?? ''}>
                                    مش متاح
                                  </span>
                                ) : matrix.isAdmin || c.locked ? (
                                  <span className="pill pill-gold">كامل</span>
                                ) : (
                                  <form action={setPermissionAction} className="inline">
                                    <input type="hidden" name="id" value={matrix.user.id} />
                                    <input type="hidden" name="key" value={c.key} />
                                    <input type="hidden" name="allowed" value={String(!c.effective)} />
                                    <button
                                      type="submit"
                                      title={c.override === null ? 'وراثة من الدور' : c.override ? 'مسموح صريح' : 'ممنوع صريح'}
                                      className="flex h-6 w-6 items-center justify-center rounded-md border text-sm font-bold"
                                      style={{
                                        borderColor: c.effective ? 'var(--gold)' : 'var(--line)',
                                        background: c.effective ? 'linear-gradient(135deg,#D7B368,#B98F3C)' : 'transparent',
                                        color: c.effective ? '#1E1707' : 'transparent',
                                        outline: c.override === null ? 'none' : '2px solid #0B1F3A22',
                                      }}
                                    >
                                      ✓
                                    </button>
                                  </form>
                                )}
                                {c.note && c.available ? <div className="muted text-[10px]">{c.note}</div> : null}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="muted mt-2 text-[11px]">
                    الخانة اللي عليها إطار غامق معناها استثناء صريح للمستخدم ده (مش وراثة من الدور).
                  </p>
                </>
              ) : null}
            </>
          )}
        </section>
      ) : (
        <>

      <section className="card overflow-hidden">
        <div className="border-b px-5 py-4" style={{ borderColor: 'var(--line)' }}>
          <h2 className="h-title">المستخدمون الحاليون</h2>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr><th>الاسم</th><th>المستخدم</th><th>الإيميل</th><th>الدور</th><th>الحالة</th><th>آخر دخول</th><th>إجراءات</th></tr>
            </thead>
            <tbody>
              {(users ?? []).map((u: any) => (
                <tr key={u.id}>
                  <td className="font-semibold">{u.fullNameAr}{u.jobTitle ? <span className="block text-xs" style={{ color: 'var(--muted)' }}>{u.jobTitle}</span> : null}</td>
                  <td dir="ltr" className="text-xs font-semibold">{u.username || '—'}</td>
                  <td dir="ltr" className="text-xs">{u.email ?? 'بدون إيميل'}</td>
                  <td><span className="pill pill-gold">{u.roleNames.join(' · ')}</span></td>
                  <td>{u.isActive ? <span className="pill">نشط</span> : <span className="pill pill-red">موقوف</span>}</td>
                  <td className="text-xs">{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('ar-EG') : 'لسه'}</td>
                  <td>
                    {u.isAdmin ? (
                      <span className="text-xs" style={{ color: 'var(--muted)' }}>حساب المدير — مش بيتعدل من هنا</span>
                    ) : (
                      <div className="space-y-2">
                        <form action={setUserActiveAction} className="inline">
                          <input type="hidden" name="id" value={u.id} />
                          <input type="hidden" name="isActive" value={u.isActive ? 'false' : 'true'} />
                          <button className="btn-ghost !px-2 !py-1 !text-xs" type="submit">{u.isActive ? 'إيقاف' : 'تفعيل'}</button>
                        </form>
                        <form action={resetUserPasswordAction} className="flex items-center gap-1">
                          <input type="hidden" name="id" value={u.id} />
                          <input name="password" type="password" minLength={8} required placeholder="باسورد جديد" className="input !w-32 !px-2 !py-1 !text-xs" />
                          <button className="btn-ghost !px-2 !py-1 !text-xs" type="submit">تعيين</button>
                        </form>
                        <form action={deleteUserAction}>
                          <input type="hidden" name="id" value={u.id} />
                          <button className="text-xs font-semibold" style={{ color: '#B3403A' }} type="submit">حذف</button>
                        </form>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card card-pad">
        <h2 className="h-title">إضافة مستخدم</h2>
        <p className="muted mt-0.5">الباسورد بيتخزن مشفّر ومش بيظهر تاني — لو نسيته بتعمله واحد جديد من الجدول فوق.</p>
        <form action={createUserAction} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block"><span className="label">الاسم</span><input name="fullNameAr" required minLength={3} className="input" /></label>
          <label className="block"><span className="label">المسمى الوظيفي</span><input name="jobTitle" className="input" placeholder="محامي / سكرتير / محاسب" /></label>
          <label className="block"><span className="label">اسم المستخدم (للدخول)</span><input name="username" required dir="ltr" minLength={3} maxLength={32} pattern="[a-zA-Z0-9._\-]{3,32}" className="input" placeholder="مثال: ahmed.ali" /></label>
          <label className="block"><span className="label">إيميل (اختياري)</span><input name="email" type="email" dir="ltr" className="input" /></label>
          <label className="block"><span className="label">الباسورد (٨ حروف على الأقل)</span><input name="password" type="password" required minLength={8} className="input" dir="ltr" /></label>
          <label className="block"><span className="label">الدور</span>
            <select name="role" className="input" defaultValue="LAWYER">
              {assignableRoles.map((r: any) => <option key={r.key} value={r.key}>{r.nameAr}</option>)}
            </select>
          </label>
          <div className="flex items-end"><button className="btn-gold" type="submit">إضافة المستخدم</button></div>
        </form>
      </section>

        </>
      )}

      <Link href="/settings" className="text-sm font-semibold text-gold">رجوع للإعدادات ←</Link>
    </div>
  );
}
