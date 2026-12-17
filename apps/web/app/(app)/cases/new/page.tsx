import Link from 'next/link';
import { api } from '@/lib/api';
import { createCaseAction } from '@/app/actions';
import { Field, Flash } from '@/components/ui';
import { todayKey } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function NewCasePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const [clients, ref] = await Promise.all([api<any[]>('/clients'), api<any>('/reference/bootstrap')]);

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">تسجيل قضية جديدة</h1>
        <Link href="/cases" className="btn-ghost">رجوع</Link>
      </div>
      <Flash error={error} />

      <form action={createCaseAction} className="card card-pad space-y-4">
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="رقم القضية *"><input name="caseNumber" required className="input" /></Field>
          <Field label="سنة القضية *"><input name="caseYear" type="number" required defaultValue={new Date().getFullYear()} className="input" /></Field>
          <Field label="تاريخ القيد *"><input name="registeredAt" type="date" required defaultValue={todayKey()} className="input" /></Field>
          <Field label="نوع القضية *">
            <select name="categoryId" required className="input">
              {ref.categories.map((c: any) => (
                <option key={c.id} value={c.id}>{c.nameAr}</option>
              ))}
            </select>
          </Field>
          <Field label="درجة التقاضي">
            <input name="degree" className="input" placeholder="أول درجة / استئناف" />
          </Field>
          <Field label="المحامي المسؤول">
            <select name="responsibleLawyerId" className="input">
              {ref.users.map((u: any) => (
                <option key={u.id} value={u.id}>{u.fullNameAr}</option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <Field label="المحكمة">
            <select name="courtId" className="input">
              <option value="">—</option>
              {ref.courts.map((c: any) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </Field>
          <Field label="الدائرة">
            <select name="circuitId" className="input">
              <option value="">—</option>
              {ref.courts.map((court: any) => (
                <optgroup key={court.id} label={court.name}>
                  {court.circuits.map((cir: any) => (
                    <option key={cir.id} value={cir.id}>{cir.name}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Field>
          <Field label="قاعة الجلسة"><input name="courtroom" className="input" /></Field>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <Field label="الموكل *" hint="الربط بالموكل بيتم بمعرّف في قاعدة البيانات، مش بالاسم.">
            <select name="clientId" required className="input">
              <option value="">اختر الموكل</option>
              {clients.map((c: any) => (
                <option key={c.id} value={c.id}>{c.fullName} — {c.fileNumber}</option>
              ))}
            </select>
          </Field>
          <Field label="اسم الموكل كما سيظهر في القضية *"><input name="clientName" required className="input" /></Field>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <Field label="الخصم"><input name="opponentName" className="input" /></Field>
          <Field label="خصم آخر"><input name="opponentName" className="input" /></Field>
        </div>

        <Field label="موضوع القضية *"><textarea name="subject" required rows={2} className="input" /></Field>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="الطلبات"><textarea name="claims" rows={2} className="input" /></Field>
          <Field label="قيمة المطالبة"><input name="claimAmount" type="number" min="0" step="0.01" className="input" /></Field>
        </div>
        <Field label="الإجراء المطلوب قبل الجلسة القادمة"><input name="nextRequiredAction" className="input" /></Field>
        <Field label="ملاحظات المحامي"><textarea name="notes" rows={2} className="input" /></Field>

        <details className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
          <summary className="cursor-pointer font-semibold text-slate-600">تجاوز تحذير القضية المكررة</summary>
          <p className="mt-1 text-xs text-slate-500">النظام بيرفض تسجيل قضية بنفس (المحكمة + الرقم + السنة + النوع) إلا بسبب مكتوب.</p>
          <label className="mt-2 flex items-center gap-2"><input type="checkbox" name="overrideDuplicate" /> تسجيلها رغم التشابه</label>
          <input name="overrideReason" className="input mt-2" placeholder="سبب التجاوز" />
        </details>

        <button className="btn-primary" type="submit">حفظ القضية</button>
      </form>
    </div>
  );
}
