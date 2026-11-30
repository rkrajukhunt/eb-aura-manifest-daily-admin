'use client';

import { useMutation } from '@tanstack/react-query';
import { AlertTriangle, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { FormField } from '@/components/admin/form-field';
import { Alert, AlertDescription } from '@/components/ui/alert';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  BLOCK_LABELS,
  candidateReasons,
  chunk,
  confirmMatches,
  describeCounts,
  OUTCOME_LABELS,
  totalRows,
  WARNING_LABELS,
  type Candidate,
  type Preview,
  type PreviewUser,
  type PurgeMode,
  type PurgeOptions,
  type UserResult,
} from '@/lib/test-users';
import { cn } from '@/lib/utils';

import { executeChunkAction, previewAction } from './actions';

type Step = 'choose' | 'preview' | 'running' | 'done';

const NO_OPTIONS: PurgeOptions = { llmUsage: false, installs: false, revenueCat: false };

export function who(user: Pick<Candidate, 'name' | 'email' | 'userId'>): string {
  return user.name?.trim() || user.email || user.userId.slice(0, 8);
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Select → choose what to do → preview (a dry run) → type to confirm → run.
 * Every step goes through the backend, which re-checks each user; this only
 * collects the admin's intent. Runs go in chunks of 5 users so a long run
 * never hits a proxy timeout, and a dropped connection continues from where
 * it stopped.
 */
export function PurgeWizard({
  selected,
  open,
  onOpenChange,
  onFinished,
}: {
  selected: Candidate[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** After a run: refetch the list and clear the selection. */
  onFinished: () => void;
}) {
  const [step, setStep] = useState<Step>('choose');
  const [mode, setMode] = useState<PurgeMode>('delete');
  const [options, setOptions] = useState<PurgeOptions>(NO_OPTIONS);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [typed, setTyped] = useState('');
  const [results, setResults] = useState<UserResult[]>([]);
  const [actionId, setActionId] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const previewMutation = useMutation({
    mutationFn: () =>
      previewAction(
        mode,
        selected.map((user) => user.userId),
        options,
      ),
    onMutate: () => setError(null),
    onSuccess: (result) => {
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setPreview(result.value);
      setTyped('');
      setStep('preview');
    },
    onError: () => setError('The preview didn’t reach the server. Try again.'),
  });

  /** Sends every user without a result yet, chunk by chunk. Also continues after an error. */
  const runMutation = useMutation({
    mutationFn: async () => {
      if (!preview?.token) return;
      const done = new Set(results.map((r) => r.userId));
      const remaining = preview.users
        .filter((user) => user.allowed && !done.has(user.userId))
        .map((user) => user.userId);
      let current = actionId;
      for (const ids of chunk(remaining)) {
        const result = await executeChunkAction({
          token: preview.token,
          confirm: typed.trim(),
          userIds: ids,
          ...(current ? { actionId: current } : {}),
        });
        // Stop here; "Continue" resumes with the users that have no result yet.
        if (!result.ok) throw new Error(result.message);
        current = result.value.actionId;
        setActionId(current);
        setResults((previous) => [...previous, ...result.value.results]);
      }
    },
    onMutate: () => {
      setError(null);
      setStep('running');
    },
    onSuccess: () => setStep('done'),
    onError: (err) => {
      setError(err instanceof Error ? err.message : 'The run stopped. Continue to retry.');
      setStep('preview');
    },
  });

  const reset = () => {
    setStep('choose');
    setPreview(null);
    setTyped('');
    setResults([]);
    setActionId(undefined);
    setError(null);
  };

  const close = (next: boolean) => {
    if (step === 'running') return; // never close mid-run
    if (!next) {
      if (results.length > 0) onFinished();
      reset();
    }
    onOpenChange(next);
  };

  const allowed = preview?.users.filter((user) => user.allowed) ?? [];
  const blocked = preview?.users.filter((user) => !user.allowed) ?? [];
  const deleting = (preview?.mode ?? mode) === 'delete';

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent
        showCloseButton={step !== 'running'}
        onInteractOutside={(event) => event.preventDefault()}
        className="max-h-[90vh] overflow-y-auto sm:max-w-3xl"
      >
        {step === 'choose' ? (
          <>
            <DialogHeader>
              <DialogTitle>What should happen to {plural(selected.length, 'user')}?</DialogTitle>
              <DialogDescription>
                Next you get a preview of exactly what would go. The preview changes nothing.
              </DialogDescription>
            </DialogHeader>
            <RadioGroup
              value={mode}
              onValueChange={(value) => {
                setMode(value as PurgeMode);
                setOptions(NO_OPTIONS);
              }}
            >
              <ModeOption
                value="delete"
                active={mode === 'delete'}
                title="Delete the test account completely"
                description="Exactly like “Delete account” in the app: recordings, every table, the login."
              >
                <OptionCheck
                  id="opt-installs"
                  checked={options.installs}
                  onChange={(installs) => setOptions({ ...options, installs })}
                >
                  Also delete app installs only these users ever used (keeps test phones out of the
                  device stats). Installs shared with another account are always kept.
                </OptionCheck>
                <OptionCheck
                  id="opt-llm"
                  checked={options.llmUsage}
                  onChange={(llmUsage) => setOptions({ ...options, llmUsage })}
                >
                  Also delete their LLM usage rows (keeps test traffic out of AI cost). Normally
                  they’re kept without a user.
                </OptionCheck>
              </ModeOption>
              <ModeOption
                value="reset"
                active={mode === 'reset'}
                title="Remove only the sandbox purchase"
                description="Keeps the account, for a tester who is also a real user, like the team."
              >
                <OptionCheck
                  id="opt-rc"
                  checked={options.revenueCat}
                  onChange={(revenueCat) => setOptions({ ...options, revenueCat })}
                >
                  Also delete their RevenueCat customer, so an active sandbox subscription doesn’t
                  sync back. Skipped for anyone with real purchase history.
                </OptionCheck>
              </ModeOption>
            </RadioGroup>
            {error ? <ErrorLine message={error} /> : null}
            <DialogFooter>
              <Button variant="outline" onClick={() => close(false)}>
                Cancel
              </Button>
              <Button onClick={() => previewMutation.mutate()} disabled={previewMutation.isPending}>
                {previewMutation.isPending ? 'Checking…' : 'Preview'}
              </Button>
            </DialogFooter>
          </>
        ) : null}

        {step === 'preview' && preview ? (
          <>
            <DialogHeader>
              <DialogTitle>Preview: nothing has changed yet</DialogTitle>
              <DialogDescription>
                {deleting
                  ? `${allowed.length} of ${preview.users.length + preview.notFound.length} selected can be deleted: ${allowed
                      .reduce((sum, user) => sum + totalRows(user), 0)
                      .toLocaleString()} rows and files in total.`
                  : `${allowed.length} of ${preview.users.length + preview.notFound.length} selected have a sandbox purchase that can be removed. Everything else stays.`}
                {preview.expiresAt
                  ? ` This preview expires at ${new Date(preview.expiresAt).toLocaleTimeString()}.`
                  : ''}
              </DialogDescription>
            </DialogHeader>
            {preview.notFound.length > 0 ? (
              <Alert>
                <AlertTriangle aria-hidden />
                <AlertDescription>
                  {plural(preview.notFound.length, 'selected account')} are no longer test users or
                  no longer exist, and were left out.
                </AlertDescription>
              </Alert>
            ) : null}
            <ul className="divide-y rounded-lg border text-sm">
              {[...allowed, ...blocked].map((user) => (
                <PreviewRow
                  key={user.userId}
                  user={user}
                  mode={preview.mode}
                  done={results.some((r) => r.userId === user.userId)}
                />
              ))}
            </ul>
            {preview.token && preview.confirmPhrase ? (
              <div
                className={cn(
                  'grid gap-3 rounded-lg border p-4',
                  deleting && 'border-destructive/50 bg-destructive/5',
                )}
              >
                <p className="text-sm font-medium">
                  {deleting ? 'Delete' : 'Remove the sandbox purchase of'}{' '}
                  {plural(allowed.length, 'user')}? {deleting ? 'This cannot be undone.' : ''}
                </p>
                <FormField
                  id="confirm-phrase"
                  label={
                    <>
                      Type <strong className="font-mono">{preview.confirmPhrase}</strong> to confirm
                    </>
                  }
                >
                  <Input
                    className="font-mono"
                    autoComplete="off"
                    spellCheck={false}
                    value={typed}
                    onChange={(event) => setTyped(event.target.value)}
                  />
                </FormField>
                {error ? <ErrorLine message={error} /> : null}
              </div>
            ) : (
              <Alert>
                <ShieldCheck aria-hidden />
                <AlertDescription>
                  Nobody in this selection can be {deleting ? 'deleted' : 'reset'}. Go back and
                  choose others.
                </AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={reset} disabled={results.length > 0}>
                Back
              </Button>
              {preview.token && preview.confirmPhrase ? (
                <Button
                  variant={deleting ? 'destructive' : 'default'}
                  disabled={!confirmMatches(typed, preview.confirmPhrase)}
                  onClick={() => runMutation.mutate()}
                >
                  {results.length > 0
                    ? `Continue (${allowed.length - results.length} left)`
                    : `${deleting ? 'Delete' : 'Reset'} ${plural(allowed.length, 'user')}`}
                </Button>
              ) : null}
            </DialogFooter>
          </>
        ) : null}

        {step === 'running' || step === 'done' ? (
          <RunResults
            step={step}
            results={results}
            total={preview?.allowedCount ?? allowed.length}
            actionId={actionId}
            preview={preview}
            onClose={() => close(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ModeOption({
  value,
  active,
  title,
  description,
  children,
}: {
  value: PurgeMode;
  active: boolean;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn('grid gap-3 rounded-lg border p-4', active && 'border-foreground/40')}>
      <div className="flex items-start gap-3">
        <RadioGroupItem value={value} id={`mode-${value}`} className="mt-0.5" />
        <Label htmlFor={`mode-${value}`} className="grid gap-1 font-normal">
          <span className="font-medium">{title}</span>
          <span className="text-muted-foreground">{description}</span>
        </Label>
      </div>
      {active ? <div className="grid gap-3 pl-7">{children}</div> : null}
    </div>
  );
}

function OptionCheck({
  id,
  checked,
  onChange,
  children,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(value) => onChange(value === true)}
        className="mt-0.5"
      />
      <Label htmlFor={id} className="leading-snug font-normal text-muted-foreground">
        {children}
      </Label>
    </div>
  );
}

function PreviewRow({ user, mode, done }: { user: PreviewUser; mode: PurgeMode; done: boolean }) {
  return (
    <li className="grid gap-2 px-4 py-3 sm:grid-cols-[1fr_auto]">
      <div className="min-w-0">
        <Link href={`/users/${user.userId}`} className="font-medium hover:underline">
          {who(user)}
        </Link>
        <div className="truncate font-mono text-xs text-muted-foreground">
          {user.email ?? user.userId}
        </div>
        <div className="mt-1 flex flex-wrap gap-1">
          {candidateReasons(user).map((reason) => (
            <Badge key={reason} variant="outline">
              {reason}
            </Badge>
          ))}
        </div>
        {user.allowed ? (
          <p className="mt-1 text-xs text-muted-foreground">
            {[
              ...describeCounts(user.counts).map((c) => `${c.count.toLocaleString()} ${c.label}`),
              ...(mode === 'delete'
                ? [
                    `${user.storageFiles.toLocaleString()}${user.storageFilesCapped ? '+' : ''} audio files`,
                    'login account',
                  ]
                : []),
            ].join(' · ') || 'Nothing else'}
          </p>
        ) : null}
        {user.warnings.map((w) => (
          <p key={w} className="mt-1 text-xs text-amber-700 dark:text-amber-400">
            ⚠ {WARNING_LABELS[w] ?? w}
          </p>
        ))}
      </div>
      <div className="sm:text-right">
        {user.allowed ? (
          <Badge variant={done ? 'secondary' : 'destructive'}>
            {done ? 'Done' : mode === 'delete' ? 'Will delete' : 'Will reset'}
          </Badge>
        ) : (
          <>
            <Badge variant="secondary">Protected: skipped</Badge>
            <p className="mt-1 text-xs text-muted-foreground">
              {BLOCK_LABELS[user.blockedReason ?? ''] ?? user.blockedReason}
            </p>
          </>
        )}
      </div>
    </li>
  );
}

function RunResults({
  step,
  results,
  total,
  actionId,
  preview,
  onClose,
}: {
  step: 'running' | 'done';
  results: UserResult[];
  total: number;
  actionId: string | undefined;
  preview: Preview | null;
  onClose: () => void;
}) {
  const failed = results.filter((r) => !r.ok).length;
  const byId = new Map(preview?.users.map((user) => [user.userId, user]) ?? []);
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {step === 'running'
            ? `Working… ${results.length} of ${total}`
            : failed === 0
              ? `Done: ${results.length} of ${total} succeeded`
              : `Finished with ${plural(failed, 'problem')}`}
        </DialogTitle>
        <DialogDescription>
          Recorded in the audit log{actionId ? ` as ${actionId.slice(0, 8)}` : ''}.
          {step === 'running' ? ' Keep this open until it finishes.' : ''}
        </DialogDescription>
      </DialogHeader>
      <Progress value={total ? (results.length / total) * 100 : 0} aria-label="Progress" />
      {results.length > 0 ? (
        <ul className="divide-y rounded-lg border text-sm">
          {results.map((r) => {
            const user = byId.get(r.userId);
            return (
              <li
                key={r.userId}
                className="flex flex-wrap items-start justify-between gap-2 px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="font-medium">{user ? who(user) : r.userId.slice(0, 8)}</div>
                  <div className="text-xs text-muted-foreground">
                    {describeCounts(r.counts)
                      .map((c) => `${c.count} ${c.label}`)
                      .join(' · ') || 'Nothing removed'}
                  </div>
                </div>
                <Badge variant={r.ok ? 'secondary' : 'destructive'}>
                  {r.ok ? '✓' : '✗'} {OUTCOME_LABELS[r.outcome] ?? r.outcome}
                </Badge>
              </li>
            );
          })}
        </ul>
      ) : null}
      {step === 'done' ? (
        <DialogFooter>
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      ) : null}
    </>
  );
}

function ErrorLine({ message }: { message: string }) {
  return (
    <p role="alert" className="text-sm font-medium text-destructive">
      {message}
    </p>
  );
}
