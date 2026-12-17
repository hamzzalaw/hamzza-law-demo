import { NextRequest } from 'next/server';
import { cookies } from 'next/headers';

const BASE = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

async function proxy(req: NextRequest, action: string, method: 'GET' | 'POST' | 'DELETE') {
  const token = (await cookies()).get('hl_token')?.value;
  if (!token) return new Response(JSON.stringify({ message: 'unauthorized' }), { status: 401 });
  const body = method === 'GET' ? undefined : await req.text();
  const res = await fetch(`${BASE}/push/${action}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body,
    cache: 'no-store',
  });
  return new Response(await res.text(), { status: res.status, headers: { 'content-type': 'application/json' } });
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  return proxy(req, action, 'GET');
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  return proxy(req, action, 'POST');
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  return proxy(req, action, 'DELETE');
}
