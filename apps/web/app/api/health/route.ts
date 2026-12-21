import { NextResponse } from 'next/server';

export function GET(): NextResponse {
  return NextResponse.json({
    status: 'ok',
    surface: 'web',
    kind: 'liveness',
    timestamp: new Date().toISOString()
  });
}
