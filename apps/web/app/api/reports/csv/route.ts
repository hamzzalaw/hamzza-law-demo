import { NextRequest } from 'next/server';
import { cookies } from 'next/headers';

const BASE = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

export async function GET(req: NextRequest) {
  const token = (await cookies()).get('hl_token')?.value;
  if (!token) return new Response('unauthorized', { status: 401 });
  const qs = req.nextUrl.searchParams.toString();
  const res = await fetch(`${BASE}/reports/cases.csv?${qs}`, { headers: { authorization: `Bearer ${token}` }, cache: 'no-store' });
  if (!res.ok) return new Response('error', { status: res.status });
  return new Response(res.body, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'attachment; filename="hamzza-cases.csv"',
      'cache-control': 'private, no-store',
    },
  });
}
