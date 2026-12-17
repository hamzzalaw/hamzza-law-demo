export const STATUS_LABEL: Record<string, string> = {
  NEW: 'جديدة',
  IN_PROGRESS: 'متداولة',
  ADJOURNED: 'مؤجلة',
  AT_EXPERTS: 'أمام الخبراء',
  RESERVED_FOR_JUDGMENT: 'محجوزة للحكم',
  SUSPENDED: 'موقوفة',
  STRUCK_OFF: 'مشطوبة',
  JUDGMENT_ISSUED: 'صدر فيها حكم',
  APPEAL: 'استئناف',
  CASSATION: 'نقض',
  EXECUTION: 'تنفيذ',
  COMPLETED: 'منتهية',
  ARCHIVED: 'مؤرشفة',
};

export const STATUS_STYLE: Record<string, string> = {
  NEW: 'bg-sky-50 text-sky-700',
  IN_PROGRESS: 'bg-emerald-50 text-emerald-700',
  ADJOURNED: 'bg-amber-50 text-amber-700',
  AT_EXPERTS: 'bg-indigo-50 text-indigo-700',
  RESERVED_FOR_JUDGMENT: 'bg-purple-50 text-purple-700',
  SUSPENDED: 'bg-slate-100 text-slate-600',
  STRUCK_OFF: 'bg-rose-50 text-rose-700',
  JUDGMENT_ISSUED: 'bg-teal-50 text-teal-700',
  APPEAL: 'bg-orange-50 text-orange-700',
  CASSATION: 'bg-fuchsia-50 text-fuchsia-700',
  EXECUTION: 'bg-cyan-50 text-cyan-700',
  COMPLETED: 'bg-slate-100 text-slate-700',
  ARCHIVED: 'bg-slate-200 text-slate-700',
};

export const DECISION_LABEL: Record<string, string> = {
  ADJOURNED: 'تأجيل',
  RESERVED_FOR_JUDGMENT: 'حجز للحكم',
  REFERRED_TO_EXPERT: 'إحالة للخبراء',
  SUSPENDED: 'وقف',
  STRUCK_OFF: 'شطب',
  JUDGMENT: 'صدور حكم',
  OTHER: 'قرار آخر',
};

export const ACTION_LABEL: Record<string, string> = {
  'case.create': 'تسجيل قضية',
  'case.update': 'تعديل قضية',
  'case.status_change': 'تغيير حالة قضية',
  'case.archive': 'أرشفة قضية',
  'case.restore': 'استرجاع قضية',
  'client.create': 'إضافة موكل',
  'client.update': 'تعديل موكل',
  'session.create': 'جدولة جلسة',
  'session.decision': 'تسجيل قرار جلسة',
  'session.mark_missed': 'جلسة بدون نتيجة',
  'deadline.review': 'اعتماد ميعاد',
  'deadline.action_taken': 'اتخاذ إجراء ميعاد',
  'task.create': 'إضافة مهمة',
  'task.update': 'تعديل مهمة',
  'auth.login': 'تسجيل دخول',
  'auth.logout': 'تسجيل خروج',
};

const dateFmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: true });
const fullFmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export function d(value?: string | Date | null): string {
  if (!value) return '—';
  return dateFmt.format(new Date(value));
}

export function t(value?: string | Date | null): string {
  if (!value) return '';
  return timeFmt.format(new Date(value));
}

export function dt(value?: string | Date | null): string {
  if (!value) return '—';
  return `${d(value)} — ${t(value)}`;
}

export function fullDate(value?: string | Date | null): string {
  if (!value) return '—';
  return fullFmt.format(new Date(value));
}

export function todayKey(): string {
  const p: Record<string, string> = {};
  for (const part of new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())) {
    p[part.type] = part.value;
  }
  return `${p.year}-${p.month}-${p.day}`;
}

export function monthKey(date = new Date()): string {
  const p: Record<string, string> = {};
  for (const part of new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit' }).formatToParts(date)) {
    p[part.type] = part.value;
  }
  return `${p.year}-${p.month}`;
}

export const PROCEDURE_LABEL: Record<string, string> = {
  'civil-appeal': 'استئناف مدني',
  urgent: 'دعوى مستعجلة',
  family: 'أسرة',
  'misdemeanor-appeal': 'استئناف جنح',
  administrative: 'إداري',
  cassation: 'نقض',
  'renewal-after-strike': 'تجديد بعد شطب',
};
