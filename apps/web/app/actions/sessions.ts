'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { api, ApiError } from '@/lib/api';
import { fail } from './_shared';

export async function scheduleSessionAction(caseId: string, formData: FormData) {
  try {
    await api('/sessions', {
      method: 'POST',
      body: JSON.stringify({
        caseId,
        date: formData.get('date'),
        time: formData.get('time') || '09:00',
        courtroom: formData.get('courtroom') || null,
        notes: formData.get('notes') || null,
        overrideConflict: formData.get('overrideConflict') === 'on',
        overrideReason: formData.get('overrideReason') || null,
      }),
    });
  } catch (e) {
    fail(`/cases/${caseId}`, e);
  }
  redirect(`/cases/${caseId}?ok=${encodeURIComponent('تمت جدولة الجلسة وتحديث الأجندة')}`);
}

export async function decisionAction(caseId: string, sessionId: string, formData: FormData) {
  const decisionType = String(formData.get('decisionType') ?? 'ADJOURNED');
  const body: any = {
    decisionType,
    attendanceStatus: formData.get('attendanceStatus') || 'ATTENDED',
    whatHappened: formData.get('whatHappened') || null,
    nextRequiredAction: formData.get('nextRequiredAction') || null,
    reason: formData.get('reason') || null,
    overrideConflict: formData.get('overrideConflict') === 'on',
    overrideReason: formData.get('overrideReason') || null,
  };
  if (decisionType === 'ADJOURNED') {
    body.nextSessionDate = formData.get('nextSessionDate');
    body.nextSessionTime = formData.get('nextSessionTime') || '09:00';
    body.courtId = formData.get('courtId') || null;
    body.circuitId = formData.get('circuitId') || null;
  }
  if (decisionType === 'RESERVED_FOR_JUDGMENT') {
    body.judgmentAnnouncementAt = formData.get('judgmentAnnouncementAt') || null;
  }
  if (decisionType === 'REFERRED_TO_EXPERT') {
    body.expertOfficeId = formData.get('expertOfficeId') || null;
    body.expertAppointmentAt = formData.get('expertAppointmentAt') || null;
    body.expertDepositAmount = formData.get('expertDepositAmount') || null;
    body.requiredDocuments = formData.get('requiredDocuments') || null;
  }
  if (decisionType === 'SUSPENDED') {
    body.suspensionType = formData.get('suspensionType') || null;
    body.suspensionReason = formData.get('suspensionReason') || null;
    body.reviewDate = formData.get('reviewDate') || null;
    body.requiredProcedure = formData.get('requiredProcedure') || null;
  }
  if (decisionType === 'JUDGMENT') {
    body.judgment = {
      date: formData.get('judgmentDate'),
      type: formData.get('judgmentType'),
      details: formData.get('judgmentDetails'),
      appealRoute: formData.get('appealRoute') || null,
      inAbsentia: formData.get('inAbsentia') === 'on',
      deadlineProcedureKey: formData.get('deadlineProcedureKey') || null,
      deadlineStartDate: formData.get('deadlineStartDate') || null,
    };
  }
  try {
    const res = await api(`/sessions/${sessionId}/decision`, { method: 'POST', body: JSON.stringify(body) });
    const msg = res.nextSession
      ? 'تم تسجيل التأجيل، والموعد الجديد اتحدّث في الأجندة'
      : 'تم تسجيل قرار الجلسة';
    redirect(`/cases/${caseId}?ok=${encodeURIComponent(msg)}`);
  } catch (e) {
    fail(`/cases/${caseId}`, e);
  }
}
