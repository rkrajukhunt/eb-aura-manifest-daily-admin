import { Suspense, type ReactNode } from 'react';

import { NavigationProgress, NavLinks } from '@/components/client';
import { adminIdentity, requireAdmin } from '@/lib/auth';
import { dbConfig } from '@/lib/env';

import { logout } from '../actions';

// Every page here reads live data behind a session check — never prerendered.
export const dynamic = 'force-dynamic';

const LINKS = [
  { href: '/', label: 'Overview', icon: '◎' },
  { href: '/users', label: 'Users', icon: '☰' },
  { href: '/subscriptions', label: 'Subscriptions', icon: '◈' },
  { href: '/activity', label: 'Activity', icon: '↯' },
  { href: '/jobs', label: 'Jobs', icon: '⚙' },
  { href: '/funnel', label: 'Funnel', icon: '▽' },
  { href: '/ai-usage', label: 'AI usage', icon: '✦' },
  { href: '/notifications', label: 'Notifications', icon: '◔' },
  { href: '/quality', label: 'Quality', icon: '✓' },
  { href: '/costs', label: 'Voice & storage', icon: '♪' },
  { href: '/support', label: 'Support', icon: '✉' },
  { href: '/ads', label: 'Ads', icon: '▲' },
  { href: '/app-config', label: 'App versions & switches', icon: '⇪' },
  { href: '/test-users', label: 'Test users', icon: '⚑' },
];

/** Host only — never the user or password — so it is clear which database this is. */
function databaseHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return 'unknown host';
  }
}

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  await requireAdmin();
  const db = dbConfig();
  const identity = await adminIdentity();

  return (
    <div className="shell legacy-root">
      <Suspense fallback={null}>
        <NavigationProgress routes={LINKS.map((l) => l.href)} />
      </Suspense>
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-orb" aria-hidden />
          <span>
            Aura <span className="brand-sub">Admin</span>
          </span>
        </div>
        <nav aria-label="Main">
          <NavLinks links={LINKS} />
        </nav>
        <div className="sidebar-foot">
          <p className="sidebar-note">
            <span className="dot dot-live" aria-hidden /> Read-only · app versions editable · test
            users via backend
            {db.ok && (
              <>
                {' · '}
                <span className="mono" title="Database host">
                  {databaseHost(db.value.DATABASE_URL)}
                </span>
              </>
            )}
          </p>
          <p className="sidebar-note">
            {identity ? (
              <>
                Signed in as <strong>{identity}</strong>
              </>
            ) : (
              'Signed in with the shared password'
            )}
          </p>
          <form action={logout}>
            <button type="submit" className="button button-ghost button-block">
              Sign out
            </button>
          </form>
        </div>
      </aside>

      <main className="content">
        {db.ok ? (
          children
        ) : (
          <div className="notice notice-warn" role="alert">
            <strong>The database is not configured.</strong>
            <p>
              Set these in <code>apps/admin/.env.local</code> (see <code>.env.example</code>) and
              restart the server:
            </p>
            <ul>
              {db.problems.map((problem) => (
                <li key={problem}>
                  <code>{problem}</code>
                </li>
              ))}
            </ul>
          </div>
        )}
      </main>
    </div>
  );
}
