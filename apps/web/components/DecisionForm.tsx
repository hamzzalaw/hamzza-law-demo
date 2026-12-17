'use client';

import { useState } from 'react';
import { DECISION_LABEL } from '@/lib/format';

export function DecisionForm({
  action,
  offices,
  rules,
}: {
  action: (formData: FormData) => void;
  offices: Array<{ id: string; name: string }>;
  rules: Array<{ procedureKey: string; nameAr: string; baseDays: number }>;
}) {
  const [type, setType] = useState('ADJOURNED');
  const types = ['ADJOURNED', 'RESERVED_FOR_JUDGMENT', 'REFERRED_TO_EXPERT', 'SUSPENDED', 'STRUCK_OFF', 'JUDGMENT', 'OTHER'];

  return (
    <form action={action} className="mt-3 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="grid gap-3 md:grid-cols-2">
        <label className="block">
          <span className="label">قرار الجلسة</span>
          <select name="decisionType" className="input" value={type} onChange={(e) => setType(e.target.value)}>
            {types.map((t) => (
              <option key={t} value={t}>{DECISION_LABEL[t]}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">حضور المحامي</span>
          <select name="attendanceStatus" className="input" defaultValue="ATTENDED">
            <option value="ATTENDED">حضر</option>
            <option value="DELEGATED">أناب غيره</option>
            <option value="NOT_ATTENDED">لم يحضر</option>
          </select>
        </label>
      </div>

      <label className="block">
        <span className="label">ما حدث في الجلسة</span>
        <textarea name="whatHappened" className="input" rows={2} placeholder="ملخص ما تم أمام المحكمة" />
      </label>

      {type === 'ADJOURNED' && (
        <div className="grid gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 md:grid-cols-3">
          <label className="block">
            <span className="label">سبب التأجيل *</span>
            <input name="reason" className="input" required placeholder="للمرافعة / للاطلاع / للإعلان" />
          </label>
          <label className="block">
            <span className="label">تاريخ الجلسة الجديدة *</span>
            <input name="nextSessionDate" type="date" className="input" required />
          </label>
          <label className="block">
            <span className="label">وقت الجلسة</span>
            <input name="nextSessionTime" type="time" className="input" defaultValue="09:00" />
          </label>
        </div>
      )}

      {type === 'RESERVED_FOR_JUDGMENT' && (
        <label className="block">
          <span className="label">تاريخ النطق بالحكم (لو محدد)</span>
          <input name="judgmentAnnouncementAt" type="date" className="input" />
        </label>
      )}

      {type === 'REFERRED_TO_EXPERT' && (
        <div className="grid gap-3 rounded-lg border border-indigo-200 bg-indigo-50 p-3 md:grid-cols-2">
          <label className="block">
            <span className="label">مكتب الخبراء</span>
            <select name="expertOfficeId" className="input">
              <option value="">—</option>
              {offices.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label">موعد جلسة الخبرة</span>
            <input name="expertAppointmentAt" type="date" className="input" />
          </label>
          <label className="block">
            <span className="label">قيمة الأمانة</span>
            <input name="expertDepositAmount" type="number" min="0" step="0.01" className="input" />
          </label>
          <label className="block">
            <span className="label">المستندات المطلوبة</span>
            <input name="requiredDocuments" className="input" />
          </label>
        </div>
      )}

      {type === 'SUSPENDED' && (
        <div className="grid gap-3 rounded-lg border border-slate-300 bg-white p-3 md:grid-cols-2">
          <label className="block">
            <span className="label">نوع الوقف</span>
            <input name="suspensionType" className="input" placeholder="وقف تعليقي / وقف نهائي" />
          </label>
          <label className="block">
            <span className="label">سبب الوقف</span>
            <input name="suspensionReason" className="input" />
          </label>
          <label className="block">
            <span className="label">تاريخ المراجعة القادمة</span>
            <input name="reviewDate" type="date" className="input" />
          </label>
          <label className="block">
            <span className="label">الإجراء المطلوب لاستئناف السير</span>
            <input name="requiredProcedure" className="input" />
          </label>
        </div>
      )}

      {type === 'JUDGMENT' && (
        <div className="grid gap-3 rounded-lg border border-teal-200 bg-teal-50 p-3 md:grid-cols-2">
          <label className="block">
            <span className="label">تاريخ الحكم *</span>
            <input name="judgmentDate" type="date" className="input" required />
          </label>
          <label className="block">
            <span className="label">نوع الحكم *</span>
            <input name="judgmentType" className="input" required placeholder="حكم أول درجة / تمهيدي" />
          </label>
          <label className="block md:col-span-2">
            <span className="label">منطوق الحكم *</span>
            <textarea name="judgmentDetails" className="input" rows={2} required />
          </label>
          <label className="block">
            <span className="label">طريق الطعن المحتمل</span>
            <input name="appealRoute" className="input" placeholder="استئناف / نقض" />
          </label>
          <label className="block">
            <span className="label">قاعدة الميعاد</span>
            <select name="deadlineProcedureKey" className="input">
              <option value="">بدون حساب ميعاد الآن</option>
              {rules.map((r) => (
                <option key={r.procedureKey} value={r.procedureKey}>{r.nameAr} ({r.baseDays} يومًا)</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label">تاريخ بداية الميعاد المعتمد</span>
            <input name="deadlineStartDate" type="date" className="input" />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input name="inAbsentia" type="checkbox" /> حكم غيابي
          </label>
          <p className="md:col-span-2 text-xs text-slate-500">الميعاد يُحسب استرشاديًا من قاعدة مُدارة في الإعدادات، ويحتاج اعتماد المحامي قبل الاعتماد عليه.</p>
        </div>
      )}

      <label className="block">
        <span className="label">الإجراء المطلوب قبل الجلسة القادمة</span>
        <input name="nextRequiredAction" className="input" />
      </label>

      <details className="rounded-lg border border-slate-200 bg-white p-2 text-xs">
        <summary className="cursor-pointer font-semibold text-slate-600">تجاوز تعارض مواعيد المحامي (لو موجود)</summary>
        <div className="mt-2 grid gap-2 md:grid-cols-2">
          <label className="flex items-center gap-2"><input type="checkbox" name="overrideConflict" /> تجاوز التحذير</label>
          <input name="overrideReason" className="input" placeholder="سبب التجاوز (مطلوب)" />
        </div>
      </details>

      <button className="btn-primary" type="submit">حفظ قرار الجلسة</button>
    </form>
  );
}
