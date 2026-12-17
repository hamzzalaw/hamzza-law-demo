import { NextRequest } from 'next/server';
import { cookies } from 'next/headers';

const BASE = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

async function proxy(req: NextRequest, path: string, type: string, name: string) {
  const token = (await cookies()).get('hl_token')?.value;
  if (!token) return new Response('unauthorized', { status: 401 });
  const qs = req.nextUrl.search ?? '';
  const res = await fetch(`${BASE}${path}${qs}`, { headers: { authorization: `Bearer ${token}` }, cache: 'no-store' });
  if (!res.ok) return new Response('failed', { status: res.status });
  const headers = new Headers();
  headers.set('content-type', type);
  headers.set('content-disposition', `attachment; filename="report.xls"; filename*=UTF-8''${encodeURIComponent(name)}`);
  headers.set('cache-control', 'private, no-store');
  return new Response(res.body, { headers });
}

export async function GET(req: NextRequest) {
  return proxy(req, '/reports/cases.xls', 'application/vnd.ms-excel; charset=utf-8', 'تقرير-القضايا.xls');
}
