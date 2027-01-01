'use client';

import { useQuery } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import {
  audienceAction,
  createMessageAction,
  testAccountsAction,
  type ActionResult,
} from '@/app/(dashboard)/notifications/actions';
import { FormField } from '@/components/admin/form-field';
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
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useSendMessage } from '@/hooks/use-send-message';
import { formatNumber } from '@/lib/format';
import {
  audienceSentence,
  BODY_MAX,
  CONFIRM_WORD,
  draftProblem,
  MESSAGE_TARGETS,
  MESSAGE_TEMPLATES,
  resultSentence,
  TARGET_LABELS,
  TITLE_MAX,
  type MessageAudience,
  type MessageDraft,
  type MessageTarget,
} from '@/lib/messages';

export type DialogAudience = { kind: 'all' } | { kind: 'users'; ids: string[]; label: string };

const EMPTY: MessageDraft = { title: '', body: '', target: 'home' };

async function unwrap<T>(result: Promise<ActionResult<T>>): Promise<T> {
  const value = await result;
  if (!value.ok) throw new Error(value.message);
  return value.value;
}

/** A button that opens the message window for these people. */
export function SendMessageButton({
  label,
  audience,
}: {
  label: string;
  audience: DialogAudience;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Send />
        {label}
      </Button>
      {open ? <MessageDialog audience={audience} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function MessageDialog({ audience, onClose }: { audience: DialogAudience; onClose: () => void }) {
  const everyone = audience.kind === 'all';
  const ids = audience.kind === 'all' ? null : audience.ids;
  const [draft, setDraft] = useState<MessageDraft>(EMPTY);
  // One id per text: pressing Send again after a lost reply is the same message.
  const [messageId, setMessageId] = useState(() => crypto.randomUUID());
  const [confirm, setConfirm] = useState('');
  const [testAccount, setTestAccount] = useState('');
  const [busy, setBusy] = useState<'test' | 'send' | null>(null);
  const { run, stop, totals } = useSendMessage();

  const count = useQuery({
    queryKey: ['message-audience', ids],
    queryFn: () => unwrap(audienceAction(ids)),
    staleTime: 0,
    retry: false,
  });
  const accounts = useQuery({
    queryKey: ['message-test-accounts'],
    queryFn: () => unwrap(testAccountsAction()),
    retry: false,
  });

  const edit = (change: Partial<MessageDraft>) => {
    setDraft((current) => ({ ...current, ...change }));
    setMessageId(crypto.randomUUID());
  };

  const problem = draftProblem(draft);
  const selected = count.data?.selected ?? 0;
  const canSend =
    !busy && !problem && selected > 0 && (!everyone || confirm.trim() === CONFIRM_WORD);

  const send = async (kind: 'test' | 'send') => {
    const test = kind === 'test';
    const target: MessageAudience = test ? 'test' : audience.kind;
    setBusy(kind);
    try {
      const saved = await createMessageAction({
        id: test ? crypto.randomUUID() : messageId,
        audience: target,
        userIds: test ? [testAccount] : ids,
        draft,
        confirm: confirm.trim(),
      });
      if (!saved.ok) {
        toast.error(saved.message);
        return;
      }
      const outcome = await run(saved.value, test ? 1 : (count.data?.selected ?? 0));
      const result = resultSentence(outcome.totals);
      if (outcome.problem) toast.error(outcome.problem, { description: result });
      else if (outcome.totals.sent === 0 && test)
        toast.error('The push did not arrive.', { description: result });
      else if (outcome.totals.sent === 0)
        toast.success('Saved for the app. No push went out.', { description: result });
      else toast.success(test ? 'Test sent.' : 'Message sent.', { description: result });
      if (!test) onClose();
    } catch {
      toast.error('The request didn’t reach the server. Try again.');
    } finally {
      setBusy(null);
    }
  };

  const sending = busy === 'send' && totals;

  return (
    <Dialog open onOpenChange={(open) => (!open && !busy ? onClose() : undefined)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>
            {audience.kind === 'all' ? 'Message everyone' : `Message ${audience.label}`}
          </DialogTitle>
          <DialogDescription>
            For updates and fixes, not promotions. The text shows on the lock screen, so leave
            personal details out.
          </DialogDescription>
        </DialogHeader>

        <p role="status" className="rounded-md bg-muted px-3 py-2 text-sm">
          {count.isPending
            ? 'Checking who can receive it…'
            : count.isError
              ? count.error.message
              : audienceSentence(count.data)}
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">Start from</span>
          {MESSAGE_TEMPLATES.map((template) => (
            <Button
              key={template.key}
              size="sm"
              variant="secondary"
              disabled={busy !== null}
              onClick={() => edit(template.draft)}
            >
              {template.label}
            </Button>
          ))}
        </div>

        <FormField id="message-title" label="Title" hint={`${draft.title.length} of ${TITLE_MAX}`}>
          <Input
            value={draft.title}
            maxLength={TITLE_MAX}
            disabled={busy !== null}
            autoComplete="off"
            onChange={(event) => edit({ title: event.target.value })}
          />
        </FormField>
        <FormField id="message-body" label="Message" hint={`${draft.body.length} of ${BODY_MAX}`}>
          <Textarea
            value={draft.body}
            maxLength={BODY_MAX}
            rows={3}
            disabled={busy !== null}
            onChange={(event) => edit({ body: event.target.value })}
          />
        </FormField>

        <div className="grid gap-2">
          <span className="text-sm font-medium" id="message-target">
            A tap opens
          </span>
          <Select
            value={draft.target}
            disabled={busy !== null}
            onValueChange={(value) => edit({ target: value as MessageTarget })}
          >
            <SelectTrigger aria-labelledby="message-target" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MESSAGE_TARGETS.map((target) => (
                <SelectItem key={target} value={target}>
                  {TARGET_LABELS[target]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {draft.target === 'store' ? (
            <p className="text-xs text-muted-foreground">
              Inside the app, only people below the latest version set on App versions see it. Older
              apps open Home from the push.
            </p>
          ) : null}
        </div>

        <div className="grid gap-2">
          <span className="text-sm font-medium">Preview</span>
          <div className="rounded-xl border bg-card p-3 text-sm shadow-sm">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Aura</span>
              <span>now</span>
            </div>
            <p className="font-semibold break-words">{draft.title.trim() || 'Title'}</p>
            <p className="break-words whitespace-pre-wrap">{draft.body.trim() || 'Message'}</p>
          </div>
        </div>

        <div className="grid gap-2">
          <span className="text-sm font-medium" id="message-test">
            Test on a team account
          </span>
          {accounts.data?.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No team account has notifications on. Mark yours as internal on Test users.
            </p>
          ) : accounts.isError ? (
            <p className="text-xs text-destructive">{accounts.error.message}</p>
          ) : (
            <div className="flex gap-2">
              <Select value={testAccount} disabled={busy !== null} onValueChange={setTestAccount}>
                <SelectTrigger aria-labelledby="message-test" className="min-w-0 flex-1">
                  <SelectValue
                    placeholder={accounts.isPending ? 'Loading…' : 'Choose an account'}
                  />
                </SelectTrigger>
                <SelectContent>
                  {(accounts.data ?? []).map((account) => (
                    <SelectItem key={account.id} value={account.id}>
                      {account.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                disabled={busy !== null || Boolean(problem) || !testAccount}
                onClick={() => void send('test')}
              >
                {busy === 'test' ? 'Sending…' : 'Send test'}
              </Button>
            </div>
          )}
        </div>

        {everyone ? (
          <FormField id="message-confirm" label={`Type ${CONFIRM_WORD} to message everyone`}>
            <Input
              value={confirm}
              autoComplete="off"
              disabled={busy !== null}
              onChange={(event) => setConfirm(event.target.value)}
            />
          </FormField>
        ) : null}

        {sending ? (
          <div className="grid gap-1" role="status">
            <Progress
              aria-label="Sending"
              value={selected > 0 ? ((selected - totals.remaining) / selected) * 100 : 0}
            />
            <span className="text-xs text-muted-foreground">
              {resultSentence(totals)}. Keep this page open.
            </span>
          </div>
        ) : null}

        <DialogFooter>
          {sending ? (
            <Button variant="outline" onClick={stop}>
              Stop
            </Button>
          ) : (
            <Button variant="outline" disabled={busy !== null} onClick={onClose}>
              Cancel
            </Button>
          )}
          <Button disabled={!canSend} onClick={() => void send('send')}>
            {busy === 'send'
              ? 'Sending…'
              : `Send to ${formatNumber(selected)} ${selected === 1 ? 'person' : 'people'}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
