// مساعدات مشتركة بين أفعال الواجهة — مش أفعال بحد ذاتها، فمفيش 'use server' هنا.

import { redirect } from 'next/navigation';
import { ApiError } from '@/lib/api';

/** رسالة الخطأ الموحّدة لكل أفعال الواجهة: بترجّع المستخدم لنفس الصفحة مع نص عربي مفهوم. */
export function fail(path: string, e: unknown): never {
  const message =
    e instanceof ApiError
      ? typeof e.body?.message === 'string'
        ? e.body.message
        : 'تعذر تنفيذ العملية'
      : 'تعذر الاتصال بالخادم';
  redirect(`${path}${path.includes('?') ? '&' : '?'}error=${encodeURIComponent(message)}`);
}
