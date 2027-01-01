'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Mail, Send, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';

import { Time, UserCell } from '@/components/admin/display';
import { FormField } from '@/components/admin/form-field';
import { PageBody, PageHeader } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  isTicketStatus,
  PUSH_RESULTS,
  REPLY_MAX,
  replyTarget,
  TICKET_STATUSES,
  TICKET_STATUS_LABELS,
  ticketTopicLabel,
  type TicketStatus,
} from '@/lib/support';
import { cn } from '@/lib/utils';
import { supportTicketQuery } from '@/queries/support';

import { replyAction, setStatusAction } from '../actions';
import { PlatformBadges } from '../ticket-badges';

const REFRESH_MS = 15_000;

export function TicketView({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const query = useQuery({ ...supportTicketQuery(id), refetchInterval: REFRESH_MS });
  const [text, setText] = useState('');
  // One id per text: pressing Send again after a lost reply is the same message.
  const [replyId, setReplyId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);

  const data = query.data;
  if (!data) {
    return (
      <PageBody>
        {query.isError ? (
          <QueryError error={query.error} onRetry={() => void query.refetch()} />
        ) : (
          <Skeleton className="h-64" />
        )}
      </PageBody>
    );
  }

  const { ticket, messages } = data;
  const now = Date.parse(data.generatedAt);
  const email = replyTarget(ticket)?.email;
  // What is on the screen: the backend compares it with what arrived since.
  const seenMessageId = messages.at(-1)?.id ?? ticket.id;

  const edit = (value: string) => {
    setText(value);
    setReplyId(crypto.randomUUID());
  };
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch {
      toast.error('The request didn’t reach the server. Try again.');
    } finally {
      setBusy(false);
      void query.refetch();
      void queryClient.invalidateQueries({ queryKey: ['support'] });
    }
  };

  const send = () =>
    run(async () => {
      const result = await replyAction({ ticketId: id, id: replyId, message: text, seenMessageId });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      edit('');
      toast.success('Reply sent.', {
        description:
          result.value.status === 'open'
            ? 'They wrote again while you were typing, so the ticket stays open.'
            : PUSH_RESULTS[result.value.push],
      });
    });
  const changeStatus = (status: TicketStatus) =>
    run(async () => {
      const result = await setStatusAction({ ticketId: id, status, seenMessageId });
      if (!result.ok) toast.error(result.message);
    });

  return (
    <PageBody>
      <PageHeader
        title={ticketTopicLabel(ticket.topic)}
        description={`Ticket ${ticket.id.slice(0, 8)}`}
        actions={
          <Button asChild size="sm" variant="outline">
            <Link href="/support">
              <ArrowLeft />
              All tickets
            </Link>
          </Button>
        }
      />

      <Card className="flex-row flex-wrap items-center justify-between gap-3 px-6 py-4">
        <UserCell
          id={ticket.user_id}
          name={ticket.name}
          email={ticket.account_email}
          anonymous={ticket.is_anonymous}
        />
        <div className="flex flex-wrap items-center gap-2">
          {ticket.urgent ? <Badge variant="destructive">Urgent</Badge> : null}
          <PlatformBadges platform={ticket.platform} version={ticket.app_version} />
          <Select
            value={ticket.status}
            disabled={busy}
            onValueChange={(value) => {
              if (isTicketStatus(value) && value !== ticket.status) void changeStatus(value);
            }}
          >
            <SelectTrigger size="sm" aria-label="Status" className="min-w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TICKET_STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {TICKET_STATUS_LABELS[status]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </Card>

      {ticket.urgent ? (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>Something here matched the crisis word list</AlertTitle>
          <AlertDescription>
            Read this one first. Newer app versions also showed them the crisis help numbers.
          </AlertDescription>
        </Alert>
      ) : null}
      {ticket.from_old_form ? (
        <Alert>
          <Mail />
          <AlertTitle>Sent from an older app version</AlertTitle>
          <AlertDescription>
            <p>
              They see your reply in the app only after they update it.{' '}
              {email ? (
                <a className="underline" href={`mailto:${email}?subject=Re: your message to Aura`}>
                  Reply by email too
                </a>
              ) : (
                'There is no email to write to either.'
              )}
            </p>
          </AlertDescription>
        </Alert>
      ) : null}

      <Card className="gap-4 px-6 py-5">
        <ol className="grid gap-4" aria-label="Conversation">
          {messages.map((message) => {
            const team = message.author === 'team';
            return (
              <li
                key={message.id}
                className={cn(
                  'grid max-w-prose justify-items-start gap-1',
                  team && 'justify-items-end justify-self-end',
                )}
              >
                <p
                  className={cn(
                    'rounded-xl px-4 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap',
                    team ? 'bg-primary text-primary-foreground' : 'bg-muted',
                  )}
                >
                  {message.body}
                </p>
                <span className={cn('text-xs text-muted-foreground', team && 'text-right')}>
                  {team ? `${message.actor} · ` : ''}
                  <Time iso={message.created_at} timeZone={data.timeZone} now={now} />
                  {team && message.id === data.lastTeamMessageId
                    ? data.seen
                      ? ' · seen'
                      : ' · not seen yet'
                    : ''}
                </span>
              </li>
            );
          })}
        </ol>

        <div className="grid gap-3 border-t pt-4">
          <FormField id="ticket-reply" label="Your reply" hint={`${text.length} of ${REPLY_MAX}`}>
            <Textarea
              value={text}
              maxLength={REPLY_MAX}
              rows={4}
              disabled={busy}
              onChange={(event) => edit(event.target.value)}
            />
          </FormField>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              They see it in the app as “Aura team”, without your name, and get a push that leaves
              the text out.
            </p>
            <Button disabled={busy || !text.trim()} onClick={() => void send()}>
              <Send />
              {busy ? 'Sending…' : 'Send reply'}
            </Button>
          </div>
        </div>
      </Card>
    </PageBody>
  );
}
