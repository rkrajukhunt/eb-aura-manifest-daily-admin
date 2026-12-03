'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';

import { syncAdsAction } from './actions';

/**
 * Pulls the latest Meta ad numbers and RevenueCat revenue now, then reloads
 * the page's data. Meta 0 rows usually means no spend in the last 28 days, or
 * the Meta keys are missing on the server (its log says which).
 */
export function SyncAdsButton() {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: syncAdsAction,
    onSuccess: async (result) => {
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(result.message);
      await queryClient.invalidateQueries({ queryKey: ['ads'] });
    },
    onError: () => toast.error('The request didn’t reach the server. Try again.'),
  });

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => mutation.mutate()}
      disabled={mutation.isPending}
    >
      <RefreshCw className={mutation.isPending ? 'animate-spin' : undefined} />
      {mutation.isPending ? 'Syncing…' : 'Sync now'}
    </Button>
  );
}
