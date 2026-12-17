'use client';

import {
  Archive,
  ArchiveRestore,
  FileAudio,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Type,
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
import { Label } from '@/components/ui/label';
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
import { Textarea } from '@/components/ui/textarea';
import {
  clock,
  SPINE_SWATCH,
  SPINES,
  STATUS_LABELS,
  visibility,
  type AdminCollection,
  type AdminTrack,
  type CollectionField,
  type CollectionFormValues,
  type TrackField,
} from '@/lib/library';
import { bedLabel, type BedOption } from '@/lib/music';

import {
  addScriptTrackAction,
  finishUploadAction,
  revoiceTrackAction,
  saveCollectionAction,
  setCollectionFlagAction,
  setTrackArchivedAction,
  startUploadAction,
  type LibraryResult,
} from './actions';

type Voice = { key: string; name: string; isDefault: boolean };

/** Every collection as a card: its switches, its tracks, and the ways to add one. */
export function LibraryView({
  collections,
  voices,
  beds,
  bedNames,
}: {
  collections: AdminCollection[];
  voices: Voice[];
  /** Music a new script can go over: music tracks that are on, in order. */
  beds: BedOption[];
  /** Every music track's name by key, for the rows. */
  bedNames: Record<string, string>;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [editing, setEditing] = useState<AdminCollection | 'new' | null>(null);
  const [adding, setAdding] = useState<{
    collection: AdminCollection;
    kind: 'script' | 'upload';
  } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);

  const refresh = () => startTransition(() => router.refresh());

  const run = async (id: string, action: () => Promise<LibraryResult>) => {
    setBusy(id);
    try {
      const result = await action();
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
      refresh();
    } finally {
      setBusy(null);
    }
  };

  const play = (track: AdminTrack) => {
    if (!track.previewUrl) return;
    if (playing === track.id) {
      audio.current?.pause();
      setPlaying(null);
      return;
    }
    audio.current?.pause();
    const player = new Audio(track.previewUrl);
    player.onended = () => setPlaying(null);
    player.onerror = () => {
      setPlaying(null);
      toast.error(`Couldn’t play ${track.title}. Reload the page for a fresh link.`);
    };
    audio.current = player;
    setPlaying(track.id);
    void player.play();
  };

  const visible = collections.filter((c) => showArchived || !c.archived);
  const archivedCount = collections.filter((c) => c.archived).length;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {collections.filter((c) => c.published && !c.archived).length} live ·{' '}
          {collections.filter((c) => !c.published && !c.archived).length} drafts
          {archivedCount > 0 ? ` · ${archivedCount} archived` : ''}. Nothing is ever deleted.
        </p>
        <div className="flex items-center gap-3">
          {archivedCount > 0 ? (
            <div className="flex items-center gap-2">
              <Switch id="show-archived" checked={showArchived} onCheckedChange={setShowArchived} />
              <Label htmlFor="show-archived">Show archived</Label>
            </div>
          ) : null}
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus aria-hidden /> New collection
          </Button>
        </div>
      </div>

      {visible.length === 0 ? (
        <SectionCard title="No collections yet">
          <p className="text-sm text-muted-foreground">
            Make one, add a few tracks, then publish it. It appears on every user’s shelf, above
            their own moments.
          </p>
        </SectionCard>
      ) : null}

      {visible.map((c) => {
        const tracks = c.tracks.filter((t) => showArchived || !t.archived);
        return (
          <SectionCard
            key={c.id}
            flush
            className={c.archived ? 'opacity-60' : ''}
            title={
              <span className="flex items-center gap-2">
                <span
                  aria-hidden
                  className="inline-block h-5 w-2 rounded-sm"
                  style={{ backgroundColor: SPINE_SWATCH[c.spine].color }}
                />
                {c.title}
                <Badge variant={c.published && !c.archived ? 'default' : 'secondary'}>
                  {visibility(c)}
                </Badge>
              </span>
            }
            description={c.subtitle || null}
            action={
              <div className="flex flex-wrap items-center justify-end gap-4">
                <div className="flex items-center gap-2">
                  <Switch
                    id={`live-${c.id}`}
                    checked={c.published}
                    disabled={busy !== null || c.archived}
                    onCheckedChange={(on) =>
                      run(`${c.id}:published`, () => setCollectionFlagAction(c.id, 'published', on))
                    }
                  />
                  <Label htmlFor={`live-${c.id}`}>Live</Label>
                </div>
                <div className="flex items-center gap-2">
                  <Switch
                    id={`free-${c.id}`}
                    checked={c.isFree}
                    disabled={busy !== null}
                    onCheckedChange={(on) =>
                      run(`${c.id}:free`, () => setCollectionFlagAction(c.id, 'isFree', on))
                    }
                  />
                  <Label htmlFor={`free-${c.id}`}>Free</Label>
                </div>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Edit ${c.title}`}
                  onClick={() => setEditing(c)}
                >
                  <Pencil aria-hidden />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={c.archived ? `Restore ${c.title}` : `Archive ${c.title}`}
                  title={c.archived ? 'Restore' : 'Archive (hide from the app and this list)'}
                  disabled={busy !== null}
                  onClick={() =>
                    run(`${c.id}:archived`, () =>
                      setCollectionFlagAction(c.id, 'archived', !c.archived),
                    )
                  }
                >
                  {c.archived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
                </Button>
              </div>
            }
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12" />
                  <TableHead>Track</TableHead>
                  <TableHead>Made from</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Length</TableHead>
                  <TableHead className="w-24" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {tracks.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-sm text-muted-foreground">
                      No tracks yet.
                    </TableCell>
                  </TableRow>
                ) : null}
                {tracks.map((t) => (
                  <TableRow key={t.id} className={t.archived ? 'opacity-60' : undefined}>
                    <TableCell>
                      <Button
                        size="icon-sm"
                        variant="outline"
                        disabled={!t.previewUrl || t.status !== 'ready'}
                        aria-label={playing === t.id ? `Stop ${t.title}` : `Play ${t.title}`}
                        onClick={() => play(t)}
                      >
                        {playing === t.id ? <Pause aria-hidden /> : <Play aria-hidden />}
                      </Button>
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{t.title}</div>
                      {t.script ? (
                        <div className="line-clamp-1 max-w-md text-xs text-muted-foreground">
                          {t.script}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-sm">
                      {t.source === 'tts' ? (
                        <>
                          Script ·{' '}
                          {voices.find((v) => v.key === t.voiceKey)?.name ??
                            t.voiceKey ??
                            'default'}
                          <div className="text-xs text-muted-foreground">
                            {bedLabel(t.bedKey, bedNames)}
                          </div>
                        </>
                      ) : (
                        'Upload'
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          t.status === 'failed'
                            ? 'destructive'
                            : t.status === 'ready'
                              ? 'secondary'
                              : 'outline'
                        }
                      >
                        {STATUS_LABELS[t.status]}
                      </Badge>
                      {t.error ? (
                        <div className="mt-1 max-w-xs text-xs text-destructive">{t.error}</div>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{clock(t.durationMs)}</TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        {t.source === 'tts' ? (
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            aria-label={`Voice ${t.title} again`}
                            title="Voice the script again on ElevenLabs"
                            disabled={busy !== null}
                            onClick={() => run(`${t.id}:voice`, () => revoiceTrackAction(t.id))}
                          >
                            {busy === `${t.id}:voice` ? (
                              <Loader2 className="animate-spin" aria-hidden />
                            ) : (
                              <RefreshCw aria-hidden />
                            )}
                          </Button>
                        ) : null}
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={t.archived ? `Restore ${t.title}` : `Hide ${t.title}`}
                          title={t.archived ? 'Restore' : 'Hide from the app'}
                          disabled={busy !== null}
                          onClick={() =>
                            run(`${t.id}:archived`, () => setTrackArchivedAction(t.id, !t.archived))
                          }
                        >
                          {t.archived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {!c.archived ? (
              <div className="flex gap-2 border-t px-6 py-3">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setAdding({ collection: c, kind: 'script' })}
                >
                  <Type aria-hidden /> Add from script
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setAdding({ collection: c, kind: 'upload' })}
                >
                  <FileAudio aria-hidden /> Upload audio
                </Button>
              </div>
            ) : null}
          </SectionCard>
        );
      })}

      {editing ? (
        <CollectionDialog
          collection={editing === 'new' ? null : editing}
          nextOrder={Math.max(0, ...collections.map((c) => c.sortOrder)) + 10}
          onClose={(saved) => {
            setEditing(null);
            if (saved) refresh();
          }}
        />
      ) : null}
      {adding?.kind === 'script' ? (
        <ScriptTrackDialog
          collection={adding.collection}
          voices={voices}
          beds={beds}
          onClose={(saved) => {
            setAdding(null);
            if (saved) refresh();
          }}
        />
      ) : null}
      {adding?.kind === 'upload' ? (
        <UploadTrackDialog
          collection={adding.collection}
          onClose={(saved) => {
            setAdding(null);
            if (saved) refresh();
          }}
        />
      ) : null}
    </>
  );
}

function CollectionDialog({
  collection,
  nextOrder,
  onClose,
}: {
  collection: AdminCollection | null;
  nextOrder: number;
  onClose: (saved: boolean) => void;
}) {
  const [values, setValues] = useState<CollectionFormValues>({
    title: collection?.title ?? '',
    subtitle: collection?.subtitle ?? '',
    spine: collection?.spine ?? 'ember',
    isFree: collection?.isFree ?? false,
    sortOrder: String(collection?.sortOrder ?? nextOrder),
  });
  const [errors, setErrors] = useState<Partial<Record<CollectionField, string>>>({});
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof CollectionFormValues>(k: K, v: CollectionFormValues[K]) =>
    setValues((prev) => ({ ...prev, [k]: v }));

  const save = async () => {
    setSaving(true);
    try {
      const result = await saveCollectionAction(collection?.id ?? null, values);
      setErrors(result.errors);
      if (result.ok) {
        toast.success(result.message);
        onClose(true);
      } else toast.error(result.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose(false))}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{collection ? `Edit ${collection.title}` : 'New collection'}</DialogTitle>
          <DialogDescription>
            {collection
              ? 'Changes show in the app as soon as it next loads the shelf.'
              : 'It starts as a draft. Add tracks, then switch it Live.'}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <FormField id="c-title" label="Name (on the spine)" error={errors.title}>
            <Input
              value={values.title}
              maxLength={60}
              onChange={(e) => set('title', e.target.value)}
            />
          </FormField>
          <FormField
            id="c-subtitle"
            label="Line under the name"
            hint="Optional, shown on the cover."
            error={errors.subtitle}
          >
            <Input
              value={values.subtitle}
              maxLength={140}
              onChange={(e) => set('subtitle', e.target.value)}
            />
          </FormField>
          <FormField id="c-spine" label="Spine colour" error={errors.spine}>
            <Select value={values.spine} onValueChange={(v) => set('spine', v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SPINES.map((s) => (
                  <SelectItem key={s} value={s}>
                    <span
                      aria-hidden
                      className="inline-block h-3 w-3 rounded-sm"
                      style={{ backgroundColor: SPINE_SWATCH[s].color }}
                    />
                    {SPINE_SWATCH[s].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField
            id="c-order"
            label="Order"
            hint="Lower comes first on the shelf."
            error={errors.sortOrder}
          >
            <Input
              inputMode="numeric"
              value={values.sortOrder}
              onChange={(e) => set('sortOrder', e.target.value)}
            />
          </FormField>
          <div className="flex items-center gap-2">
            <Switch
              id="c-free"
              checked={values.isFree}
              onCheckedChange={(on) => set('isFree', on)}
            />
            <Label htmlFor="c-free">Free: free users can play it too</Label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onClose(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? <Loader2 className="animate-spin" aria-hidden /> : null}
            {collection ? 'Save' : 'Make collection'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The select's value for "Default music": not a valid bed key, and Select items can't be empty. */
const DEFAULT_BED = '__default';

function ScriptTrackDialog({
  collection,
  voices,
  beds,
  onClose,
}: {
  collection: AdminCollection;
  voices: Voice[];
  beds: BedOption[];
  onClose: (saved: boolean) => void;
}) {
  const [title, setTitle] = useState('');
  const [script, setScript] = useState('');
  const [voiceKey, setVoiceKey] = useState(
    voices.find((v) => v.isDefault)?.key ?? voices[0]?.key ?? '',
  );
  const [bedKey, setBedKey] = useState(DEFAULT_BED);
  const [errors, setErrors] = useState<Partial<Record<TrackField, string>>>({});
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const result = await addScriptTrackAction(
        collection.id,
        title,
        script,
        voiceKey,
        bedKey === DEFAULT_BED ? '' : bedKey,
      );
      setErrors(result.errors);
      if (result.ok) {
        toast.success(result.message);
        onClose(true);
      } else {
        toast.error(result.message);
        // A voicing failure still made the track: show it, with its error.
        if (Object.keys(result.errors).length === 0) onClose(true);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => (open || saving ? null : onClose(false))}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add a track to {collection.title}</DialogTitle>
          <DialogDescription>
            We voice the script on ElevenLabs and mix the music under it when you save. A minute of
            speech takes about 10–30 seconds.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <FormField id="t-title" label="Title" error={errors.title}>
            <Input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
          </FormField>
          <FormField id="t-voice" label="Voice">
            <Select value={voiceKey} onValueChange={setVoiceKey}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {voices.map((v) => (
                  <SelectItem key={v.key} value={v.key}>
                    {v.name}
                    {v.isDefault ? ' (default)' : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField
            id="t-bed"
            label="Music under the voice"
            hint="Leave it on Default music unless this track needs a particular one."
            error={errors.bed}
          >
            <Select value={bedKey} onValueChange={setBedKey}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={DEFAULT_BED}>Default music</SelectItem>
                {beds.map((b) => (
                  <SelectItem key={b.key} value={b.key}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField
            id="t-script"
            label="Script"
            hint={`${script.trim().length} / 5000 characters. Written as she would hear it, in the first person.`}
            error={errors.script}
          >
            <Textarea
              rows={10}
              value={script}
              maxLength={5000}
              onChange={(e) => setScript(e.target.value)}
            />
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onClose(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? <Loader2 className="animate-spin" aria-hidden /> : null}
            {saving ? 'Voicing…' : 'Voice and add'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The file's length, read by the browser before it is sent. */
function measure(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const el = new Audio();
    el.preload = 'metadata';
    el.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      if (Number.isFinite(el.duration) && el.duration > 0) resolve(el.duration * 1000);
      else reject(new Error('no duration'));
    };
    el.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('unreadable'));
    };
    el.src = url;
  });
}

function UploadTrackDialog({
  collection,
  onClose,
}: {
  collection: AdminCollection;
  onClose: (saved: boolean) => void;
}) {
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Partial<Record<TrackField, string>>>({});
  const [step, setStep] = useState<string | null>(null);

  const save = async () => {
    if (!file) {
      setErrors({ file: 'Pick an audio file.' });
      return;
    }
    let durationMs: number;
    try {
      setStep('Reading the file…');
      durationMs = await measure(file);
    } catch {
      setStep(null);
      setErrors({ file: 'This browser can’t read that file as audio. Try an MP3 or M4A.' });
      return;
    }
    try {
      setStep('Preparing…');
      const start = await startUploadAction(collection.id, title, file.type, file.size);
      setErrors(start.errors);
      if (!start.ok || !start.uploadUrl || !start.trackId) {
        toast.error(start.message);
        return;
      }
      setStep('Uploading…');
      const put = await fetch(start.uploadUrl, {
        method: 'PUT',
        headers: { 'content-type': file.type, 'x-upsert': 'false' },
        body: file,
      });
      if (!put.ok) {
        toast.error('The upload didn’t go through. Try again.');
        onClose(true);
        return;
      }
      setStep('Finishing…');
      const finished = await finishUploadAction(start.trackId, durationMs);
      if (finished.ok) toast.success(finished.message);
      else toast.error(finished.message);
      onClose(true);
    } finally {
      setStep(null);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => (open || step ? null : onClose(false))}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Upload audio to {collection.title}</DialogTitle>
          <DialogDescription>
            MP3, M4A, AAC or WAV, up to 50 MB. It goes straight to storage.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <FormField id="u-title" label="Title" error={errors.title}>
            <Input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
          </FormField>
          <FormField id="u-file" label="Audio file" error={errors.file}>
            <Input
              type="file"
              accept="audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,audio/wav,audio/x-wav,.mp3,.m4a,.aac,.wav"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                setFile(f);
                if (f && !title) setTitle(f.name.replace(/\.[^.]+$/, '').slice(0, 80));
              }}
            />
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onClose(false)} disabled={step !== null}>
            Cancel
          </Button>
          <Button onClick={save} disabled={step !== null}>
            {step ? <Loader2 className="animate-spin" aria-hidden /> : null}
            {step ?? 'Upload'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
