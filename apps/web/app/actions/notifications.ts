'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { api, ApiError } from '@/lib/api';
import { fail } from './_shared';

export async function markAllNotificationsRead() {
  try {
    await api('/notifications/read-all', { method: 'POST', body: JSON.stringify({}) });
  } catch (e) {
    fail('/notifications', e);
  }
  redirect('/notifications');
}

export async function saveChannelAction(formData: FormData) {
  const channel = String(formData.get('channel') ?? '');
  const body: any = { enabled: formData.get('enabled') === 'true' };
  if (channel === 'EMAIL') {
    body.host = String(formData.get('host') ?? '') || undefined;
    body.port = Number(formData.get('port') ?? 587);
    body.from = String(formData.get('from') ?? '') || undefined;
    body.user = String(formData.get('user') ?? '') || undefined;
    body.pass = String(formData.get('pass') ?? '') || undefined;
  } else {
    body.url = String(formData.get('url') ?? '') || undefined;
    body.method = String(formData.get('method') ?? 'POST');
    body.bodyTemplate = String(formData.get('bodyTemplate') ?? '') || undefined;
    const headersRaw = String(formData.get('headersJson') ?? '').trim();
    if (headersRaw) {
      try {
        body.headers = JSON.parse(headersRaw);
      } catch {
        fail('/settings/notifications', new Error('هيدرز المزوّد لازم تكون JSON صحيح'));
      }
    }
  }
  try {
    await api(`/notifications/channels/${channel}`, { method: 'POST', body: JSON.stringify(body) });
  } catch (e) {
    fail('/settings/notifications', e);
  }
  revalidatePath('/settings/notifications');
  redirect('/settings/notifications?ok=' + encodeURIComponent('الإعدادات اتحفظت'));
}

export async function retryDeliveryAction(formData: FormData) {
  const id = String(formData.get('id') ?? '');
  try {
    await api(`/notifications/deliveries/${id}/retry`, { method: 'POST', body: JSON.stringify({}) });
  } catch (e) {
    fail('/settings/notifications', e);
  }
  revalidatePath('/settings/notifications');
  redirect('/settings/notifications?ok=' + encodeURIComponent('اتعملت محاولة إرسال جديدة'));
}

// ---------- بوابة الموكل والمستندات ----------
