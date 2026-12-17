'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { api, ApiError } from '@/lib/api';
import { fail } from './_shared';

export async function uploadDocumentAction(caseId: string, formData: FormData) {
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) {
    redirect(`/cases/${caseId}?error=${encodeURIComponent('اختر ملفًا أولًا')}`);
  }
  const fd = new FormData();
  fd.append('file', file as File);
  fd.append('caseId', caseId);
  fd.append('categoryId', String(formData.get('categoryId') ?? ''));
  fd.append('title', String(formData.get('title') ?? ''));
  const partyId = String(formData.get('partyId') ?? '');
  if (partyId) fd.append('partyId', partyId);
  try {
    await api('/documents', { method: 'POST', body: fd });
  } catch (e) {
    fail(`/cases/${caseId}`, e);
  }
  redirect(`/cases/${caseId}?ok=${encodeURIComponent('تم رفع المستند')}`);
}

export async function deleteDocumentAction(caseId: string, documentId: string) {
  try {
    await api(`/documents/${documentId}`, { method: 'DELETE' });
  } catch (e) {
    fail(`/cases/${caseId}`, e);
  }
  redirect(`/cases/${caseId}?ok=${encodeURIComponent('تم حذف المستند (حذف ناعم ومسجّل)')}`);
}

export async function uploadDocumentVersionAction(docId: string, caseId: string, formData: FormData) {
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) {
    redirect(`/cases/${caseId}/documents/${docId}?error=` + encodeURIComponent('اختار ملف الأول'));
  }
  const fd = new FormData();
  fd.append('file', file as File);
  try {
    await api(`/documents/${docId}/version`, { method: 'POST', body: fd });
  } catch (e) {
    fail(`/cases/${caseId}/documents/${docId}`, e);
  }
  revalidatePath(`/cases/${caseId}/documents/${docId}`);
  redirect(`/cases/${caseId}/documents/${docId}?ok=` + encodeURIComponent('الإصدار الجديد اترفع'));
}

export async function restoreDocumentVersionAction(docId: string, caseId: string, versionId: string) {
  try {
    await api(`/documents/${docId}/versions/${versionId}/restore`, { method: 'POST', body: JSON.stringify({}) });
  } catch (e) {
    fail(`/cases/${caseId}/documents/${docId}`, e);
  }
  revalidatePath(`/cases/${caseId}/documents/${docId}`);
  redirect(`/cases/${caseId}/documents/${docId}?ok=` + encodeURIComponent('الإصدار القديم اترجع كإصدار جديد'));
}

// ---------- التحقق بخطوتين من داخل الإعدادات ----------

export async function runOcrAction(documentId: string, caseId: string) {
  try {
    await api(`/ocr/${documentId}/run`, { method: 'POST', body: JSON.stringify({}) });
  } catch (e) {
    fail(`/cases/${caseId}/documents/${documentId}`, e);
  }
  revalidatePath(`/cases/${caseId}/documents/${documentId}`);
  redirect(`/cases/${caseId}/documents/${documentId}?ok=` + encodeURIComponent('المسح الضوئي خلص'));
}

export async function signDocumentAction(documentId: string, caseId: string, formData: FormData) {
  const signerName = String(formData.get('signerName') ?? '').trim();
  const image = String(formData.get('image') ?? '');
  try {
    await api(`/signatures/${documentId}`, { method: 'POST', body: JSON.stringify({ signerName, image }) });
  } catch (e) {
    fail(`/cases/${caseId}/documents/${documentId}`, e);
  }
  revalidatePath(`/cases/${caseId}/documents/${documentId}`);
  redirect(`/cases/${caseId}/documents/${documentId}?ok=` + encodeURIComponent('اتوقّع المستند وختمنا التوقيع على نسخة PDF'));
}
