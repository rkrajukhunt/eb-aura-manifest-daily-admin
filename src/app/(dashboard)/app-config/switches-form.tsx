'use client';

import { useForm } from '@tanstack/react-form';
import { useState, type ReactNode } from 'react';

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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  pendingConfirms,
  SWITCH_MESSAGE_MAX,
  TTS_PROVIDER_LABELS,
  TTS_PROVIDERS,
  type AppSwitchesRow,
  type SwitchField,
} from '@/lib/switches';

import { saveAppSwitches } from './actions';
import { useSave } from './save-mutation';

interface Values {
  maintenanceEnabled: boolean;
  maintenanceMessage: string;
  ambientMusicEnabled: boolean;
  generationPaused: boolean;
  generationPausedMessage: string;
  ttsProvider: string;
  ownVoiceEnabled: boolean;
  razorpayUcbEnabled: boolean;
}

const tooLong = (value: string) =>
  value.trim().length > SWITCH_MESSAGE_MAX
    ? `Keep it to ${SWITCH_MESSAGE_MAX} characters.`
    : undefined;

/** One switch: a label and what it does, with the toggle on the right. */
function SwitchRow({
  id,
  title,
  children,
  checked,
  onCheckedChange,
  disabled = false,
}: {
  id: string;
  title: string;
  children: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
      <div className="grid gap-1">
        <label htmlFor={id} className="text-sm font-medium">
          {title}
        </label>
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {children}
        </p>
      </div>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-describedby={`${id}-hint`}
      />
    </div>
  );
}

/**
 * The kill switches. The change log records the signed-in admin, so there is
 * no name to type. Pausing generation asks first: people see "try again soon".
 */
export function SwitchesForm({ row }: { row: AppSwitchesRow }) {
  const { mutation, serverErrors, clearServerError } = useSave<SwitchField>(saveAppSwitches);
  const [confirming, setConfirming] = useState<Values | null>(null);
  const [confirmingRazorpay, setConfirmingRazorpay] = useState<Values | null>(null);

  const save = (value: Values) => mutation.mutate({ ...value, revision: row.revision });

  const form = useForm({
    defaultValues: {
      maintenanceEnabled: row.maintenanceEnabled,
      maintenanceMessage: row.maintenanceMessage ?? '',
      ambientMusicEnabled: row.ambientMusicEnabled,
      generationPaused: row.generationPaused,
      generationPausedMessage: row.generationPausedMessage ?? '',
      ttsProvider: row.ttsProvider ?? 'default',
      ownVoiceEnabled: row.ownVoiceEnabled,
      razorpayUcbEnabled: row.razorpayUcbEnabled,
    } satisfies Values,
    onSubmit: ({ value }) => {
      // Each dialog hands over to the next, so a money switch never saves unasked.
      const [first] = pendingConfirms(value, row);
      if (first === 'pause') setConfirming(value);
      else if (first === 'razorpay') setConfirmingRazorpay(value);
      else save(value);
    },
  });

  const message = (
    name: 'maintenanceMessage' | 'generationPausedMessage',
    label: string,
    placeholder: string,
  ) => (
    <form.Field name={name} validators={{ onChange: ({ value }) => tooLong(value) }}>
      {(field) => (
        <FormField
          id={`switch-${name}`}
          label={
            <>
              {label} <span className="font-normal text-muted-foreground">(optional)</span>
            </>
          }
          error={fieldError(field.state.meta.errors, serverErrors[name])}
          className="pl-4"
        >
          <Textarea
            rows={2}
            maxLength={SWITCH_MESSAGE_MAX}
            placeholder={placeholder}
            value={field.state.value}
            onBlur={field.handleBlur}
            onChange={(event) => {
              clearServerError(name);
              field.handleChange(event.target.value);
            }}
          />
        </FormField>
      )}
    </form.Field>
  );

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Field name="maintenanceEnabled">
        {(field) => (
          <SwitchRow
            id="switch-maintenance"
            title="Maintenance banner"
            checked={field.state.value}
            onCheckedChange={field.handleChange}
          >
            A line across the top of the app. It never blocks anyone.
          </SwitchRow>
        )}
      </form.Field>
      <form.Subscribe selector={(state) => state.values.maintenanceEnabled}>
        {(on) =>
          on
            ? message(
                'maintenanceMessage',
                'Banner text',
                'Leave empty for the app’s own gentle wording.',
              )
            : null
        }
      </form.Subscribe>

      <form.Field name="ambientMusicEnabled">
        {(field) => (
          <SwitchRow
            id="switch-music"
            title="Ambient music"
            checked={field.state.value}
            onCheckedChange={field.handleChange}
          >
            Off means every moment plays voice only, whatever each person chose.
          </SwitchRow>
        )}
      </form.Field>

      <form.Field name="generationPaused">
        {(field) => (
          <SwitchRow
            id="switch-pause"
            title="Pause new generation"
            checked={field.state.value}
            onCheckedChange={field.handleChange}
          >
            New Manifests and refines get a “try again soon” and no credit is used. Letters, dailies
            and moments already made are not affected.
          </SwitchRow>
        )}
      </form.Field>
      <form.Subscribe selector={(state) => state.values.generationPaused}>
        {(on) =>
          on
            ? message(
                'generationPausedMessage',
                'Message to show',
                'Leave empty for the app’s own wording.',
              )
            : null
        }
      </form.Subscribe>

      <form.Field name="ownVoiceEnabled">
        {(field) => (
          <SwitchRow
            id="switch-own-voice"
            title="Own voice"
            checked={field.state.value}
            onCheckedChange={field.handleChange}
            disabled={!row.ownVoiceAvailable}
          >
            {row.ownVoiceAvailable ? (
              <>
                Off means no one can record or choose their own voice, and moments for people on
                their own voice use the default voice. Deleting a voice still works. Turning it on
                only works while the backend has OWN_VOICE_ENABLED on and the voice provider isn’t
                OpenAI.
              </>
            ) : (
              <>Available once the backend migration that adds this switch has run.</>
            )}
          </SwitchRow>
        )}
      </form.Field>

      <form.Field name="razorpayUcbEnabled">
        {(field) => (
          <SwitchRow
            id="switch-razorpay-ucb"
            title="Razorpay in India (Android) — turns on Google’s choice screen and Razorpay checkout"
            checked={field.state.value}
            onCheckedChange={field.handleChange}
            disabled={!row.razorpayUcbAvailable}
          >
            {row.razorpayUcbAvailable ? (
              <>
                <strong className="font-medium text-destructive">
                  Changes how money is taken.
                </strong>{' '}
                On means Android users in India see Google’s choice screen and can pay through
                Razorpay instead of Google Play. Off (the default) means Google Play Billing only.
                Only turn it on once Play’s User Choice Billing enrolment is approved and the
                backend has its Razorpay keys.
              </>
            ) : (
              <>Available once the backend migration that adds this switch has run.</>
            )}
          </SwitchRow>
        )}
      </form.Field>

      <form.Field name="ttsProvider">
        {(field) => (
          <FormField
            id="switch-tts"
            label="Voice provider"
            hint="Used for new moments. A provider the backend has no key for is ignored."
            error={serverErrors.ttsProvider}
          >
            <Select
              value={field.state.value}
              onValueChange={(value) => {
                clearServerError('ttsProvider');
                field.handleChange(value);
              }}
            >
              <SelectTrigger className="w-full sm:w-72">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="default">{TTS_PROVIDER_LABELS.default}</SelectItem>
                {TTS_PROVIDERS.map((provider) => (
                  <SelectItem key={provider} value={provider}>
                    {TTS_PROVIDER_LABELS[provider]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
        )}
      </form.Field>

      {serverErrors.revision || serverErrors.updatedBy ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {serverErrors.revision ?? serverErrors.updatedBy}
        </p>
      ) : null}

      <form.Subscribe selector={(state) => state.isDirty}>
        {(dirty) => (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={!dirty || mutation.isPending}>
              {mutation.isPending ? 'Saving…' : 'Save switches'}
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
            <AlertDialogTitle>Pause new generation?</AlertDialogTitle>
            <AlertDialogDescription>
              Within about a minute, everyone who starts a new Manifest or refine gets “try again
              soon” until you turn this back off. No credits are used while it is paused.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (confirming) {
                  if (pendingConfirms(confirming, row).includes('razorpay')) {
                    setConfirmingRazorpay(confirming);
                  } else save(confirming);
                }
                setConfirming(null);
              }}
            >
              Pause generation
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={confirmingRazorpay !== null}
        onOpenChange={(open) => !open && setConfirmingRazorpay(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Turn on Razorpay for Android in India?</AlertDialogTitle>
            <AlertDialogDescription>
              Within about a minute, Android users in India see Google’s choice screen and can pay
              through Razorpay instead of Google Play. Only do this once Play’s User Choice Billing
              enrolment is approved and the backend has its Razorpay keys.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (confirmingRazorpay) save(confirmingRazorpay);
                setConfirmingRazorpay(null);
              }}
            >
              Turn on Razorpay
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
