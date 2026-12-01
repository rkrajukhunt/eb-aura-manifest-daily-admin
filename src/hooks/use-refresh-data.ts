'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import { refreshData } from '@/app/(dashboard)/actions';

/**
 * The one way data gets re-read from the database: clear the server's cached
 * reads for these page queries (by name; default: every query on screen now),
 * then refetch them. Page changes never do this; they show cached data.
 */
export function useRefreshData() {
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(
    async (only?: readonly string[]) => {
      const names = only ?? [
        ...new Set(
          queryClient
            .getQueryCache()
            .findAll({ type: 'active' })
            .map((query) => query.queryKey[0])
            .filter((name): name is string => typeof name === 'string'),
        ),
      ];
      if (names.length === 0) return;
      setRefreshing(true);
      try {
        await refreshData([...names]);
        await Promise.all(names.map((name) => queryClient.invalidateQueries({ queryKey: [name] })));
      } finally {
        setRefreshing(false);
      }
    },
    [queryClient],
  );

  return { refresh, refreshing };
}
