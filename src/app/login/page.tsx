import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { isAdmin } from '@/lib/auth';
import { authConfig, googleSignIn } from '@/lib/env';
import { LOGIN_ERRORS } from '@/lib/google-auth';
import { safeNextPath } from '@/lib/session';

import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (await isAdmin()) redirect('/');

  const query = await searchParams;
  const raw = query.next;
  const next = safeNextPath(Array.isArray(raw) ? raw[0] : raw);
  const errorKey = Array.isArray(query.error) ? query.error[0] : query.error;
  // Only our own fixed messages: the error param picks one, it is never shown.
  const error = errorKey ? (LOGIN_ERRORS[errorKey] ?? null) : null;
  const config = authConfig();
  const google = googleSignIn();
  const googleOn = google.ok && google.value.enabled;
  const passwordOn = !google.ok || google.value.passwordLogin;

  return (
    <main className="login legacy-root">
      <div className="login-card">
        <div className="brand brand-lg">
          <span className="brand-orb" aria-hidden />
          <span>
            Aura <span className="brand-sub">Admin</span>
          </span>
        </div>
        <p className="muted login-lede">
          Read-only view of Aura users and their activity.{' '}
          {googleOn ? 'Sign in with your work Google account.' : 'Sign in with the admin password.'}
        </p>

        {error ? (
          <div className="notice notice-warn" role="alert">
            {error}
          </div>
        ) : null}

        {!google.ok ? (
          <div className="notice notice-warn" role="alert">
            <strong>Google sign-in is set up wrong.</strong>
            <ul>
              {google.problems.map((problem) => (
                <li key={problem}>
                  <code>{problem}</code>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {config.ok && googleOn ? (
          <a
            className="button button-primary login-google"
            href={next === '/' ? '/auth/google' : `/auth/google?next=${encodeURIComponent(next)}`}
          >
            Sign in with Google
          </a>
        ) : null}

        {config.ok ? (
          passwordOn ? (
            <LoginForm next={next} />
          ) : null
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
