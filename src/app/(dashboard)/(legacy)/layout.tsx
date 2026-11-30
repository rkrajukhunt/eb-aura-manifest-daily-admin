import { Suspense, type ReactNode } from 'react';

import { NavigationProgress } from '@/components/client';
import { dbConfig } from '@/lib/env';
import { NAV_ROUTES } from '@/lib/nav';

/**
 * Pages that have not moved to shadcn/ui yet live in this route group (the
 * folder name does not change any URL). `.legacy-root` keeps the old
 * stylesheet working for them; each page moves out of this folder as it is
 * migrated, and the folder is deleted in phase 5.
 */
export default function LegacyLayout({ children }: { children: ReactNode }) {
  const db = dbConfig();
  return (
    <div className="legacy-root flex-1 bg-muted/40">
      <Suspense fallback={null}>
        <NavigationProgress routes={NAV_ROUTES} />
      </Suspense>
      <div className="content">
        {db.ok ? (
          children
        ) : (
          <div className="notice notice-warn" role="alert">
            <strong>The database is not configured.</strong>
            <p>
              Set these in <code>.env.local</code> (see <code>.env.example</code>) and restart the
              server:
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
      </div>
    </div>
  );
}
