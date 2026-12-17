import { NextRequest } from 'next/server';
import { cookies } from 'next/headers';

const BASE = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

/** بيمرّر ملف ZIP القضية من الـAPI للمتصفح بنفس اسم الملف العربي. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const token = (await cookies()).get('hl_token')?.value;
  if (!token) return new Response('unauthorized', { status: 401 });

  const res = await fetch(`${BASE}/documents/case/${id}/export`, {
    headers: { authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!res.ok) return new Response('not found', { status: res.status });

  const headers = new Headers();
  headers.set('content-type', 'application/zip');
  const apiName = res.headers.get('content-disposition') ?? '';
  const arabicName = `قضية-${id}.zip`;
  headers.set('content-disposition', `attachment; filename="case.zip"; filename*=UTF-8''${encodeURIComponent(arabicName)}`);
  headers.set('cache-control', 'private, no-store');
  return new Response(res.body, { headers });
}
