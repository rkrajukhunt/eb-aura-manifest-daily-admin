'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef, RowSelectionState } from '@tanstack/react-table';
import { Info, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';

import { Time } from '@/components/admin/display';
import { EmptyState } from '@/components/admin/empty-state';
import { RangeTabs } from '@/components/admin/filters';
import { CardFooterPager } from '@/components/admin/list-rows';
import { PageBody, PageHeader } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { SectionCard } from '@/components/admin/section-card';
import { DataTable } from '@/components/data-table/data-table';
import { DataTablePagination } from '@/components/data-table/pagination';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { useListParams } from '@/hooks/use-list-params';
import type { TestUsersPageData } from '@/lib/loaders';
import type { AdminActionRow } from '@/lib/queries';
import {
  CANDIDATE_FILTERS,
  CANDIDATE_PAGE_SIZE,
  candidateReasons,
  FILTER_LABELS,
  MAX_USERS_PER_RUN,
  parseTestUserParams,
  type Candidate,
  type CandidateFilter,
} from '@/lib/test-users';
import { cn } from '@/lib/utils';
import { testUsersQuery } from '@/queries/test-users';

import { MarkInternalForm } from './mark-internal-form';
import { PurgeWizard, who } from './purge-wizard';
import { SetupNotice } from './setup-notice';

const KEYS = ['filter', 'page'] as const;
const FILTER_OPTIONS = CANDIDATE_FILTERS.map((value) => ({ value, label: FILTER_LABELS[value] }));

export function TestUsersView() {
  const { params, update } = useListParams(KEYS, parseTestUserParams);
  const query = useQuery(testUsersQuery(params));
  const data = query.data;

  return (
    <PageBody>
      <PageHeader
        title="Test users"
        description="Sandbox purchases (App Review, TestFlight, Play testers) and internal accounts. Nothing is deleted without a preview and a typed confirmation."
      />
      <Alert>
        <Info aria-hidden />
        <AlertTitle>Check each person before you delete</AlertTitle>
        <AlertDescription>
          <ul className="list-disc space-y-1 pl-4">
            <li>
              This list is a <strong className="text-foreground">suggestion</strong>: a real
              customer who once tested can show up.
            </li>
            <li>
              Real customers are protected: right before every deletion the backend asks RevenueCat,
              and anyone with a live real purchase is skipped unless they’re marked internal. If
              RevenueCat can’t be reached, non-internal users are skipped too.
            </li>
            <li>
              Deleting works exactly like “Delete account” in the app, and every run is recorded in
              the audit log below.
            </li>
          </ul>
        </AlertDescription>
      </Alert>

      {query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : !data ? (
        <Skeleton className="h-96" />
      ) : (
        <>
          {data.problem ? (
            <ProblemNotice data={data} />
          ) : data.list ? (
            <>
              <RangeTabs
                label="Filter"
                value={params.filter}
                options={FILTER_OPTIONS}
                onChange={(filter: CandidateFilter) =>
                  update({ filter: filter === 'all' ? null : filter })
                }
              />
              {/* A new filter or page starts a fresh selection. */}
              <Candidates
                key={`${params.filter}:${params.page}`}
                list={data.list}
                page={params.page}
                emptyHint={
                  params.page > 1
                    ? 'This page is past the end of the list.'
                    : 'Nobody has a sandbox purchase or an internal flag.'
                }
                dim={query.isPlaceholderData}
              />
            </>
          ) : null}

          {data.apiReady ? (
            <SectionCard
              title="Mark an account as internal"
              description="For the team, the App Review demo account and testers. Internal accounts count as Test in the numbers. An account with a live real purchase can’t be marked here (flag a paying team member by hand in SQL)."
            >
              <MarkInternalForm />
            </SectionCard>
          ) : null}

          <AuditLog audit={data.audit} />
        </>
      )}
    </PageBody>
  );
}

function ProblemNotice({ data }: { data: TestUsersPageData }) {
  if (!data.problem) return null;
  return (
    <SetupNotice
      problem={data.problem}
      detail={data.detail}
      problems={data.apiProblems}
      host={data.host}
    />
  );
}

function shortDate(iso: string | null): string {
  return iso ? new Date(iso).toISOString().slice(0, 10) : '—';
}

function Candidates({
  list,
  page,
  emptyHint,
  dim,
}: {
  list: NonNullable<TestUsersPageData['list']>;
  page: number;
  emptyHint: string;
  dim: boolean;
}) {
  const queryClient = useQueryClient();
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [wizardOpen, setWizardOpen] = useState(false);
  const count = Object.keys(selection).length;
  const atCap = count >= MAX_USERS_PER_RUN;
  const selected = list.users.filter((user) => selection[user.userId]);

  const columns = useMemo<ColumnDef<Candidate>[]>(
    () => [
      {
        id: 'select',
        header: ({ table }) => (
          <Checkbox
            aria-label="Select everyone on this page"
            checked={
              table.getIsAllRowsSelected()
                ? true
                : table.getIsSomeRowsSelected()
                  ? 'indeterminate'
                  : false
            }
            onCheckedChange={(value) => {
              if (!value) return setSelection({});
              setSelection(
                Object.fromEntries(
                  list.users.slice(0, MAX_USERS_PER_RUN).map((user) => [user.userId, true]),
                ),
              );
            }}
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            aria-label={`Select ${who(row.original)}`}
            checked={row.getIsSelected()}
            disabled={!row.getIsSelected() && !row.getCanSelect()}
            onCheckedChange={(value) => row.toggleSelected(value === true)}
          />
        ),
        meta: { className: 'w-10' },
      },
      {
        id: 'user',
        header: 'User',
        cell: ({ row }) => (
          <div className="min-w-0">
            <Link href={`/users/${row.original.userId}`} className="font-medium hover:underline">
              {who(row.original)}
            </Link>
            <div className="truncate font-mono text-xs text-muted-foreground">
              {row.original.email ?? row.original.userId}
            </div>
          </div>
        ),
      },
      {
        id: 'why',
        header: 'Why it’s listed',
        cell: ({ row }) => (
          <div className="grid gap-1">
            <div className="flex flex-wrap gap-1">
              {candidateReasons(row.original).map((reason) => (
                <Badge key={reason} variant="outline">
                  {reason}
                </Badge>
              ))}
            </div>
            {row.original.internalNote ? (
              <span className="text-xs text-muted-foreground">{row.original.internalNote}</span>
            ) : null}
          </div>
        ),
      },
      {
        id: 'subscription',
        header: 'Subscription (our mirror)',
        cell: ({ row }) => (
          <div className="text-sm">
            {row.original.entitlement ?? <span className="text-muted-foreground">none</span>}
            {row.original.productId ? (
              <div className="font-mono text-xs text-muted-foreground">
                {row.original.productId}
              </div>
            ) : null}
            {row.original.expiresAt ? (
              <div className="text-xs text-muted-foreground">
                until {shortDate(row.original.expiresAt)}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        id: 'created',
        header: 'Signed up',
        cell: ({ row }) => (
          <span className="tabular-nums">{shortDate(row.original.createdAt)}</span>
        ),
      },
      {
        id: 'lastSignIn',
        header: 'Last sign-in',
        cell: ({ row }) => (
          <span className="tabular-nums">{shortDate(row.original.lastSignInAt)}</span>
        ),
      },
    ],
    [list.users],
  );

  return (
    <>
      <SectionCard
        title={`${list.total.toLocaleString()} test ${list.total === 1 ? 'user' : 'users'}`}
        description={
          count > 0
            ? `${count} selected${atCap ? ' (the most per run)' : ''}`
            : `Select up to ${MAX_USERS_PER_RUN} to preview a clean-up.`
        }
        action={
          <Button
            variant="destructive"
            size="sm"
            disabled={count === 0}
            onClick={() => setWizardOpen(true)}
          >
            <Trash2 aria-hidden />
            Clean up {count || ''} selected
          </Button>
        }
        flush
        className={cn(dim && 'opacity-60')}
      >
        {list.users.length === 0 ? (
          <div className="px-6 pb-6">
            <EmptyState title="No test users">{emptyHint}</EmptyState>
          </div>
        ) : (
          <DataTable
            plain
            columns={columns}
            data={list.users}
            getRowId={(user) => user.userId}
            rowSelection={selection}
            onRowSelectionChange={setSelection}
            enableRowSelection={() => !atCap}
          />
        )}
        {list.total > CANDIDATE_PAGE_SIZE ? (
          <CardFooterPager>
            <DataTablePagination page={page} pageSize={CANDIDATE_PAGE_SIZE} total={list.total} />
          </CardFooterPager>
        ) : null}
      </SectionCard>
      <PurgeWizard
        selected={selected}
        open={wizardOpen}
        onOpenChange={setWizardOpen}
        onFinished={() => {
          setSelection({});
          void queryClient.invalidateQueries({ queryKey: ['test-users'] });
        }}
      />
    </>
  );
}

const ACTION_LABELS: Record<AdminActionRow['action'], string> = {
  sandbox_delete: 'Deleted accounts',
  sandbox_reset: 'Removed sandbox purchases',
  mark_internal: 'Marked internal',
};

const STATUS_VARIANT: Record<
  AdminActionRow['status'],
  'default' | 'secondary' | 'destructive' | 'outline'
> = {
  running: 'outline',
  completed: 'secondary',
  partial: 'outline',
  failed: 'destructive',
};

function AuditLog({ audit }: { audit: TestUsersPageData['audit'] }) {
  const columns = useMemo<ColumnDef<AdminActionRow>[]>(() => {
    if (!audit) return [];
    const now = Date.parse(audit.generatedAt);
    return [
      {
        id: 'when',
        header: 'When',
        cell: ({ row }) => (
          <Time iso={row.original.startedAt} timeZone={audit.timeZone} now={now} />
        ),
      },
      {
        id: 'what',
        header: 'What',
        cell: ({ row }) => (
          <div>
            {ACTION_LABELS[row.original.action]}
            <div className="font-mono text-xs text-muted-foreground">
              {row.original.id.slice(0, 8)}
            </div>
          </div>
        ),
      },
      { id: 'who', header: 'Who', cell: ({ row }) => row.original.actor },
      {
        id: 'users',
        header: 'Users',
        cell: ({ row }) => (
          <span className="tabular-nums">
            {row.original.succeeded} ✓{row.original.failed > 0 ? ` · ${row.original.failed} ✗` : ''}{' '}
            of {row.original.userCount}
          </span>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row }) => (
          <Badge variant={STATUS_VARIANT[row.original.status]}>{row.original.status}</Badge>
        ),
      },
    ];
  }, [audit]);

  return (
    <SectionCard
      title="Audit log"
      description="Every run, newest first. Ids and counts only."
      flush
    >
      {audit === null ? (
        <div className="px-6 pb-6">
          <EmptyState title="Not available yet">
            The admin_actions table is created by the backend migration{' '}
            <code>20261127020000_admin_sandbox_purge.sql</code>.
          </EmptyState>
        </div>
      ) : (
        <DataTable
          plain
          columns={columns}
          data={audit.rows}
          getRowId={(row) => row.id}
          emptyMessage="No runs yet."
        />
      )}
    </SectionCard>
  );
}
