import { NextResponse } from 'next/server';

import { readSessionCookie, revokeSessionCookie, serializeExpiredSessionCookie } from '@saasflix/runtime';

export async function POST(request: Request): Promise<NextResponse> {
  await revokeSessionCookie(readSessionCookie(request.headers.get('cookie')));

  const response = NextResponse.json({ ok: true });
  response.headers.append('set-cookie', serializeExpiredSessionCookie());
  return response;
}

