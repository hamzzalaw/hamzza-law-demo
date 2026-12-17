'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { api, ApiError } from '@/lib/api';
import { fail } from './_shared';

export async function createBranchAction(formData: FormData) {
  const body = {
    name: String(formData.get('name') ?? ''),
    address: String(formData.get('address') ?? '') || undefined,
    phone: String(formData.get('phone') ?? '') || undefined,
  };
  try {
    await api('/reference/branches', { method: 'POST', body: JSON.stringify(body) });
  } catch (e) {
    fail('/settings/branches', e);
  }
  revalidatePath('/settings/branches');
  redirect('/settings/branches?ok=' + encodeURIComponent('الفرع اتضاف'));
}

export async function updateBranchAction(formData: FormData) {
  const id = String(formData.get('id') ?? '');
  const body: any = {};
  if (formData.get('phone') !== null) body.phone = String(formData.get('phone') ?? '');
  if (formData.get('address') !== null) body.address = String(formData.get('address') ?? '');
  if (formData.get('isMain') !== null) body.isMain = String(formData.get('isMain')) === 'true';
  try {
    await api(`/reference/branches/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
  } catch (e) {
    fail('/settings/branches', e);
  }
  revalidatePath('/settings/branches');
  redirect('/settings/branches?ok=' + encodeURIComponent('الفرع اتحدّث'));
}

export async function deleteBranchAction(formData: FormData) {
  const id = String(formData.get('id') ?? '');
  try {
    await api(`/reference/branches/${id}`, { method: 'DELETE' });
  } catch (e) {
    fail('/settings/branches', e);
  }
  revalidatePath('/settings/branches');
  redirect('/settings/branches?ok=' + encodeURIComponent('الفرع اتحذف'));
}

// ---------- قنوات الإشعارات ----------

export async function setSecurityStepAction(formData: FormData) {
  const key = String(formData.get('key') ?? '');
  const enabled = String(formData.get('enabled') ?? '') === 'true';
  if (key === 'twoFactor') redirect('/two-factor');
  let codes: string[] = [];
  try {
    const res = await api('/auth/security/step', { method: 'POST', body: JSON.stringify({ key, enabled }) });
    codes = res?.recoveryCodes ?? [];
  } catch (e) {
    fail('/settings', e);
  }
  if (codes.length) {
    (await cookies()).set('hl_2fa_codes', JSON.stringify(codes), { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 900 });
    redirect('/two-factor?codes=1');
  }
  revalidatePath('/settings');
  redirect('/settings?ok=' + encodeURIComponent(enabled ? 'اتفعّلت الخطوة' : 'اتوقفت الخطوة'));
}

export async function logoutAllDevicesAction() {
  try {
    const res = await api('/auth/security/logout-all', { method: 'POST', body: JSON.stringify({}) });
    revalidatePath('/settings');
    redirect('/settings?ok=' + encodeURIComponent(`اتقفلت ${res?.revoked ?? 0} جلسة على أجهزة تانية`));
  } catch (e) {
    fail('/settings', e);
  }
}

// ---------- الأجهزة ----------

export async function revokeDeviceAction(formData: FormData) {
  const id = String(formData.get('id') ?? '');
  try {
    await api(`/auth/security/devices/${id}/revoke`, { method: 'POST', body: JSON.stringify({}) });
  } catch (e) {
    fail('/settings', e);
  }
  revalidatePath('/settings');
  redirect('/settings?ok=' + encodeURIComponent('اتقفل الجهاز'));
}

// ---------- مصفوفة الصلاحيات ----------

export async function saveAccessAction(formData: FormData) {
  const body = {
    loginUsername: formData.get('loginUsername') === 'on',
    loginEmail: formData.get('loginEmail') === 'on',
    loginPhoneOtp: formData.get('loginPhoneOtp') === 'on',
    allowSelfRegistration: formData.get('allowSelfRegistration') === 'on',
    forcePasswordChange: formData.get('forcePasswordChange') === 'on',
    requireTwoFactorForAdmin: formData.get('requireTwoFactorForAdmin') === 'on',
  };
  try {
    await api('/settings/access', { method: 'PUT', body: JSON.stringify(body) });
  } catch (e) {
    fail('/settings', e);
  }
  revalidatePath('/settings');
  redirect('/settings?ok=' + encodeURIComponent('طرق الدخول اتحدّثت'));
}

export async function issueOtpAction(userId: string) {
  let code = '';
  try {
    const res = await api<{ code: string }>(`/settings/access/otp/${userId}`, { method: 'POST', body: JSON.stringify({}) });
    code = res.code;
  } catch (e) {
    fail('/settings', e);
  }
  revalidatePath('/settings');
  redirect('/settings?ok=' + encodeURIComponent(`كود الدخول: ${code} — صالح ١٠ دقايق`));
}
