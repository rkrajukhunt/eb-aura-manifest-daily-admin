'use client';

import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';

import { refreshDashboardCache } from '@/app/(dashboard)/actions';

/**
 * Live pages (Overview, Activity, Support): refetch on an interval while the
 * tab is visible, clearing the server's short query cache first so the
 * numbers are really new. Returns a manual refresh for the Refresh button.
 */
export function useLiveRefresh(queryKey: QueryKey, seconds = 60) {
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Callers pass a fresh array each render; key the callback on its contents.
  const keyHash = JSON.stringify(queryKey);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshDashboardCache().catch(() => undefined);
      await queryClient.invalidateQueries({ queryKey: JSON.parse(keyHash) as QueryKey });
    } finally {
      setRefreshing(false);
    }
  }, [queryClient, keyHash]);

  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, seconds * 1000);
    return () => window.clearInterval(id);
  }, [enabled, refresh, seconds]);

  return { refresh, refreshing, enabled, setEnabled };
}
