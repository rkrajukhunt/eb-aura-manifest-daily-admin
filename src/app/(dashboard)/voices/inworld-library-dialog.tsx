'use client';

import { Check, Loader2, Pause, Play, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { filterLibrary, type InworldLibraryVoice } from '@/lib/voices';

import { importVoiceAction, inworldLibraryAction, inworldPreviewAction } from './actions';

/** Radix has no empty value, so "any" stands in for no filter. */
const ANY = 'any';

/** Browse Inworld's own voices, listen (free), and add one. It is added off. */
export function InworldLibraryDialog({
  added,
  onClose,
}: {
  /** Inworld ids already in our list. */
  added: string[];
  onClose: (changed: boolean) => void;
}) {
  const [voices, setVoices] = useState<InworldLibraryVoice[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [gender, setGender] = useState(ANY);
  const [language, setLanguage] = useState(ANY);
  const [justAdded, setJustAdded] = useState<string[]>([]);
  /** The voice being added or loaded for play, so only its button waits. */
  const [busy, setBusy] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let open = true;
    void inworldLibraryAction()
      .catch(() => ({ ok: false as const, message: 'Couldn’t load the voices. Try again.' }))
      .then((result) => {
        if (!open) return;
        if (result.ok) setVoices(result.voices);
        else setProblem(result.message);
      });
    return () => {
      open = false;
      audio.current?.pause();
    };
  }, []);

  const play = async (voice: InworldLibraryVoice) => {
    audio.current?.pause();
    if (playing === voice.voiceId) {
      setPlaying(null);
      return;
    }
    setBusy(voice.voiceId);
    try {
      const result = await inworldPreviewAction(voice.voiceId);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      const player = new Audio(`data:audio/mpeg;base64,${result.audioBase64}`);
      player.onended = () => setPlaying(null);
      audio.current = player;
      await player.play();
      setPlaying(voice.voiceId);
    } catch {
      setPlaying(null);
      toast.error(`Couldn’t play ${voice.name}.`);
    } finally {
      setBusy(null);
    }
  };

  const add = async (voice: InworldLibraryVoice) => {
    setBusy(voice.voiceId);
    try {
      const result = await importVoiceAction(voice.voiceId, 'inworld');
      (result.ok ? toast.success : toast.error)(result.message);
      if (result.ok) setJustAdded((ids) => [...ids, voice.voiceId]);
    } finally {
      setBusy(null);
    }
  };

  const languages = [...new Set((voices ?? []).map((v) => v.language).filter(Boolean))].sort();
  const shown = filterLibrary(voices ?? [], {
    search,
    gender: gender === ANY ? '' : gender,
    language: language === ANY ? '' : language,
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose(justAdded.length > 0)}>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add an Inworld voice</DialogTitle>
          <DialogDescription>
            Listen to Inworld’s samples, then add the ones you like. A voice is added off, with a
            preview of our own, so you can check it before you switch it on.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
          <Input
            autoFocus
            aria-label="Search voices"
            placeholder="Search, e.g. warm calm"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Select value={gender} onValueChange={setGender}>
            <SelectTrigger aria-label="Gender">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>Any gender</SelectItem>
              <SelectItem value="female">Female</SelectItem>
              <SelectItem value="male">Male</SelectItem>
            </SelectContent>
          </Select>
          <Select value={language} onValueChange={setLanguage}>
            <SelectTrigger aria-label="Language">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>Any language</SelectItem>
              {languages.map((code) => (
                <SelectItem key={code} value={code}>
                  {code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="min-h-40 overflow-y-auto rounded-md border">
          {problem ? (
            <p role="alert" className="p-4 text-sm text-destructive">
              {problem}
            </p>
          ) : !voices ? (
            <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden /> Loading Inworld’s voices…
            </p>
          ) : shown.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">No voice matches.</p>
          ) : (
            <ul className="divide-y">
              {shown.map((voice) => {
                const have = added.includes(voice.voiceId) || justAdded.includes(voice.voiceId);
                return (
                  <li key={voice.voiceId} className="flex items-center gap-3 p-3">
                    <Button
                      size="icon-sm"
                      variant="outline"
                      disabled={busy !== null}
                      aria-label={
                        playing === voice.voiceId ? `Stop ${voice.name}` : `Play ${voice.name}`
                      }
                      onClick={() => void play(voice)}
                    >
                      {playing === voice.voiceId ? <Pause aria-hidden /> : <Play aria-hidden />}
                    </Button>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">
                        {voice.name}{' '}
                        <span className="font-normal text-muted-foreground">
                          {[voice.gender, voice.language].filter(Boolean).join(' · ')}
                        </span>
                      </div>
                      <div className="text-xs text-muted-foreground">{voice.description}</div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={have || busy !== null}
                      onClick={() => void add(voice)}
                    >
                      {have ? (
                        <Check aria-hidden />
                      ) : busy === voice.voiceId ? (
                        <Loader2 className="animate-spin" aria-hidden />
                      ) : (
                        <Plus aria-hidden />
                      )}
                      {have ? 'Added' : 'Add'}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
