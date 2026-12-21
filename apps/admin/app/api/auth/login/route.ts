import { NextResponse } from 'next/server';

import { loginWithPassword } from '@saasflix/runtime';

function getStringField(body: Record<string, unknown>, field: string): string | null {
  const value = body[field];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export async function POST(request: Request): Promise<NextResponse> {
  const body: unknown = await request.json();
  if (typeof body !== 'object' || body === null) {
    return NextResponse.json({ error: { code: 'invalid_request', message: 'Expected a JSON object.' } }, { status: 400 });
  }

  const fields = body as Record<string, unknown>;
  const email = getStringField(fields, 'email');
  const password = getStringField(fields, 'password');
  const deviceLabel = getStringField(fields, 'deviceLabel') ?? request.headers.get('user-agent') ?? 'unknown device';
  const ipAddress = request.headers.get('x-forwarded-for')?.split(',').at(0)?.trim() ?? 'unknown';

  if (email === null || password === null) {
    return NextResponse.json({ error: { code: 'invalid_request', message: 'Email and password are required.' } }, { status: 400 });
  }

  const result = await loginWithPassword({ email, password, deviceLabel, ipAddress });
  if (!result.ok) {
    return NextResponse.json({ error: { code: 'invalid_credentials', message: 'Invalid credentials.' } }, { status: 401 });
  }

  const response = NextResponse.json({
    user: {
      userId: result.actor.userId,
      email: result.actor.email,
      roles: result.actor.roles,
      plan: result.actor.plan
    },
    expiresAt: result.expiresAt
  });
  response.headers.append('set-cookie', result.setCookie);
  return response;
}

