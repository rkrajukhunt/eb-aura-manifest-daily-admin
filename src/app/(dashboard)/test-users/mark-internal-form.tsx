'use client';

import { useForm } from '@tanstack/react-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { fieldError, FormField } from '@/components/admin/form-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { isUuid } from '@/lib/test-users';

import { markInternalAction } from './actions';

/** Adds an account to internal_accounts through the backend. Changes no other data. */
export function MarkInternalForm() {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: markInternalAction,
    onSuccess: async (result) => {
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(result.value);
      form.reset();
      await queryClient.invalidateQueries({ queryKey: ['test-users'] });
    },
    onError: () => toast.error('The request didn’t reach the server. Try again.'),
  });

  const form = useForm({
    defaultValues: { userId: '', note: '' },
    onSubmit: ({ value }) => mutation.mutate(value),
  });

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <form.Field
          name="userId"
          validators={{
            onSubmit: ({ value }) =>
              isUuid(value.trim()) ? undefined : 'Paste the user id (a UUID) from the user’s page.',
          }}
        >
          {(field) => (
            <FormField
              id="internal-user"
              label="User id"
              error={fieldError(field.state.meta.errors)}
            >
              <Input
                className="font-mono"
                placeholder="Copy it from the user’s page"
                autoComplete="off"
                spellCheck={false}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.target.value)}
              />
            </FormField>
          )}
        </form.Field>
        <form.Field
          name="note"
          validators={{
            onChange: ({ value }) =>
              value.trim().length > 200 ? 'Keep the note to 200 characters.' : undefined,
          }}
        >
          {(field) => (
            <FormField
              id="internal-note"
              label={
                <>
                  Note <span className="font-normal text-muted-foreground">(optional)</span>
                </>
              }
              error={fieldError(field.state.meta.errors)}
            >
              <Input
                maxLength={200}
                placeholder="e.g. App Review demo account"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.target.value)}
              />
            </FormField>
          )}
        </form.Field>
      </div>
      <div>
        <Button type="submit" variant="outline" disabled={mutation.isPending}>
          {mutation.isPending ? 'Saving…' : 'Mark as internal'}
        </Button>
      </div>
    </form>
  );
}
