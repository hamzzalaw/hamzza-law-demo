'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { api, ApiError } from '@/lib/api';
import { fail } from './_shared';

export async function createTaskAction(formData: FormData) {
  const back = String(formData.get('back') ?? '/tasks');
  try {
    await api('/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: formData.get('title'),
        caseId: formData.get('caseId') || null,
        description: formData.get('description') || null,
        assigneeId: formData.get('assigneeId') || null,
        priority: formData.get('priority') || 'NORMAL',
        dueDate: formData.get('dueDate') || null,
      }),
    });
  } catch (e) {
    fail(back, e);
  }
  redirect(`${back}?ok=${encodeURIComponent('تمت إضافة المهمة')}`);
}

export async function updateTaskAction(taskId: string, back: string, formData: FormData) {
  try {
    await api(`/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify({ status: formData.get('status') }) });
  } catch (e) {
    fail(back, e);
  }
  redirect(`${back}?ok=${encodeURIComponent('تم تحديث المهمة')}`);
}

// ── إدارة المستخدمين (أدمن فقط) ──
