'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { api, ApiError } from '@/lib/api';
import { fail } from './_shared';

export async function loginAction(formData: FormData) {
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  let token: string | null = null;
  let expiresAt: string | null = null;
  let challenge: string | null = null;
  try {
    const res = await api('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }), token: '' });
    if (res.twoFactorRequired) {
      challenge = res.challenge;
    } else {
      token = res.token;
      expiresAt = res.expiresAt;
    }
  } catch (e) {
    fail('/login', e);
  }
  const jar = await cookies();
  if (challenge) {
    // خطوة تحقق مؤقتة، ٥ دقايق بس، ومش جلسة دخول
    jar.set('hl_2fa', challenge, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 300 });
    redirect('/login/2fa');
  }
  jar.set('hl_token', token!, { httpOnly: true, sameSite: 'lax', path: '/', expires: new Date(expiresAt!) });
  redirect('/');
}

/** الخطوة التانية: كود تطبيق المصادقة أو كود استرجاع. */

export async function verifyTwoFactorAction(formData: FormData) {
  const code = String(formData.get('code') ?? '').trim();
  const jar = await cookies();
  const challenge = jar.get('hl_2fa')?.value;
  if (!challenge) redirect('/login?error=' + encodeURIComponent('انتهت صلاحية خطوة التحقق، سجّل الدخول تاني'));
  try {
    const res = await api('/auth/2fa/verify', { method: 'POST', body: JSON.stringify({ challenge, code }), token: '' });
    jar.set('hl_token', res.token, { httpOnly: true, sameSite: 'lax', path: '/', expires: new Date(res.expiresAt) });
    jar.delete('hl_2fa');
    redirect(res.user?.mustChangePassword ? '/change-password' : '/');
  } catch (e) {
    fail('/login/2fa', e);
  }
}

export async function cancelTwoFactorAction() {
  const jar = await cookies();
  jar.delete('hl_2fa');
  redirect('/login');
}

export async function logoutAction() {
  try {
    await api('/auth/logout', { method: 'POST' });
  } catch {
    /* the session may already be gone */
  }
  (await cookies()).delete('hl_token');
  redirect('/login');
}

export async function changePasswordAction(formData: FormData) {
  const currentPassword = String(formData.get('currentPassword') ?? '');
  const newPassword = String(formData.get('newPassword') ?? '');
  const confirm = String(formData.get('confirm') ?? '');
  if (newPassword !== confirm) redirect('/change-password?error=' + encodeURIComponent('الباسورد الجديد وتأكيده مش زي بعض'));
  try {
    await api('/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) });
  } catch (e) {
    fail('/change-password', e);
  }
  redirect('/?ok=' + encodeURIComponent('الباسورد اتغيّر'));
}

// ── إصدارات المستند ──
