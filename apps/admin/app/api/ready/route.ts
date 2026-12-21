import { NextResponse } from 'next/server';

import { checkReadiness } from '@saasflix/runtime';

export async function GET(): Promise<NextResponse> {
  const readiness = await checkReadiness('admin');
  return NextResponse.json(readiness, { status: readiness.status === 'ready' ? 200 : 503 });
}

