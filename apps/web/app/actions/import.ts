'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { api, ApiError } from '@/lib/api';
import { fail } from './_shared';

export async function previewImportAction(formData: FormData) {
  const kind = String(formData.get('kind') ?? 'clients');
  const csv = String(formData.get('csv') ?? '');
  if (!csv.trim()) fail('/import', new Error('الصق محتوى الملف'));
  (await cookies()).set('hl_import', encodeURIComponent(csv).slice(0, 200000), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 900,
  });
  redirect(`/import?kind=${kind}&stage=preview`);
}

export async function commitImportAction(formData: FormData) {
  const kind = String(formData.get('kind') ?? 'clients');
  const jar = await cookies();
  const raw = jar.get('hl_import')?.value;
  if (!raw) redirect('/import?error=' + encodeURIComponent('انتهت صلاحية المعاينة — ارفع الملف تاني'));
  const csv = decodeURIComponent(raw);
  let res: any;
  try {
    res = await api('/import/commit', { method: 'POST', body: JSON.stringify({ kind, csv }) });
  } catch (e) {
    fail(`/import?kind=${kind}&stage=preview`, e);
  }
  jar.delete('hl_import');
  revalidatePath('/import');
  const msg =
    kind === 'cases'
      ? `اتضاف ${res.createdCases} قضية و${res.createdClients} موكل جديد`
      : `اتضاف ${res.createdClients} موكل`;
  redirect(`/import?kind=${kind}&ok=` + encodeURIComponent(msg + (res.skipped?.length ? ` — اتخطى ${res.skipped.length} صف مكرر` : '')));
}

// ---------- الفروع ----------
