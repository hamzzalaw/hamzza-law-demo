'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { api, ApiError } from '@/lib/api';
import { fail } from './_shared';

export async function createFeeAction(formData: FormData) {
  const body: any = {
    kind: String(formData.get('kind') ?? 'FEE'),
    title: String(formData.get('title') ?? ''),
    amount: Number(formData.get('amount') ?? 0),
    dueDate: String(formData.get('dueDate') ?? '') || undefined,
    caseId: String(formData.get('caseId') ?? '') || undefined,
    clientId: String(formData.get('clientId') ?? '') || undefined,
    description: String(formData.get('description') ?? '') || undefined,
  };
  try {
    await api('/finance/fees', { method: 'POST', body: JSON.stringify(body) });
  } catch (e) {
    fail('/finance', e);
  }
  revalidatePath('/finance');
  redirect('/finance?ok=' + encodeURIComponent('البند اتضاف'));
}

export async function addPaymentAction(formData: FormData) {
  const feeId = String(formData.get('feeId') ?? '');
  const body = { amount: Number(formData.get('amount') ?? 0), method: String(formData.get('method') ?? 'CASH') };
  try {
    await api(`/finance/fees/${feeId}/payments`, { method: 'POST', body: JSON.stringify(body) });
  } catch (e) {
    fail('/finance', e);
  }
  revalidatePath('/finance');
  redirect('/finance?ok=' + encodeURIComponent('الدفعة اتسجلت ورقم الإيصال اتولد'));
}

// ---------- الأدوار ----------
