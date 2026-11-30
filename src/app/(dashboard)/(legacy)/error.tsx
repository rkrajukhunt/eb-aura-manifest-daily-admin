'use client';

import { useEffect } from 'react';

/**
 * A failed query (database unreachable, statement timeout…) lands here rather
 * than blanking the dashboard. In production Next strips the message from the
 * client; the server log has the detail under the same digest.
 */
export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="notice notice-danger" role="alert">
      <strong>This page could not load its data.</strong>
      <p>
        The database may be unreachable, or a query timed out. Check the server log
        {error.digest ? (
          <>
            {' '}
            for digest <code>{error.digest}</code>
          </>
        ) : null}
        .
      </p>
      {process.env.NODE_ENV !== 'production' && error.message && (
        <pre className="notice-detail">{error.message}</pre>
      )}
      <button type="button" className="button button-primary" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
