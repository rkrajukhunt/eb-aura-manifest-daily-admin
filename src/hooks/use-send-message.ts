'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import { sendNextAction } from '@/app/(dashboard)/notifications/actions';
import { addProgress, type SendTotals } from '@/lib/messages';

/** `problem` is null when everyone was handled. */
export interface SendOutcome {
  totals: SendTotals;
  problem: string | null;
}

/**
 * Sends a saved message in steps until nobody is waiting. Stopping, leaving
 * the page or an error is safe: the history's Resume continues from there.
 */
export function useSendMessage() {
  const queryClient = useQueryClient();
  const [totals, setTotals] = useState<SendTotals | null>(null);
  const stopped = useRef(false);

  useEffect(() => {
    stopped.current = false;
    return () => {
      stopped.current = true;
    };
  }, []);

  const run = useCallback(
    async (id: string, waiting: number): Promise<SendOutcome> => {
      stopped.current = false;
      let sum: SendTotals = { sent: 0, failed: 0, unreachable: 0, remaining: waiting };
      let problem: string | null = null;
      setTotals(sum);
      try {
        for (;;) {
          const step = await sendNextAction(id);
          if (!step.ok) {
            problem = step.message;
            break;
          }
          sum = addProgress(sum, step.value);
          setTotals(sum);
          if (step.value.paused) {
            problem = 'The push service is busy. Wait a few minutes, then press Resume.';
            break;
          }
          if (step.value.remaining === 0 || step.value.claimed === 0) break;
          if (stopped.current) {
            problem = 'Stopped. Press Resume in the history to continue.';
            break;
          }
        }
      } catch {
        problem = 'The request didn’t reach the server. Press Resume in the history to continue.';
      }
      setTotals(null);
      void queryClient.invalidateQueries({ queryKey: ['messages'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['user'] });
      return { totals: sum, problem };
    },
    [queryClient],
  );

  const stop = useCallback(() => {
    stopped.current = true;
  }, []);

  return { run, stop, totals };
}
