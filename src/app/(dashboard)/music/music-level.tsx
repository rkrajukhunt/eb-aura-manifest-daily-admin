'use client';

import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';

import { SectionCard } from '@/components/admin/section-card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { AmbientMusicLevel } from '@/lib/admin-api';

import { setMusicVolumeAction } from './actions';

/**
 * How loud the music is under the voice (2026-12-16). The backend mixes it
 * into every new moment; the music also steps back on its own whenever the
 * voice speaks and comes back up in the pauses.
 */
export function MusicLevel({ level }: { level: AmbientMusicLevel }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [value, setValue] = useState(level.volume);
  const [saving, setSaving] = useState(false);

  const valid = Number.isInteger(value) && value >= level.min && value <= level.max;
  const changed = value !== level.volume;

  const save = async (volume: number) => {
    setSaving(true);
    try {
      const result = await setMusicVolumeAction(volume);
      if (result.ok) {
        toast.success(result.message);
        setValue(result.volume);
        startTransition(() => router.refresh());
      } else {
        toast.error(result.message);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <SectionCard
      title={`Music level under the voice · ${level.volume}%`}
      description="How loud the background music is in new moments. The music also steps back by itself whenever the voice speaks, and comes back up gently in the pauses. Moments already made keep their mix."
    >
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="range"
            min={level.min}
            max={level.max}
            step={5}
            value={valid ? value : level.volume}
            aria-label="Music level, percent"
            className="h-2 w-full max-w-md cursor-pointer accent-primary"
            onChange={(e) => setValue(Number(e.target.value))}
          />
          <div className="flex items-center gap-1.5">
            <Input
              type="number"
              min={level.min}
              max={level.max}
              step={1}
              value={Number.isFinite(value) ? String(value) : ''}
              aria-label="Music level, percent"
              aria-invalid={valid ? undefined : true}
              className="w-20 tabular-nums"
              onChange={(e) => setValue(Math.round(Number(e.target.value)))}
            />
            <span className="text-sm text-muted-foreground">%</span>
          </div>
          <Button size="sm" disabled={!valid || !changed || saving} onClick={() => save(value)}>
            {saving ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Save
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={saving || level.volume === level.defaultVolume}
            onClick={() => save(level.defaultVolume)}
          >
            Reset to {level.defaultVolume}%
          </Button>
        </div>

        <ul className="grid gap-1 text-xs text-muted-foreground">
          <li>
            <strong className="font-medium text-foreground">↑ Higher:</strong> louder music. The
            words get harder to hear, most on piano, flute and guitar tracks.
          </li>
          <li>
            <strong className="font-medium text-foreground">↓ Lower:</strong> quieter music, clearer
            words. Below about 20% the music is hard to hear on a phone speaker.
          </li>
          <li>
            {level.defaultVolume}% (the default) puts the music about 23–26 dB under the voice while
            it speaks. It was 70% before 16 Dec 2026 (17–19 dB under), when some words were lost.
          </li>
          {!valid ? (
            <li className="text-destructive">
              Pick a whole number from {level.min} to {level.max}.
            </li>
          ) : null}
        </ul>
      </div>
    </SectionCard>
  );
}
