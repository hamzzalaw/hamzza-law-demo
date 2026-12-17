import Link from 'next/link';
import { apiSafe } from '@/lib/api';
import { Flash } from '@/components/ui';
import { createBranchAction, updateBranchAction, deleteBranchAction } from '../../../actions';

export const dynamic = 'force-dynamic';

export default async function BranchesPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { ok, error } = await searchParams;
  const [me, branches] = await Promise.all([apiSafe<any>('/auth/me'), apiSafe<any[]>('/reference/branches')]);
  const canManage = (me?.permissions ?? []).includes('settings:manage');

  return (
    <div className="space-y-5">
      <header>
        <div className="kicker">الإعدادات · الفروع</div>
        <h1 className="display mt-2 text-[28px] sm:text-[34px]">فروع المكتب</h1>
        <p className="muted mt-1">كل فرع بعنوانه وتليفونه، والفرع الرئيسي واحد بس.</p>
      </header>

      <Flash ok={ok} error={error} />

      <section className="card overflow-hidden">
        <div className="border-b px-5 py-4" style={{ borderColor: 'var(--line)' }}><h2 className="h-title">الفروع الحالية</h2></div>
        {(branches ?? []).length === 0 ? (
          <p className="muted px-5 py-6 text-sm">مفيش فروع مسجلة.</p>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>الفرع</th><th>العنوان</th><th>الهاتف</th><th>النوع</th><th>إجراءات</th></tr></thead>
              <tbody>
                {(branches ?? []).map((b: any) => (
                  <tr key={b.id}>
                    <td className="font-semibold">{b.name}</td>
                    <td className="text-xs">{b.address ?? '—'}</td>
                    <td className="text-xs" dir="ltr">{b.phone ?? '—'}</td>
                    <td>{b.isMain ? <span className="pill pill-gold">رئيسي</span> : <span className="pill">فرع</span>}</td>
                    <td>
                      {canManage ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <form action={updateBranchAction} className="flex items-center gap-1">
                            <input type="hidden" name="id" value={b.id} />
                            <input name="phone" defaultValue={b.phone ?? ''} placeholder="تليفون" className="input !w-28 !py-1 text-xs" dir="ltr" />
                            <input name="address" defaultValue={b.address ?? ''} placeholder="عنوان" className="input !w-40 !py-1 text-xs" />
                            <button className="btn-ghost !px-2 !py-1 text-xs" type="submit">حفظ</button>
                          </form>
                          {!b.isMain ? (
                            <>
                              <form action={updateBranchAction}>
                                <input type="hidden" name="id" value={b.id} />
                                <input type="hidden" name="isMain" value="true" />
                                <button className="text-xs font-semibold text-gold" type="submit">خليه رئيسي</button>
                              </form>
                              <form action={deleteBranchAction}>
                                <input type="hidden" name="id" value={b.id} />
                                <button className="text-xs font-semibold" style={{ color: '#B3403A' }} type="submit">حذف</button>
                              </form>
                            </>
                          ) : null}
                        </div>
                      ) : (
                        <span className="muted text-xs">عرض فقط</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {canManage ? (
        <section className="card card-pad">
          <h2 className="h-title">فرع جديد</h2>
          <form action={createBranchAction} className="mt-3 grid gap-3 sm:grid-cols-4">
            <label className="block"><span className="label">اسم الفرع</span><input name="name" required className="input" placeholder="فرع طلخا" /></label>
            <label className="block"><span className="label">العنوان</span><input name="address" className="input" /></label>
            <label className="block"><span className="label">الهاتف</span><input name="phone" className="input" dir="ltr" /></label>
            <div className="flex items-end"><button className="btn-gold" type="submit">أضف الفرع</button></div>
          </form>
        </section>
      ) : null}

      <Link href="/settings" className="text-sm font-semibold text-gold">رجوع للإعدادات ←</Link>
    </div>
  );
}
