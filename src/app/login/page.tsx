import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { isAdmin } from '@/lib/auth';
import { authConfig } from '@/lib/env';
import { safeNextPath } from '@/lib/session';

import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (await isAdmin()) redirect('/');

  const raw = (await searchParams).next;
  const next = safeNextPath(Array.isArray(raw) ? raw[0] : raw);
  const config = authConfig();

  return (
    <main className="login">
      <div className="login-card">
        <div className="brand brand-lg">
          <span className="brand-orb" aria-hidden />
          <span>
            Aura <span className="brand-sub">Admin</span>
          </span>
        </div>
        <p className="muted login-lede">
          Read-only view of Aura users and their activity. Sign in with the admin password.
        </p>

        {config.ok ? (
          <LoginForm next={next} />
        ) : (
          <div className="notice notice-warn" role="alert">
            <strong>Sign-in is not configured.</strong>
            <p>
              Set these in <code>apps/admin/.env.local</code> (see <code>.env.example</code>) and
              restart:
            </p>
            <ul>
              {config.problems.map((problem) => (
                <li key={problem}>
                  <code>{problem}</code>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </main>
  );
}
