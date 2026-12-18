'use client';

import {
  ExternalLink,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Star,
  Trash2,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';

import { FormField } from '@/components/admin/form-field';
import { SectionCard } from '@/components/admin/section-card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  GENDER_LABELS,
  GENDERS,
  isNeutral,
  NEUTRAL_SETTINGS,
  SETTING_HELP,
  SPEAKER_BOOST_HELP,
  type NumericSetting,
  type AdminVoice,
  type VoiceField,
  type VoiceFormValues,
} from '@/lib/voices';

import {
  deleteVoiceAction,
  importVoiceAction,
  makeDefaultVoiceAction,
  regeneratePreviewAction,
  resetVoiceSettingsAction,
  toggleVoiceAction,
  updateVoiceAction,
} from './actions';

/**
 * What the play button plays: our preview when there is one, otherwise
 * ElevenLabs' own library sample (a voice added off has no preview of ours
 * until it is turned on). Null when there is nothing to play.
 */
function previewSrc(voice: AdminVoice, previewBase: string | null): string | null {
  if (voice.previewPath && previewBase) return new URL(voice.previewPath, previewBase).toString();
  return voice.librarySampleUrl ?? null;
}

/** The voices table: play, on/off, default, re-voice, edit, delete; and "Add voice" (by ID or link). */
export function VoicesView({
  voices,
  previewBase,
}: {
  voices: AdminVoice[];
  previewBase: string | null;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<AdminVoice | null>(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<AdminVoice | null>(null);
  /** What each voice is doing right now ("active", "default", "preview"), so only that voice waits. */
  const [busy, setBusy] = useState<Record<string, string>>({});
  /** The On switch's new position while it saves, so it moves at once. */
  const [pendingOn, setPendingOn] = useState<Record<string, boolean>>({});
  const [, startTransition] = useTransition();
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);

  const play = (voice: AdminVoice) => {
    const src = previewSrc(voice, previewBase);
    if (!src) return;
    if (playing === voice.key) {
      audio.current?.pause();
      setPlaying(null);
      return;
    }
    audio.current?.pause();
    const player = new Audio(src);
    player.onended = () => setPlaying(null);
    player.onerror = () => {
      setPlaying(null);
      toast.error(`Couldn’t play ${voice.name}’s preview.`);
    };
    audio.current = player;
    setPlaying(voice.key);
    void player.play();
  };

  const run = async (
    voiceKey: string,
    what: string,
    action: () => ReturnType<typeof toggleVoiceAction>,
  ) => {
    setBusy((b) => ({ ...b, [voiceKey]: what }));
    try {
      const result = await action();
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
      startTransition(() => router.refresh());
    } finally {
      setBusy(({ [voiceKey]: _done, ...rest }) => rest);
      setPendingOn(({ [voiceKey]: _done, ...rest }) => rest);
    }
  };

  const switchOn = (voice: AdminVoice, on: boolean) => {
    setPendingOn((p) => ({ ...p, [voice.key]: on }));
    void run(voice.key, 'active', () => toggleVoiceAction(voice.key, on));
  };

  const activeCount = voices.filter((v) => v.active).length;

  return (
    <>
      <SectionCard
        flush
        title={`${voices.length} voices · ${activeCount} on`}
        description="The default voice (★) is what everyone who hasn’t picked a voice hears; use the star to change it. Turning a voice off or deleting it never breaks anyone: people who picked it hear the default voice. Turning a voice on for the first time speaks its preview on ElevenLabs (a few seconds)."
        action={
          <Button size="sm" onClick={() => setAdding(true)}>
            <Plus aria-hidden /> Add voice
          </Button>
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12" />
              <TableHead>Voice</TableHead>
              <TableHead>Gender · accent</TableHead>
              <TableHead>ElevenLabs ID</TableHead>
              <TableHead className="text-center">On</TableHead>
              <TableHead className="text-right">Order</TableHead>
              <TableHead className="w-40" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {voices.map((voice) => {
              const working = busy[voice.key];
              const on = pendingOn[voice.key] ?? voice.active;
              // Off voices read quieter, but their controls stay at full strength (2026-12-18:
              // a faded switch looked disabled).
              const dim = on ? undefined : 'opacity-60';
              return (
                <TableRow key={voice.key}>
                  <TableCell>
                    <Button
                      size="icon-sm"
                      variant="outline"
                      disabled={!previewSrc(voice, previewBase)}
                      aria-label={
                        playing === voice.key ? `Stop ${voice.name}` : `Play ${voice.name}`
                      }
                      title={
                        voice.previewPath
                          ? undefined
                          : 'ElevenLabs’ own sample. Our preview is made when you turn the voice on.'
                      }
                      onClick={() => play(voice)}
                    >
                      {playing === voice.key ? <Pause aria-hidden /> : <Play aria-hidden />}
                    </Button>
                  </TableCell>
                  <TableCell className={dim}>
                    <div className="flex items-center gap-2 font-medium">
                      {voice.name}
                      {voice.isDefault ? <Badge variant="secondary">Default</Badge> : null}
                      {isNeutral(voice.voiceSettings) ? null : (
                        <Badge
                          variant="outline"
                          title="This voice has its own sound settings. Edit it to see them, or reset it to ElevenLabs’ defaults."
                        >
                          Own settings
                        </Badge>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {voice.tagline || '—'} · <code className="font-mono">{voice.key}</code>
                    </div>
                  </TableCell>
                  <TableCell className={`text-sm ${dim ?? ''}`}>
                    {GENDER_LABELS[voice.gender]}
                    {voice.accent ? ` · ${voice.accent}` : ''}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1.5">
                      <code className="font-mono text-xs">{voice.providerVoiceId}</code>
                      {voice.elevenLabsUrl ? (
                        <a
                          href={voice.elevenLabsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-muted-foreground hover:text-foreground"
                          aria-label={`Open ${voice.name} on ElevenLabs`}
                          title="Open on ElevenLabs"
                        >
                          <ExternalLink className="size-3.5" aria-hidden />
                        </a>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-center">
                    <div className="inline-flex items-center gap-2">
                      <Switch
                        checked={on}
                        disabled={voice.isDefault || Boolean(working)}
                        aria-label={`${voice.name} on`}
                        title={
                          voice.isDefault
                            ? 'The default voice is always on.'
                            : on
                              ? 'Turn off: people who picked it hear the default voice.'
                              : 'Turn on: users can pick it.'
                        }
                        onCheckedChange={(next) => switchOn(voice, next)}
                      />
                      {working === 'active' ? (
                        <Loader2
                          className="size-4 animate-spin text-muted-foreground"
                          aria-label="Saving"
                        />
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{voice.sortOrder}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={
                          voice.isDefault
                            ? `${voice.name} is the default voice`
                            : `Make ${voice.name} the default voice`
                        }
                        title={
                          voice.isDefault
                            ? 'The default voice: everyone who hasn’t picked a voice hears it.'
                            : !voice.active
                              ? 'Turn the voice on before making it the default.'
                              : 'Make this the default voice for everyone who hasn’t picked one.'
                        }
                        disabled={Boolean(working) || voice.isDefault || !voice.active}
                        onClick={() =>
                          run(voice.key, 'default', () => makeDefaultVoiceAction(voice.key))
                        }
                      >
                        {working === 'default' ? (
                          <Loader2 className="animate-spin" aria-hidden />
                        ) : (
                          <Star
                            className={voice.isDefault ? 'fill-current' : undefined}
                            aria-hidden
                          />
                        )}
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Re-voice ${voice.name}’s preview`}
                        title="Speak the preview again on ElevenLabs (also re-checks the voice works on our plan)"
                        disabled={Boolean(working)}
                        onClick={() =>
                          run(voice.key, 'preview', () => regeneratePreviewAction(voice.key))
                        }
                      >
                        {working === 'preview' ? (
                          <Loader2 className="animate-spin" aria-hidden />
                        ) : (
                          <RefreshCw aria-hidden />
                        )}
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Edit ${voice.name}`}
                        disabled={Boolean(working)}
                        onClick={() => setEditing(voice)}
                      >
                        <Pencil aria-hidden />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        aria-label={`Delete ${voice.name}`}
                        title={
                          voice.isDefault
                            ? 'The default voice can’t be deleted. Make another voice the default first.'
                            : 'Delete this voice for good'
                        }
                        disabled={Boolean(working) || voice.isDefault}
                        onClick={() => setDeleting(voice)}
                      >
                        {working === 'delete' ? (
                          <Loader2 className="animate-spin" aria-hidden />
                        ) : (
                          <Trash2 aria-hidden />
                        )}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </SectionCard>

      {editing ? (
        <VoiceDialog
          voice={editing}
          onClose={(saved) => {
            setEditing(null);
            if (saved) startTransition(() => router.refresh());
          }}
        />
      ) : null}

      {adding ? (
        <AddVoiceDialog
          onClose={(saved) => {
            setAdding(false);
            if (saved) startTransition(() => router.refresh());
          }}
        />
      ) : null}

      {deleting ? (
        <Dialog open onOpenChange={(open) => !open && setDeleting(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Delete {deleting.name}?</DialogTitle>
              <DialogDescription>
                This can’t be undone. Anyone who picked {deleting.name} hears the default voice in
                new moments; moments already made keep their audio. The voice stays on ElevenLabs,
                so you can add it again from its ID.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDeleting(null)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  const voice = deleting;
                  setDeleting(null);
                  void run(voice.key, 'delete', () => deleteVoiceAction(voice.key));
                }}
              >
                <Trash2 aria-hidden /> Delete
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}

/**
 * Adds a voice from just its ElevenLabs ID or link (owner, 2026-12-18). The
 * backend fills in the name, tagline, gender and accent from ElevenLabs,
 * speaks the preview (which also proves our plan can use it), and saves it
 * off. Edit changes any detail afterwards.
 */
function AddVoiceDialog({ onClose }: { onClose: (saved: boolean) => void }) {
  const [source, setSource] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const add = async () => {
    setSaving(true);
    try {
      const result = await importVoiceAction(source);
      if (result.ok) {
        toast.success(result.message);
        onClose(true);
      } else {
        setError(result.message);
        toast.error(result.message);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose(false)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a voice</DialogTitle>
          <DialogDescription>
            Paste the voice’s ElevenLabs ID or its elevenlabs.io link. Its name, gender and accent
            come from ElevenLabs. It’s added off, so you can listen before you switch it on.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!saving && source.trim()) void add();
          }}
        >
          <FormField id="v-source" label="ElevenLabs voice ID or link" error={error}>
            <Input
              autoFocus
              className="font-mono"
              value={source}
              placeholder="ZPrQ2I47gewiFOmXksok or https://elevenlabs.io/app/voice-library?voiceId=…"
              onChange={(e) => {
                setSource(e.target.value);
                setError(undefined);
              }}
            />
          </FormField>
          <DialogFooter className="mt-4">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => onClose(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !source.trim()}>
              {saving ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
              {saving ? 'Checking with ElevenLabs…' : 'Add voice'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Edit one voice. A new Voice ID or sound setting speaks it on ElevenLabs first (a few seconds). */
function VoiceDialog({ voice, onClose }: { voice: AdminVoice; onClose: (saved: boolean) => void }) {
  const [values, setValues] = useState<VoiceFormValues>({
    name: voice.name,
    tagline: voice.tagline,
    gender: voice.gender,
    accent: voice.accent,
    providerVoiceId: voice.providerVoiceId,
    active: voice.active,
    sortOrder: voice.sortOrder,
    ...NEUTRAL_SETTINGS,
    ...voice.voiceSettings,
  });
  const [errors, setErrors] = useState<Partial<Record<VoiceField, string>>>({});
  const [saving, setSaving] = useState(false);

  const set = (field: VoiceField, value: string | boolean) =>
    setValues((current) => ({ ...current, [field]: value }));

  const save = async () => {
    setSaving(true);
    try {
      const result = await updateVoiceAction(voice.key, values);
      setErrors(result.errors);
      if (result.ok) {
        toast.success(result.message);
        onClose(true);
      } else {
        toast.error(result.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const current = { ...NEUTRAL_SETTINGS, ...voice.voiceSettings };
  const soundChanges =
    values.providerVoiceId !== voice.providerVoiceId ||
    Boolean(values.useSpeakerBoost) !== current.useSpeakerBoost ||
    (Object.keys(SETTING_HELP) as NumericSetting[]).some(
      (field) => Number(values[field]) !== current[field],
    );

  const [resetting, setResetting] = useState(false);
  const resetToNeutral = async () => {
    setResetting(true);
    try {
      const result = await resetVoiceSettingsAction(voice.key);
      if (result.ok) {
        toast.success(result.message);
        onClose(true);
      } else {
        toast.error(result.message);
      }
    } finally {
      setResetting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose(false)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{`Edit ${voice.name}`}</DialogTitle>
          <DialogDescription>
            Name, tagline and the On switch save at once. A new Voice ID or any sound setting
            re-speaks the preview on ElevenLabs first.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="v-name" label="Name" error={errors.name}>
            <Input
              value={String(values.name ?? '')}
              onChange={(e) => set('name', e.target.value)}
            />
          </FormField>
          <FormField id="v-key" label="Key" hint="Permanent.">
            <Input value={voice.key} disabled />
          </FormField>
          <FormField
            id="v-tagline"
            label="Tagline"
            hint="One line in the picker, e.g. “Warm, soothing, unhurried”."
            error={errors.tagline}
            className="sm:col-span-2"
          >
            <Input
              value={String(values.tagline ?? '')}
              onChange={(e) => set('tagline', e.target.value)}
            />
          </FormField>
          <FormField id="v-gender" label="Gender" error={errors.gender}>
            <Select value={String(values.gender)} onValueChange={(v) => set('gender', v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GENDERS.map((g) => (
                  <SelectItem key={g} value={g}>
                    {GENDER_LABELS[g]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField id="v-accent" label="Accent" error={errors.accent}>
            <Input
              value={String(values.accent ?? '')}
              placeholder="American, British, Indian…"
              onChange={(e) => set('accent', e.target.value)}
            />
          </FormField>
          <FormField
            id="v-provider"
            label="ElevenLabs Voice ID"
            error={errors.providerVoiceId}
            className="sm:col-span-2"
          >
            <Input
              className="font-mono"
              value={String(values.providerVoiceId ?? '')}
              placeholder="e.g. XdbTvfQSkW1sgZYKdZdF"
              onChange={(e) => set('providerVoiceId', e.target.value)}
            />
          </FormField>
          <FormField id="v-order" label="Order" hint="Lower shows first." error={errors.sortOrder}>
            <Input
              type="number"
              step="10"
              value={String(values.sortOrder ?? '')}
              onChange={(e) => set('sortOrder', e.target.value)}
            />
          </FormField>
          <label className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm">
            On (users can pick it)
            <Switch
              checked={Boolean(values.active)}
              disabled={voice.isDefault}
              onCheckedChange={(on) => set('active', on)}
            />
          </label>
        </div>

        <SoundSettings
          values={values}
          errors={errors}
          onChange={(field, value) => set(field, value)}
          neutral={isNeutral({
            stability: Number(values.stability),
            similarityBoost: Number(values.similarityBoost),
            style: Number(values.style),
            speed: Number(values.speed),
            useSpeakerBoost: Boolean(values.useSpeakerBoost),
            pace: Number(values.pace),
          })}
          resetting={resetting}
          disabled={saving}
          onReset={resetToNeutral}
          storedNeutral={isNeutral(voice.voiceSettings)}
        />

        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={() => onClose(false)}>
            Cancel
          </Button>
          <Button disabled={saving} onClick={save}>
            {saving ? <Loader2 className="animate-spin" aria-hidden /> : null}
            {saving && soundChanges ? 'Checking with ElevenLabs…' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The voice's sound: every ElevenLabs setting plus Aura's pace, each with what
 * it changes and what raising or lowering it does (owner, 2026-12-16). The
 * reset puts the voice back on ElevenLabs' own defaults: neutral, as
 * ElevenLabs gives it.
 */
function SoundSettings({
  values,
  errors,
  onChange,
  neutral,
  storedNeutral,
  resetting,
  disabled,
  onReset,
}: {
  values: VoiceFormValues;
  errors: Partial<Record<VoiceField, string>>;
  onChange: (field: VoiceField, value: string | boolean) => void;
  neutral: boolean;
  storedNeutral: boolean;
  resetting: boolean;
  disabled: boolean;
  onReset: () => void;
}) {
  return (
    <section className="grid gap-3 rounded-md border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <h3 className="text-sm font-medium">Sound</h3>
          <p className="text-xs text-muted-foreground">
            {neutral
              ? 'Neutral: ElevenLabs’ own settings, the voice exactly as ElevenLabs gives it.'
              : 'Changed from ElevenLabs’ own settings. Leave these alone for the neutral voice.'}
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled || resetting || (neutral && storedNeutral)}
          onClick={onReset}
          title="Back to ElevenLabs’ defaults: stability 0.5, similarity 0.75, style 0, speed 1, speaker boost on, pace 1."
        >
          {resetting ? <Loader2 className="animate-spin" aria-hidden /> : <RotateCcw aria-hidden />}
          Reset to ElevenLabs default
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {(Object.keys(SETTING_HELP) as NumericSetting[]).map((field) => {
          const help = SETTING_HELP[field];
          return (
            <FormField
              key={field}
              id={`v-${field}`}
              label={
                <span>
                  {help.label}{' '}
                  <span className="font-normal text-muted-foreground">
                    ({help.min}–{help.max}, default {NEUTRAL_SETTINGS[field]})
                  </span>
                </span>
              }
              hint={
                <span className="grid gap-0.5">
                  <span>{help.what}</span>
                  <span>
                    <strong className="font-medium text-foreground">↑ Higher:</strong> {help.higher}
                  </span>
                  <span>
                    <strong className="font-medium text-foreground">↓ Lower:</strong> {help.lower}
                  </span>
                </span>
              }
              error={errors[field]}
            >
              <Input
                type="number"
                step={String(help.step)}
                min={String(help.min)}
                max={String(help.max)}
                value={String(values[field] ?? '')}
                onChange={(e) => onChange(field, e.target.value)}
              />
            </FormField>
          );
        })}
        <div className="grid content-start gap-2 rounded-md border p-3 text-sm">
          <label className="flex items-center justify-between gap-3 font-medium">
            {SPEAKER_BOOST_HELP.label}{' '}
            <Switch
              checked={Boolean(values.useSpeakerBoost)}
              onCheckedChange={(on) => onChange('useSpeakerBoost', on)}
            />
          </label>
          <span className="grid gap-0.5 text-xs text-muted-foreground">
            <span>{SPEAKER_BOOST_HELP.what}</span>
            <span>{SPEAKER_BOOST_HELP.on}</span>
            <span>{SPEAKER_BOOST_HELP.off}</span>
          </span>
        </div>
      </div>
    </section>
  );
}
