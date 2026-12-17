'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { api, ApiError } from '@/lib/api';
import { fail } from './_shared';

export async function createCaseAction(formData: FormData) {
  const clientIds = formData.getAll('clientId').map(String).filter(Boolean);
  const clientNames = formData.getAll('clientName').map(String);
  const opponentNames = formData.getAll('opponentName').map(String).filter((n) => n.trim());
  const parties = [
    ...clientIds.map((id, i) => ({ clientId: id, name: clientNames[i] || 'موكل', role: 'CLIENT', isPrimary: i === 0 })),
    ...opponentNames.map((name) => ({ name, role: 'OPPONENT' })),
  ];
  if (!parties.some((p) => p.role === 'CLIENT')) {
    redirect(`/cases/new?error=${encodeURIComponent('لازم تختار موكل')}`);
  }
  let id = '';
  try {
    const res = await api('/cases', {
      method: 'POST',
      body: JSON.stringify({
        caseNumber: formData.get('caseNumber'),
        caseYear: Number(formData.get('caseYear')),
        categoryId: formData.get('categoryId'),
        subcategoryId: formData.get('subcategoryId') || null,
        degree: formData.get('degree') || null,
        courtId: formData.get('courtId') || null,
        circuitId: formData.get('circuitId') || null,
        courtroom: formData.get('courtroom') || null,
        subject: formData.get('subject'),
        claims: formData.get('claims') || null,
        claimAmount: formData.get('claimAmount') || null,
        registeredAt: formData.get('registeredAt'),
        responsibleLawyerId: formData.get('responsibleLawyerId') || null,
        nextRequiredAction: formData.get('nextRequiredAction') || null,
        notes: formData.get('notes') || null,
        parties,
        overrideDuplicate: formData.get('overrideDuplicate') === 'on',
        overrideReason: formData.get('overrideReason') || null,
      }),
    });
    id = res.id;
  } catch (e) {
    fail('/cases/new', e);
  }
  redirect(`/cases/${id}?ok=${encodeURIComponent('تم تسجيل القضية')}`);
}

export async function changeStatusAction(caseId: string, formData: FormData) {
  try {
    await api(`/cases/${caseId}/status`, {
      method: 'POST',
      body: JSON.stringify({ status: formData.get('status'), reason: formData.get('reason') || null }),
    });
  } catch (e) {
    fail(`/cases/${caseId}`, e);
  }
  redirect(`/cases/${caseId}?ok=${encodeURIComponent('تم تغيير حالة القضية')}`);
}

export async function archiveCaseAction(caseId: string, formData: FormData) {
  try {
    await api(`/cases/${caseId}/archive`, {
      method: 'POST',
      body: JSON.stringify({ reason: formData.get('reason') || null, force: formData.get('force') === 'on' }),
    });
  } catch (e) {
    fail(`/cases/${caseId}`, e);
  }
  redirect(`/cases/${caseId}?ok=${encodeURIComponent('تم نقل القضية للأرشيف مع الاحتفاظ بكل بياناتها')}`);
}

export async function restoreCaseAction(caseId: string) {
  try {
    await api(`/cases/${caseId}/restore`, { method: 'POST', body: JSON.stringify({ reason: 'استرجاع من الأرشيف' }) });
  } catch (e) {
    fail(`/cases/${caseId}`, e);
  }
  redirect(`/cases/${caseId}?ok=${encodeURIComponent('تم استرجاع القضية')}`);
}

export async function reviewDeadlineAction(deadlineId: string, caseId: string, formData: FormData) {
  try {
    await api(`/deadlines/${deadlineId}/review`, {
      method: 'POST',
      body: JSON.stringify({
        approvedStartDate: formData.get('approvedStartDate'),
        approvedEndDate: formData.get('approvedEndDate'),
        legalNotes: formData.get('legalNotes'),
      }),
    });
  } catch (e) {
    fail(`/cases/${caseId}`, e);
  }
  redirect(`/cases/${caseId}?ok=${encodeURIComponent('تم اعتماد الميعاد بعد المراجعة')}`);
}

export async function deadlineActionTakenAction(deadlineId: string, caseId: string, formData: FormData) {
  try {
    await api(`/deadlines/${deadlineId}/action`, {
      method: 'POST',
      body: JSON.stringify({ actionTakenAt: formData.get('actionTakenAt'), actionReference: formData.get('actionReference') || null }),
    });
  } catch (e) {
    fail(`/cases/${caseId}`, e);
  }
  redirect(`/cases/${caseId}?ok=${encodeURIComponent('تم تسجيل اتخاذ الإجراء وإيقاف تنبيهات الميعاد')}`);
}

export async function setDocumentVisibilityAction(caseId: string, documentId: string, formData: FormData) {
  const visible = String(formData.get('visible') ?? '') === 'true';
  try {
    await api(`/documents/${documentId}/visibility`, { method: 'PATCH', body: JSON.stringify({ visible }) });
  } catch (e) {
    fail(`/cases/${caseId}`, e);
  }
  revalidatePath(`/cases/${caseId}`);
  redirect(`/cases/${caseId}?ok=` + encodeURIComponent(visible ? 'المستند بقى ظاهر للموكل' : 'المستند اتخفى عن الموكل'));
}

// ---------- OCR ----------
