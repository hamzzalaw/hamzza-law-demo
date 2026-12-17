import Link from 'next/link';
import { createClientAction } from '@/app/actions';
import { Field, Flash } from '@/components/ui';

export default async function NewClientPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">موكل جديد</h1>
        <Link href="/clients" className="btn-ghost">رجوع</Link>
      </div>
      <Flash error={error} />
      <form action={createClientAction} className="card card-pad space-y-3">
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="الاسم بالكامل *"><input name="fullName" required className="input" /></Field>
          <Field label="نوع الموكل">
            <select name="clientType" className="input" defaultValue="INDIVIDUAL">
              <option value="INDIVIDUAL">فرد</option>
              <option value="COMPANY">شركة</option>
              <option value="ORGANIZATION">مؤسسة</option>
            </select>
          </Field>
          <Field label="الرقم القومي / رقم المنشأة"><input name="nationalId" className="input" /></Field>
          <Field label="رقم الهاتف *"><input name="primaryPhone" required className="input" /></Field>
          <Field label="هاتف بديل"><input name="secondaryPhone" className="input" /></Field>
          <Field label="البريد الإلكتروني"><input name="email" type="email" className="input" /></Field>
          <Field label="المحافظة"><input name="governorate" className="input" /></Field>
          <Field label="العنوان"><input name="address" className="input" /></Field>
        </div>
        <Field label="ملاحظات"><textarea name="notes" rows={2} className="input" /></Field>
        <p className="text-xs text-slate-400">رقم ملف الموكل بيتولّد تلقائيًا، والرقم القومي المكرر بيتمنع.</p>
        <button className="btn-primary" type="submit">حفظ الموكل</button>
      </form>
    </div>
  );
}
