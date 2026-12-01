'use client';

import type { QueryKey } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';

import { useRefreshData } from './use-refresh-data';

/**
 * Live pages (Overview, Activity, Support): an opt-in auto-refresh that
 * re-reads this page's data from the database every `seconds` while the tab
 * is visible. Off by default, so the page shows cached data until Refresh.
 */
export function useLiveRefresh(queryKey: QueryKey, seconds = 60) {
  const { refresh: refreshData, refreshing } = useRefreshData();
  const [enabled, setEnabled] = useState(false);

  const name = typeof queryKey[0] === 'string' ? queryKey[0] : null;
  const refresh = useCallback(async () => {
    if (name) await refreshData([name]);
  }, [refreshData, name]);

  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, seconds * 1000);
    return () => window.clearInterval(id);
  }, [enabled, refresh, seconds]);

  return { refresh, refreshing, enabled, setEnabled };
}
