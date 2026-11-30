'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { endSession, startSession } from '@/lib/auth';
import { authConfig, googleSignIn } from '@/lib/env';
import { createRateLimiter } from '@/lib/rate-limit';
import { passwordMatches, safeNextPath } from '@/lib/session';

export interface LoginState {
  error: string | null;
}

const WINDOW_MS = 15 * 60_000;
// Per client, and a ceiling across all clients: X-Forwarded-For can be forged
// where no trusted proxy sets it, so the per-IP limit alone is not enough.
const perClient = createRateLimiter(10, WINDOW_MS);
const overall = createRateLimiter(200, WINDOW_MS);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function clientKey(): Promise<string> {
  const h = await headers();
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown';
}

export async function login(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const config = authConfig();
  if (!config.ok) {
    return { error: 'Admin sign-in is not configured on this server yet.' };
  }
  // With Google sign-in on, the shared password is off unless kept on (#28 item 10).
  const google = googleSignIn();
  if (google.ok && !google.value.passwordLogin) {
    return { error: 'Sign in with Google instead.' };
  }

  const key = await clientKey();
  if (!perClient.attempt(key) || !overall.attempt('*')) {
    const wait = Math.max(perClient.retryAfterMs(key), overall.retryAfterMs('*'));
    return {
      error: `Too many attempts. Try again in ${Math.max(1, Math.ceil(wait / 60_000))} min.`,
    };
  }

  const password = formData.get('password');
  if (
    typeof password !== 'string' ||
    !(await passwordMatches(password, config.value.ADMIN_PASSWORD))
  ) {
    // A flat delay on every failure: slows guessing, and hides nothing timing-wise.
    await sleep(400);
    return { error: 'That password is not right.' };
  }

  perClient.reset(key);
  await startSession();
  redirect(safeNextPath(formData.get('next')));
}

export async function logout(): Promise<void> {
  await endSession();
  redirect('/login');
}
