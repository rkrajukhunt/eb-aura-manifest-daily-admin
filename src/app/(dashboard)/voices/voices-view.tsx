'use client';

import { ExternalLink, Loader2, Pause, Pencil, Play, Plus, RefreshCw } from 'lucide-react';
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
  DEFAULT_PACE,
  DEFAULT_SPEED,
  GENDER_LABELS,
  GENDERS,
  PACE_MAX,
  PACE_MIN,
  suggestKey,
  type AdminVoice,
  type VoiceField,
  type VoiceFormValues,
} from '@/lib/voices';

import {
  createVoiceAction,
  regeneratePreviewAction,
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

/** The voices table: play, on/off, premium, edit, re-voice; and "Add voice". */
export function VoicesView({
  voices,
  previewBase,
}: {
  voices: AdminVoice[];
  previewBase: string | null;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<AdminVoice | 'new' | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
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

  const run = async (id: string, action: () => ReturnType<typeof toggleVoiceAction>) => {
    setBusy(id);
    try {
      const result = await action();
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
      startTransition(() => router.refresh());
    } finally {
      setBusy(null);
    }
  };

  const activeCount = voices.filter((v) => v.active).length;

  return (
    <>
      <SectionCard
        flush
        title={`${voices.length} voices · ${activeCount} on`}
        description="Turning a voice off never breaks anyone: people who picked it hear the default voice until it’s back on. Voices are never deleted."
        action={
          <Button size="sm" onClick={() => setEditing('new')}>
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
              <TableHead className="text-center">Premium</TableHead>
              <TableHead className="text-right">Order</TableHead>
              <TableHead className="w-24" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {voices.map((voice) => (
              <TableRow key={voice.key} className={voice.active ? undefined : 'opacity-60'}>
                <TableCell>
                  <Button
                    size="icon-sm"
                    variant="outline"
                    disabled={!previewSrc(voice, previewBase)}
                    aria-label={playing === voice.key ? `Stop ${voice.name}` : `Play ${voice.name}`}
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
                <TableCell>
                  <div className="flex items-center gap-2 font-medium">
                    {voice.name}
                    {voice.isDefault ? <Badge variant="secondary">Default</Badge> : null}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {voice.tagline || '—'} · <code className="font-mono">{voice.key}</code>
                  </div>
                </TableCell>
                <TableCell className="text-sm">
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
                  <Switch
                    checked={voice.active}
                    disabled={voice.isDefault || busy !== null}
                    aria-label={`${voice.name} on`}
                    onCheckedChange={(on) =>
                      run(`${voice.key}:active`, () => toggleVoiceAction(voice.key, 'active', on))
                    }
                  />
                </TableCell>
                <TableCell className="text-center">
                  <Switch
                    checked={voice.premium}
                    disabled={voice.isDefault || busy !== null}
                    aria-label={`${voice.name} premium`}
                    onCheckedChange={(on) =>
                      run(`${voice.key}:premium`, () => toggleVoiceAction(voice.key, 'premium', on))
                    }
                  />
                </TableCell>
                <TableCell className="text-right tabular-nums">{voice.sortOrder}</TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Re-voice ${voice.name}’s preview`}
                      title="Speak the preview again on ElevenLabs (also re-checks the voice works on our plan)"
                      disabled={busy !== null}
                      onClick={() =>
                        run(`${voice.key}:preview`, () => regeneratePreviewAction(voice.key))
                      }
                    >
                      {busy === `${voice.key}:preview` ? (
                        <Loader2 className="animate-spin" aria-hidden />
                      ) : (
                        <RefreshCw aria-hidden />
                      )}
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Edit ${voice.name}`}
                      onClick={() => setEditing(voice)}
                    >
                      <Pencil aria-hidden />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </SectionCard>

      {editing ? (
        <VoiceDialog
          voice={editing === 'new' ? null : editing}
          nextOrder={Math.max(0, ...voices.map((v) => v.sortOrder)) + 10}
          onClose={(saved) => {
            setEditing(null);
            if (saved) startTransition(() => router.refresh());
          }}
        />
      ) : null}
    </>
  );
}

/** Add or edit one voice. Adding speaks it on ElevenLabs first (a few seconds). */
function VoiceDialog({
  voice,
  nextOrder,
  onClose,
}: {
  voice: AdminVoice | null;
  nextOrder: number;
  onClose: (saved: boolean) => void;
}) {
  const creating = voice === null;
  const [values, setValues] = useState<VoiceFormValues>(
    voice
      ? {
          name: voice.name,
          tagline: voice.tagline,
          gender: voice.gender,
          accent: voice.accent,
          premium: voice.premium,
          providerVoiceId: voice.providerVoiceId,
          active: voice.active,
          sortOrder: voice.sortOrder,
          speed: voice.voiceSettings.speed,
          pace: voice.voiceSettings.pace ?? DEFAULT_PACE,
        }
      : {
          key: '',
          name: '',
          tagline: '',
          gender: 'female',
          accent: '',
          premium: false,
          providerVoiceId: '',
          active: true,
          sortOrder: nextOrder,
          speed: DEFAULT_SPEED,
          pace: DEFAULT_PACE,
        },
  );
  const [keyTouched, setKeyTouched] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<VoiceField, string>>>({});
  const [saving, setSaving] = useState(false);

  const set = (field: VoiceField, value: string | boolean) =>
    setValues((current) => {
      const next = { ...current, [field]: value };
      if (creating && field === 'name' && !keyTouched) next.key = suggestKey(String(value));
      return next;
    });

  const save = async () => {
    setSaving(true);
    try {
      const result = creating
        ? await createVoiceAction(values)
        : await updateVoiceAction(voice.key, values);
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

  const soundChanges =
    !creating &&
    (values.providerVoiceId !== voice.providerVoiceId ||
      Number(values.speed) !== voice.voiceSettings.speed ||
      Number(values.pace) !== (voice.voiceSettings.pace ?? DEFAULT_PACE));

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose(false)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{creating ? 'Add a voice' : `Edit ${voice.name}`}</DialogTitle>
          <DialogDescription>
            {creating
              ? 'Find a voice in the ElevenLabs voice library, add it to your ElevenLabs account, and paste its Voice ID. Saving speaks a short preview on ElevenLabs, which also proves it works on our plan.'
              : 'Name, tagline and switches save at once. A new Voice ID, speed or pace re-speaks the preview on ElevenLabs first.'}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="v-name" label="Name" error={errors.name}>
            <Input
              value={String(values.name ?? '')}
              onChange={(e) => set('name', e.target.value)}
            />
          </FormField>
          {creating ? (
            <FormField
              id="v-key"
              label="Key"
              hint="Permanent id the app stores. Can’t change later."
              error={errors.key}
            >
              <Input
                value={String(values.key ?? '')}
                onChange={(e) => {
                  setKeyTouched(true);
                  set('key', e.target.value);
                }}
              />
            </FormField>
          ) : (
            <FormField id="v-key" label="Key" hint="Permanent.">
              <Input value={voice.key} disabled />
            </FormField>
          )}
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
          <FormField
            id="v-speed"
            label="Speed"
            hint="ElevenLabs’ own, 0.7–1.2. 1 is ElevenLabs’ default."
            error={errors.speed}
          >
            <Input
              type="number"
              step="0.05"
              min="0.7"
              max="1.2"
              value={String(values.speed ?? '')}
              onChange={(e) => set('speed', e.target.value)}
            />
          </FormField>
          <FormField
            id="v-pace"
            label="Pace"
            hint={`Slows the finished voice, pitch kept. 1 = as spoken (the default), ${PACE_MIN} = slowest.`}
            error={errors.pace}
          >
            <Input
              type="number"
              step="0.05"
              min={String(PACE_MIN)}
              max={String(PACE_MAX)}
              value={String(values.pace ?? '')}
              onChange={(e) => set('pace', e.target.value)}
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
              disabled={voice?.isDefault}
              onCheckedChange={(on) => set('active', on)}
            />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm">
            Premium only
            <Switch
              checked={Boolean(values.premium)}
              disabled={voice?.isDefault}
              onCheckedChange={(on) => set('premium', on)}
            />
          </label>
        </div>

        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={() => onClose(false)}>
            Cancel
          </Button>
          <Button disabled={saving} onClick={save}>
            {saving ? <Loader2 className="animate-spin" aria-hidden /> : null}
            {saving && (creating || soundChanges)
              ? 'Checking with ElevenLabs…'
              : creating
                ? 'Add voice'
                : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
