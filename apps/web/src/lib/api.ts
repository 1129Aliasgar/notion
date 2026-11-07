import { NextResponse } from 'next/server';

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function readJson<T = any>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

export function parseRole(value: unknown): 'VIEW' | 'COMMENT' | 'EDIT' | null {
  return value === 'VIEW' || value === 'COMMENT' || value === 'EDIT' ? value : null;
}
