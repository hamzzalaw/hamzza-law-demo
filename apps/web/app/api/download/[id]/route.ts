import { NextRequest } from 'next/server';
import { cookies } from 'next/headers';

const BASE = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

/** Streams a private document through the web app so the API never has to be public. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const token = (await cookies()).get('hl_token')?.value;
  if (!token) return new Response('unauthorized', { status: 401 });

  const res = await fetch(`${BASE}/documents/${id}/download`, {
    headers: { authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!res.ok) return new Response('not found', { status: res.status });

  const headers = new Headers();
  headers.set('content-type', res.headers.get('content-type') ?? 'application/octet-stream');
  headers.set('content-disposition', res.headers.get('content-disposition') ?? 'attachment');
  headers.set('cache-control', 'private, no-store');
  return new Response(res.body, { headers });
}
