'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';

import { appConfigQuery } from '@/queries/app-config';

import type { FormValues } from '@/lib/form-values';

import type { SaveResult } from './actions';

/**
 * A save through a server action: toasts the answer, keeps the server's
 * per-field errors for the form, and refetches the page's data on success
 * (the new revision remounts the form with the saved values).
 */
export function useSave<F extends string>(action: (values: FormValues) => Promise<SaveResult<F>>) {
  const queryClient = useQueryClient();
  const [serverErrors, setServerErrors] = useState<Partial<Record<F, string>>>({});

  const mutation = useMutation({
    mutationFn: action,
    onMutate: () => setServerErrors({}),
    onSuccess: async (result) => {
      if (!result.ok) {
        setServerErrors(result.errors);
        toast.error(result.message);
        return;
      }
      toast.success(result.message);
      await queryClient.invalidateQueries({ queryKey: appConfigQuery().queryKey });
    },
    onError: () =>
      toast.error('The save didn’t reach the server. Check your connection and try again.'),
  });

  /** Drops the server's error for one field once it is edited. */
  const clearServerError = (field: F) =>
    setServerErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });

  return { mutation, serverErrors, clearServerError };
}
