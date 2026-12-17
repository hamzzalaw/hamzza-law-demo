'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { api, ApiError } from '@/lib/api';
import { fail } from './_shared';

export async function createRoleAction(formData: FormData) {
  const body = { nameAr: String(formData.get('nameAr') ?? ''), permissions: formData.getAll('permissions').map(String) };
  try {
    await api('/roles', { method: 'POST', body: JSON.stringify(body) });
  } catch (e) {
    fail('/settings/roles', e);
  }
  revalidatePath('/settings/roles');
  redirect('/settings/roles?ok=' + encodeURIComponent('الدور اتضاف'));
}

export async function updateRolePermissionsAction(formData: FormData) {
  const id = String(formData.get('id') ?? '');
  const permissions = formData.getAll('permissions').map(String);
  try {
    await api(`/roles/${id}`, { method: 'PATCH', body: JSON.stringify({ permissions }) });
  } catch (e) {
    fail('/settings/roles', e);
  }
  revalidatePath('/settings/roles');
  redirect(`/settings/roles?role=${id}&ok=` + encodeURIComponent('الصلاحيات اتحفظت'));
}

export async function deleteRoleAction(formData: FormData) {
  const id = String(formData.get('id') ?? '');
  try {
    await api(`/roles/${id}`, { method: 'DELETE' });
  } catch (e) {
    fail('/settings/roles', e);
  }
  revalidatePath('/settings/roles');
  redirect('/settings/roles?ok=' + encodeURIComponent('الدور اتحذف'));
}

// ---------- الاستيراد ----------
