import { NextRequest, NextResponse } from 'next/server';

const BASE = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

/**
 * رابط المعاينة: بياخد التوكن من الـURL، يستبدله بجلسة من الـAPI،
 * يحطه في كوكي ويدخل على الرئيسية على طول — من غير صفحة دخول.
 */
function publicBase(req: NextRequest): string {
  // خلف النفق الطلب بيوصل من localhost، فلازم نبني الروابط من الهيدرز اللي النفق بيبعتها
  const proto = req.headers.get('x-forwarded-proto') ?? req.nextUrl.protocol.replace(':', '');
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? req.nextUrl.host;
  return `${proto}://${host}`;
}

export async function GET(req: NextRequest) {
  const base = publicBase(req);
  const token = req.nextUrl.searchParams.get('t') ?? '';
  if (!token) return NextResponse.redirect(new URL('/login?error=' + encodeURIComponent('رابط المعاينة ناقص'), base));

  const res = await fetch(`${BASE}/auth/preview`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token }),
    cache: 'no-store',
  });

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const msg = body?.message ?? 'رابط المعاينة غير صالح أو منتهي';
    return NextResponse.redirect(new URL('/login?error=' + encodeURIComponent(msg), base));
  }

  const session = await res.json();
  // تحويل نسبي: خلف النفق الهوست الداخلي localhost، فالتحويل المطلق كان بيروح لعنوان غلط
  const out = new NextResponse('<!doctype html><meta charset="utf-8"><script>location.replace("/")</script>', {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });
  out.cookies.set('hl_token', session.token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    expires: new Date(session.expiresAt),
  });
  return out;
}
