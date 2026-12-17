import { NextRequest } from 'next/server';
import { cookies } from 'next/headers';

const BASE = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

export async function GET(req: NextRequest) {
  const token = (await cookies()).get('hl_token')?.value;
  if (!token) return new Response('unauthorized', { status: 401 });
  const qs = req.nextUrl.search ?? '';
  const res = await fetch(`${BASE}/reports/summary.pdf${qs}`, { headers: { authorization: `Bearer ${token}` }, cache: 'no-store' });
  if (!res.ok) return new Response('failed', { status: res.status });
  const headers = new Headers();
  headers.set('content-type', 'application/pdf');
  headers.set('content-disposition', `attachment; filename="report.pdf"; filename*=UTF-8''${encodeURIComponent('تقرير-القضايا.pdf')}`);
  headers.set('cache-control', 'private, no-store');
  return new Response(res.body, { headers });
}
