'use client';

import { Loader2, Pause, Pencil, Play } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';

import { SectionCard } from '@/components/admin/section-card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
  coverage,
  DAY_PART_LABELS,
  DAY_PARTS,
  describeParts,
  describeTones,
  KIND_LABELS,
  TONE_LABELS,
  TONES,
  type AdminBed,
  type DayPart,
  type Tone,
} from '@/lib/music';

import { setBedActiveAction, setBedFitAction } from './actions';

/** The tracks (play, on/off, when it plays) and what a moment can get right now. */
export function MusicView({ beds, audioBase }: { beds: AdminBed[]; audioBase: string | null }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<AdminBed | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);

  const names = new Map(beds.map((b) => [b.key, b.name]));
  const onCount = beds.filter((b) => b.active).length;

  const play = (bed: AdminBed) => {
    if (!audioBase) return;
    if (playing === bed.key) {
      audio.current?.pause();
      setPlaying(null);
      return;
    }
    audio.current?.pause();
    const player = new Audio(new URL(`/v1/ambient-beds/${bed.key}/audio`, audioBase).toString());
    player.onended = () => setPlaying(null);
    player.onerror = () => {
      setPlaying(null);
      toast.error(`Couldn’t play ${bed.name}.`);
    };
    audio.current = player;
    setPlaying(bed.key);
    void player.play();
  };

  const toggle = async (bed: AdminBed, active: boolean) => {
    setBusy(bed.key);
    try {
      const result = await setBedActiveAction(bed.key, active);
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
      startTransition(() => router.refresh());
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <SectionCard
        flush
        title={`${beds.length} tracks · ${onCount} in use`}
        description="A moment gets a track that is on and fits her time of day and mood. If none fits both, it uses one that fits her mood, then any track that is on. Turning a track off never deletes it."
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12" />
              <TableHead>Track</TableHead>
              <TableHead>Plays</TableHead>
              <TableHead className="text-center">In use</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {beds.map((bed) => (
              <TableRow key={bed.key} className={bed.active ? undefined : 'opacity-60'}>
                <TableCell>
                  <Button
                    size="icon-sm"
                    variant="outline"
                    disabled={!audioBase || !bed.hasFile}
                    aria-label={playing === bed.key ? `Stop ${bed.name}` : `Play ${bed.name}`}
                    onClick={() => play(bed)}
                  >
                    {playing === bed.key ? <Pause aria-hidden /> : <Play aria-hidden />}
                  </Button>
                </TableCell>
                <TableCell className="min-w-0 whitespace-normal">
                  <div className="flex flex-wrap items-center gap-2 font-medium">
                    {bed.name}
                    <Badge variant="secondary">{KIND_LABELS[bed.kind]}</Badge>
                    {!bed.hasFile ? <Badge variant="destructive">No audio file</Badge> : null}
                  </div>
                  <div className="max-w-md text-xs text-muted-foreground">{bed.description}</div>
                </TableCell>
                <TableCell className="whitespace-normal text-sm">
                  <div>{describeParts(bed.dayParts)}</div>
                  <div className="text-xs text-muted-foreground">{describeTones(bed.tones)}</div>
                </TableCell>
                <TableCell className="text-center">
                  {busy === bed.key ? (
                    <Loader2 className="mx-auto size-4 animate-spin" aria-hidden />
                  ) : (
                    <Switch
                      checked={bed.active}
                      disabled={busy !== null || (!bed.active && !bed.hasFile)}
                      aria-label={`${bed.name} in use`}
                      onCheckedChange={(on) => void toggle(bed, on)}
                    />
                  )}
                </TableCell>
                <TableCell>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Change when ${bed.name} plays`}
                    onClick={() => setEditing(bed)}
                  >
                    <Pencil aria-hidden />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </SectionCard>

      <SectionCard
        flush
        title="What a moment gets right now"
        description="From the tracks that are on. A moment picks one of the tracks in its box; the choice varies from moment to moment."
      >
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Time of day</TableHead>
                {TONES.map((t) => (
                  <TableHead key={t}>
                    {TONE_LABELS[t].label}
                    <div className="font-normal normal-case text-muted-foreground">
                      {TONE_LABELS[t].hint}
                    </div>
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {DAY_PARTS.map((part) => (
                <TableRow key={part}>
                  <TableCell className="font-medium">{DAY_PART_LABELS[part]}</TableCell>
                  {TONES.map((tone) => {
                    const c = coverage(beds, part, tone);
                    return (
                      <TableCell key={tone} className="whitespace-normal text-sm">
                        {c.keys.length === 0 ? (
                          <span className="text-destructive">Nothing on</span>
                        ) : (
                          c.keys.map((k) => names.get(k) ?? k).join(', ')
                        )}
                        {c.fallback !== 'none' && c.keys.length > 0 ? (
                          <div className="text-xs text-amber-600 dark:text-amber-400">
                            {c.fallback === 'mood'
                              ? 'Nothing fits this time, so any time that fits the mood'
                              : 'Nothing fits, so any track that is on'}
                          </div>
                        ) : null}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </SectionCard>

      {editing ? (
        <FitDialog
          bed={editing}
          onClose={(saved) => {
            setEditing(null);
            if (saved) startTransition(() => router.refresh());
          }}
        />
      ) : null}
    </>
  );
}

/** When a track plays: parts of the day and moods. */
function FitDialog({ bed, onClose }: { bed: AdminBed; onClose: (saved: boolean) => void }) {
  const [parts, setParts] = useState<DayPart[]>(bed.dayParts);
  const [tones, setTones] = useState<Tone[]>(bed.tones);
  const [saving, setSaving] = useState(false);

  const flip = <T,>(list: T[], value: T, on: boolean) =>
    on ? [...list, value] : list.filter((v) => v !== value);

  const save = async () => {
    setSaving(true);
    try {
      const result = await setBedFitAction(bed.key, parts, tones);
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

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose(false)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>When {bed.name} plays</DialogTitle>
          <DialogDescription>
            A moment can get this track when it is on and fits both the time of day and her mood.
          </DialogDescription>
        </DialogHeader>
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Time of day</legend>
          {DAY_PARTS.map((p) => (
            <label key={p} className="flex items-center gap-2 text-sm">
              <Checkbox
                id={`part-${p}`}
                checked={parts.includes(p)}
                onCheckedChange={(on) => setParts((list) => flip(list, p, on === true))}
              />
              {DAY_PART_LABELS[p]}
            </label>
          ))}
        </fieldset>
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Her mood</legend>
          {TONES.map((t) => (
            <label key={t} className="flex items-center gap-2 text-sm">
              <Checkbox
                id={`tone-${t}`}
                checked={tones.includes(t)}
                onCheckedChange={(on) => setTones((list) => flip(list, t, on === true))}
              />
              {TONE_LABELS[t].label}
              <span className="text-xs text-muted-foreground">{TONE_LABELS[t].hint}</span>
            </label>
          ))}
        </fieldset>
        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={() => onClose(false)}>
            Cancel
          </Button>
          <Button disabled={saving || parts.length === 0 || tones.length === 0} onClick={save}>
            {saving ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
