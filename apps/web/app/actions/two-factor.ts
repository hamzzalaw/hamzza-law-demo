'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { api, ApiError } from '@/lib/api';
import { fail } from './_shared';

export async function startTwoFactorAction() {
  try {
    await api('/auth/2fa/setup', { method: 'POST', body: JSON.stringify({}) });
  } catch (e) {
    fail('/settings', e);
  }
  redirect('/two-factor');
}

export async function enableTwoFactorAction(formData: FormData) {
  const code = String(formData.get('code') ?? '').trim();
  let codes: string[] = [];
  try {
    const res = await api('/auth/2fa/enable', { method: 'POST', body: JSON.stringify({ code }) });
    codes = res.recoveryCodes ?? [];
  } catch (e) {
    fail('/two-factor', e);
  }
  const jar = await cookies();
  jar.set('hl_2fa_codes', JSON.stringify(codes), { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 900 });
  redirect('/two-factor?codes=1');
}

export async function disableTwoFactorAction(formData: FormData) {
  const password = String(formData.get('password') ?? '');
  const code = String(formData.get('code') ?? '').trim();
  try {
    await api('/auth/2fa/disable', { method: 'POST', body: JSON.stringify({ password, code }) });
  } catch (e) {
    fail('/two-factor', e);
  }
  redirect('/settings?ok=' + encodeURIComponent('اتوقف التحقق بخطوتين على حسابك'));
}

export async function regenerateRecoveryCodesAction(formData: FormData) {
  const code = String(formData.get('code') ?? '').trim();
  let codes: string[] = [];
  try {
    const res = await api('/auth/2fa/recovery-codes', { method: 'POST', body: JSON.stringify({ code }) });
    codes = res.recoveryCodes ?? [];
  } catch (e) {
    fail('/two-factor', e);
  }
  const jar = await cookies();
  jar.set('hl_2fa_codes', JSON.stringify(codes), { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 900 });
  redirect('/two-factor?codes=1');
}

export async function clearRecoveryCodesCookieAction() {
  (await cookies()).delete('hl_2fa_codes');
  redirect('/two-factor');
}

// ---------- خطوات الأمان ----------
