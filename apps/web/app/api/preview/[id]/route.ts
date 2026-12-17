import { NextRequest } from 'next/server';
import { cookies } from 'next/headers';

const BASE = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

/**
 * بيعرض المستند جوه المتصفح بدل ما ينزّله.
 * الرابط الموقّع بتاع التخزين مش بيظهر في المتصفح خالص — السيرفر بيجيبه بالتوكن ويمرّره.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const token = (await cookies()).get('hl_token')?.value;
  if (!token) return new Response('unauthorized', { status: 401 });

  const res = await fetch(`${BASE}/documents/${id}/download`, {
    headers: { authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!res.ok) return new Response('not found', { status: res.status });

  const type = res.headers.get('content-type') ?? 'application/octet-stream';
  const viewable = type === 'application/pdf' || type.startsWith('image/');
  if (!viewable) {
    return new Response('نوع الملف ده مش بيتعرض في المتصفح — نزّله بدل كده.', { status: 415 });
  }

  const headers = new Headers();
  headers.set('content-type', type);
  headers.set('content-disposition', 'inline');
  headers.set('cache-control', 'private, no-store');
  headers.set('x-content-type-options', 'nosniff');
  return new Response(res.body, { headers });
}
