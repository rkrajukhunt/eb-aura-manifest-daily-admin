'use client';

import { useForm } from '@tanstack/react-form';
import { useState } from 'react';

import { fieldError, FormField } from '@/components/admin/form-field';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  compareVersions,
  MESSAGE_MAX,
  PLATFORM_LABELS,
  raisesMinimum,
  type AppConfigField,
  type AppConfigRow,
} from '@/lib/app-config';

import { saveAppConfig } from './actions';
import { useSave } from './save-mutation';

interface Values {
  minVersion: string;
  latestVersion: string;
  storeUrl: string;
  message: string;
}

const isVersion = (value: string) => compareVersions(value.trim(), value.trim()) !== null;

function versionError(value: string): string | undefined {
  return isVersion(value) ? undefined : 'Use numbers and dots, like 1.0.6.';
}

function storeUrlError(value: string): string | undefined {
  try {
    if (new URL(value.trim()).protocol === 'https:' && value.trim().length <= 500) return undefined;
  } catch {
    // falls through to the message
  }
  return 'Use the https:// store link (it opens the store app on the phone).';
}

/**
 * One platform's versions. Checked in the browser as you type and again on the
 * server, which also re-reads the saved minimum: raising it blocks old builds,
 * so that asks for a confirmation first.
 */
export function VersionForm({ row }: { row: AppConfigRow }) {
  const label = PLATFORM_LABELS[row.platform];
  const { mutation, serverErrors, clearServerError } = useSave<AppConfigField>(saveAppConfig);
  const [confirming, setConfirming] = useState<Values | null>(null);

  const save = (value: Values, confirmRaise: boolean) =>
    mutation.mutate({
      platform: row.platform,
      revision: row.revision,
      ...value,
      confirmRaise,
    });

  const form = useForm({
    defaultValues: {
      minVersion: row.minVersion,
      latestVersion: row.latestVersion,
      storeUrl: row.storeUrl,
      message: row.message ?? '',
    } satisfies Values,
    validators: {
      onSubmit: ({ value }) =>
        isVersion(value.minVersion) &&
        isVersion(value.latestVersion) &&
        compareVersions(value.minVersion.trim(), value.latestVersion.trim()) === 1
          ? { fields: { minVersion: 'The minimum can’t be above the latest version.' } }
          : undefined,
    },
    onSubmit: ({ value }) => {
      if (raisesMinimum(row.minVersion, value.minVersion.trim())) {
        setConfirming(value);
        return;
      }
      save(value, false);
    },
  });

  const id = (field: string) => `${row.platform}-${field}`;

  return (
    <form
      noValidate
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <form.Field name="minVersion" validators={{ onChange: ({ value }) => versionError(value) }}>
          {(field) => (
            <FormField
              id={id('minVersion')}
              label="Minimum version"
              hint="Below this: blocked until they update."
              error={fieldError(field.state.meta.errors, serverErrors.minVersion)}
            >
              <Input
                className="font-mono"
                inputMode="decimal"
                autoComplete="off"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => {
                  clearServerError('minVersion');
                  field.handleChange(event.target.value);
                }}
              />
            </FormField>
          )}
        </form.Field>
        <form.Field
          name="latestVersion"
          validators={{ onChange: ({ value }) => versionError(value) }}
        >
          {(field) => (
            <FormField
              id={id('latestVersion')}
              label="Latest version"
              hint="Below this: asked to update (they can say later)."
              error={fieldError(field.state.meta.errors, serverErrors.latestVersion)}
            >
              <Input
                className="font-mono"
                inputMode="decimal"
                autoComplete="off"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => {
                  clearServerError('latestVersion');
                  field.handleChange(event.target.value);
                }}
              />
            </FormField>
          )}
        </form.Field>
      </div>

      <form.Field name="storeUrl" validators={{ onChange: ({ value }) => storeUrlError(value) }}>
        {(field) => (
          <FormField
            id={id('storeUrl')}
            label="Store link"
            error={fieldError(field.state.meta.errors, serverErrors.storeUrl)}
          >
            <Input
              type="url"
              autoComplete="off"
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(event) => {
                clearServerError('storeUrl');
                field.handleChange(event.target.value);
              }}
            />
          </FormField>
        )}
      </form.Field>

      <form.Field name="message">
        {(field) => (
          <FormField
            id={id('message')}
            label={
              <>
                Message <span className="font-normal text-muted-foreground">(optional)</span>
              </>
            }
            hint={`Replaces the body text on the update screen and sheet. ${field.state.value.length}/${MESSAGE_MAX}`}
            error={fieldError(field.state.meta.errors, serverErrors.message)}
          >
            <Textarea
              rows={3}
              maxLength={MESSAGE_MAX}
              placeholder="Leave empty to use the app’s own wording."
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(event) => {
                clearServerError('message');
                field.handleChange(event.target.value);
              }}
            />
          </FormField>
        )}
      </form.Field>

      {serverErrors.platform || serverErrors.confirmRaise ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {serverErrors.platform ?? serverErrors.confirmRaise}
        </p>
      ) : null}

      <form.Subscribe selector={(state) => [state.isDirty, state.isSubmitting] as const}>
        {([dirty, submitting]) => (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={!dirty || submitting || mutation.isPending}>
              {mutation.isPending ? 'Saving…' : `Save ${label}`}
            </Button>
            {dirty && !mutation.isPending ? (
              <Button type="button" variant="ghost" onClick={() => form.reset()}>
                Discard changes
              </Button>
            ) : null}
          </div>
        )}
      </form.Subscribe>

      <AlertDialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Block older {label} builds?</AlertDialogTitle>
            <AlertDialogDescription>
              Every {label} build below{' '}
              <strong className="font-mono text-foreground">{confirming?.minVersion.trim()}</strong>{' '}
              will show “Update now” within about a minute and can’t be used until it is updated
              from the store. Today the minimum is{' '}
              <span className="font-mono text-foreground">{row.minVersion}</span>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (confirming) save(confirming, true);
                setConfirming(null);
              }}
            >
              Raise minimum to {confirming?.minVersion.trim()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
