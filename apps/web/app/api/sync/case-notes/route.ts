import { NextRequest } from 'next/server';
import { cookies } from 'next/headers';

const BASE = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

/** استقبال الملاحظات المكتوبة أوفلاين من المتصفح — الكوكي هي الجلسة. */
export async function POST(req: NextRequest) {
  const token = (await cookies()).get('hl_token')?.value;
  if (!token) return Response.json({ message: 'مطلوب تسجيل الدخول' }, { status: 401 });
  const body = await req.text();
  const res = await fetch(`${BASE}/sync/case-notes`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body,
    cache: 'no-store',
  });
  return new Response(res.body, { status: res.status, headers: { 'content-type': 'application/json' } });
}
