'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { api, ApiError } from '@/lib/api';
import { fail } from './_shared';

export async function createClientAction(formData: FormData) {
  let id = '';
  try {
    const res = await api('/clients', {
      method: 'POST',
      body: JSON.stringify({
        fullName: formData.get('fullName'),
        clientType: formData.get('clientType'),
        nationalId: formData.get('nationalId') || null,
        primaryPhone: formData.get('primaryPhone'),
        secondaryPhone: formData.get('secondaryPhone') || null,
        email: formData.get('email') || null,
        address: formData.get('address') || null,
        governorate: formData.get('governorate') || null,
        notes: formData.get('notes') || null,
      }),
    });
    id = res.id;
  } catch (e) {
    fail('/clients/new', e);
  }
  redirect(`/clients/${id}?ok=${encodeURIComponent('تم إنشاء ملف الموكل')}`);
}

export async function portalInviteAction(clientId: string) {
  let token = '';
  try {
    const res = await api(`/portal/clients/${clientId}/invite`, { method: 'POST', body: JSON.stringify({}) });
    token = res.token;
  } catch (e) {
    fail(`/clients/${clientId}`, e);
  }
  revalidatePath(`/clients/${clientId}`);
  redirect(`/clients/${clientId}?ok=` + encodeURIComponent(`رابط البوابة اتولد: /portal/${token}`));
}

export async function portalRevokeAction(clientId: string, inviteId: string) {
  try {
    await api(`/portal/invites/${inviteId}/revoke`, { method: 'POST', body: JSON.stringify({}) });
  } catch (e) {
    fail(`/clients/${clientId}`, e);
  }
  revalidatePath(`/clients/${clientId}`);
  redirect(`/clients/${clientId}?ok=` + encodeURIComponent('الرابط اتقفل'));
}
