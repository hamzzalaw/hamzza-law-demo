'use client';

import { useState } from 'react';

export interface AccessSettings {
  loginUsername: boolean;
  loginEmail: boolean;
  loginPhoneOtp: boolean;
  allowSelfRegistration: boolean;
  forcePasswordChange: boolean;
  requireTwoFactorForAdmin: boolean;
}

const ROWS: Array<{ key: keyof AccessSettings; title: string; note: string }> = [
  { key: 'loginUsername', title: 'الدخول باسم المستخدم وكلمة المرور', note: 'الطريقة الأساسية. النظام بيرفض تقفيلها لو بقت آخر طريقة مفتوحة.' },
  { key: 'loginEmail', title: 'الدخول بالإيميل وكلمة المرور', note: 'بيسمح بالدخول بالإيميل بدل اسم المستخدم. مقفول افتراضيًا.' },
  { key: 'loginPhoneOtp', title: 'الدخول برقم الموبايل + كود', note: 'كود ٦ أرقام صالح ١٠ دقايق. مفيش مزوّد SMS متوصل — الأدمن يشوف الكود من هنا ويقولّه للموظف.' },
  { key: 'allowSelfRegistration', title: 'التسجيل الذاتي (حساب جديد من برّه)', note: 'مقفول افتراضيًا، ومفيش أي شاشة تسجيل في التطبيق. الحسابات بتتعمل من «المستخدمين».' },
  { key: 'forcePasswordChange', title: 'إجبار تغيير كلمة المرور أول دخول', note: 'مقفول افتراضيًا — محدش بيتوقف على شاشة تغيير الباسورد. المستخدم يقدر يغيّر باسورده من الإعدادات وقت ما يحب.' },
  { key: 'requireTwoFactorForAdmin', title: 'إجبار التحقق بخطوتين على مدير المكتب', note: 'مقفول افتراضيًا. لو اتفتح، الأدمن لازم يفعّل تطبيق المصادقة قبل أي شاشة.' },
];

export function AccessToggles({ initial, action }: { initial: AccessSettings; action: (formData: FormData) => void }) {
  const [state, setState] = useState<AccessSettings>(initial);
  const open = [state.loginUsername, state.loginEmail, state.loginPhoneOtp].filter(Boolean).length;
  const lastMethod = open <= 1;

  return (
    <form action={action} className="space-y-3">
      <ul className="divide-y" style={{ borderColor: 'var(--line)' }}>
        {ROWS.map((row) => {
          const on = state[row.key];
          const blocked = lastMethod && on && (row.key === 'loginUsername' || row.key === 'loginEmail' || row.key === 'loginPhoneOtp');
          return (
            <li key={row.key} className="flex items-start justify-between gap-4 py-3">
              <div>
                <div className="text-sm font-semibold">{row.title}</div>
                <p className="muted mt-0.5 text-xs leading-relaxed">{row.note}</p>
                {blocked ? <p className="mt-1 text-xs font-semibold" style={{ color: '#8A6A21' }}>آخر طريقة دخول مفتوحة — مينفعش تتقفل</p> : null}
              </div>
              <label className="shrink-0 cursor-pointer">
                <input
                  type="checkbox"
                  name={row.key}
                  checked={on}
                  disabled={blocked}
                  onChange={(e) => setState((s) => ({ ...s, [row.key]: e.target.checked }))}
                  className="h-5 w-5 accent-[#C8A24A]"
                />
                <span className="sr-only">{row.title}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="flex items-center gap-3">
        <button className="btn-gold" type="submit">حفظ طرق الدخول</button>
        <span className="muted text-xs">{open} طريقة مفتوحة من ٣ — لازم واحدة على الأقل.</span>
      </div>
    </form>
  );
}
