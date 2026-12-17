/**
 * مساعدات صغيرة على مستوى الموديول: ثوابت القفل، تنظيف IP، وصف الجهاز،
 * تنسيق أكواد الاسترجاع، ومدة الجلسة. مفيش حالة هنا — دوال بحتة، عشان أي خدمة تستخدمها.
 */

export const ISSUER = 'HAMZZA LAW';
/** عدد المحاولات الفاشلة قبل قفل الحساب، ومدة القفل بالدقايق. */
export const MAX_FAILED = 8;
export const LOCK_MINUTES = 15;

export function cleanIp(ip: string | null): string {
  const v = (ip ?? '').trim();
  if (!v) return '';
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(v);
  if (mapped) return mapped[1];
  if (v === '::1') return '127.0.0.1';
  return v;
}

/** وصف مبسط للجهاز من الـuser-agent — بدون مكتبات. */
export function describeAgent(ua: string | null): { browser: string; os: string; kind: string } {
  const s = ua ?? '';
  let browser = 'متصفح غير معروف';
  if (/Edg\//.test(s)) browser = 'Edge';
  else if (/OPR\//.test(s)) browser = 'Opera';
  else if (/Chrome\//.test(s)) browser = 'Chrome';
  else if (/Firefox\//.test(s)) browser = 'Firefox';
  else if (/Safari\//.test(s)) browser = 'Safari';
  else if (/curl\//i.test(s)) browser = 'curl';

  let os = 'نظام غير معروف';
  if (/Android/.test(s)) os = 'أندرويد';
  else if (/iPhone|iPad|iPod/.test(s)) os = 'iOS';
  else if (/Windows/.test(s)) os = 'ويندوز';
  else if (/Mac OS X/.test(s)) os = 'ماك';
  else if (/Linux/.test(s)) os = 'لينكس';

  const kind = /iPad|Tablet/.test(s) ? 'تابلت' : /Mobile|Android|iPhone/.test(s) ? 'موبايل' : 'كمبيوتر';
  return { browser, os, kind };
}

export function normalizeRecovery(code: string): string {
  return String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function parseDuration(v: string): number {
  const m = /^(\d+)([smhd])$/.exec(v.trim());
  if (!m) return 12 * 3600 * 1000;
  const n = Number(m[1]);
  const unit = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[m[2] as 's' | 'm' | 'h' | 'd'];
  return n * unit;
}
