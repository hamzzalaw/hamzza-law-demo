'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { api, ApiError } from '@/lib/api';
import { fail } from './_shared';

export async function createUserAction(formData: FormData) {
  const body = {
    username: String(formData.get('username') ?? ''),
    email: String(formData.get('email') ?? ''),
    password: String(formData.get('password') ?? ''),
    fullNameAr: String(formData.get('fullNameAr') ?? ''),
    jobTitle: String(formData.get('jobTitle') ?? ''),
    role: String(formData.get('role') ?? ''),
  };
  try {
    await api('/users', { method: 'POST', body: JSON.stringify(body) });
  } catch (e) {
    fail('/settings/users', e);
  }
  revalidatePath('/settings/users');
  redirect('/settings/users?ok=' + encodeURIComponent('المستخدم اتضاف'));
}

export async function setUserActiveAction(formData: FormData) {
  const id = String(formData.get('id') ?? '');
  const isActive = String(formData.get('isActive') ?? '') === 'true';
  try {
    await api('/users/' + id, { method: 'PATCH', body: JSON.stringify({ isActive }) });
  } catch (e) {
    fail('/settings/users', e);
  }
  revalidatePath('/settings/users');
  redirect('/settings/users?ok=' + encodeURIComponent(isActive ? 'الحساب اتفعّل' : 'الحساب اتوقف'));
}

export async function resetUserPasswordAction(formData: FormData) {
  const id = String(formData.get('id') ?? '');
  const password = String(formData.get('password') ?? '');
  try {
    await api('/users/' + id + '/reset-password', { method: 'POST', body: JSON.stringify({ password }) });
  } catch (e) {
    fail('/settings/users', e);
  }
  revalidatePath('/settings/users');
  redirect('/settings/users?ok=' + encodeURIComponent('الباسورد اتغيّر، وكل جلساته القديمة اتقفلت'));
}

export async function deleteUserAction(formData: FormData) {
  const id = String(formData.get('id') ?? '');
  try {
    await api('/users/' + id, { method: 'DELETE' });
  } catch (e) {
    fail('/settings/users', e);
  }
  revalidatePath('/settings/users');
  redirect('/settings/users?ok=' + encodeURIComponent('الحساب اتحذف'));
}

export async function setPermissionAction(formData: FormData) {
  const id = String(formData.get('id') ?? '');
  const key = String(formData.get('key') ?? '');
  const allowed = String(formData.get('allowed') ?? '') === 'true';
  try {
    await api(`/users/${id}/permissions`, { method: 'PATCH', body: JSON.stringify({ key, allowed }) });
  } catch (e) {
    fail(`/settings/users?tab=permissions&user=${id}`, e);
  }
  revalidatePath('/settings/users');
  redirect(`/settings/users?tab=permissions&user=${id}&ok=` + encodeURIComponent(allowed ? 'الصلاحية اتفعّلت' : 'الصلاحية اتقفلت'));
}

// ---------- المالية ----------
