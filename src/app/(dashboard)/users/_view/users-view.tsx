'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef, RowSelectionState, SortingState, Updater } from '@tanstack/react-table';
import { Mail, MailCheck, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { ActionLabel, PlanBadge, Time, UserCell } from '@/components/admin/display';
import { FilterBar, FilterSelect, QuickFilters, SearchInput } from '@/components/admin/filters';
import { SendMessageButton } from '@/components/admin/message-dialog';
import { PageBody, PageHeader } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { DataTableColumnHeader } from '@/components/data-table/column-header';
import { DataTable } from '@/components/data-table/data-table';
import { DataTablePagination } from '@/components/data-table/pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { unlessDefault, useListParams } from '@/hooks/use-list-params';
import { useMailedUsers } from '@/hooks/use-mailed-users';
import { appVersionLabel, DEVICE_PLATFORMS, PLATFORM_LABELS, platformLabel } from '@/lib/devices';
import { formatDate, formatNumber } from '@/lib/format';
import { COUNTRY_CODES, countryFlag, countryName, installLocation } from '@/lib/location';
import {
  ACTIVE_WINDOW_LABELS,
  ACTIVE_WINDOWS,
  DEFAULT_USER_SORT,
  parseUserListParams,
  USER_SORT_LABELS,
  USER_SORTS,
  type UserListParams,
  type UserSort,
} from '@/lib/params';
import { PLAN_LABELS, PLAN_STATUSES } from '@/lib/plan';
import { USER_SOURCE_LABELS, USER_SOURCES, userSource } from '@/lib/user-source';
import type { UserList } from '@/lib/queries';
import { MAX_MESSAGE_USERS } from '@/lib/messages';
import { cn } from '@/lib/utils';
import { usersQuery } from '@/queries/users';

import { matchingUserIdsAction } from '../../notifications/actions';

const KEYS = [
  'q',
  'active',
  'plan',
  'onboarding',
  'platform',
  'below',
  'country',
  'from',
  'sort',
  'page',
] as const;
type Key = (typeof KEYS)[number];
type Row = UserList['rows'][number];

const PROVIDER_LABELS: Record<string, string> = {
  google: 'Google',
  apple: 'Apple',
  email: 'Email',
  anonymous: 'Anonymous',
};

const FILTER_KEYS = [
  'active',
  'plan',
  'onboarding',
  'platform',
  'below',
  'country',
  'from',
] as const;

/** Every country a timezone maps to, by name. */
const COUNTRY_OPTIONS = COUNTRY_CODES.map((code) => ({
  value: code,
  label: `${countryFlag(code)} ${countryName(code)}`,
  name: countryName(code),
}))
  .sort((a, b) => a.name.localeCompare(b.name))
  .map(({ value, label }) => ({ value, label }));

const QUICK_FILTERS: { label: string; changes: Partial<Record<Key, string | null>> }[] = [
  { label: 'Everyone', changes: Object.fromEntries(FILTER_KEYS.map((k) => [k, null])) },
  { label: 'Active · 24h', changes: { active: '24h' } },
  { label: 'Active · 7d', changes: { active: '7d' } },
  { label: 'Inactive 30d+', changes: { active: 'dormant' } },
  { label: 'Premium', changes: { plan: 'premium' } },
  { label: 'Trial', changes: { plan: 'trial' } },
  { label: 'Onboarding incomplete', changes: { onboarding: 'incomplete' } },
  { label: 'iOS', changes: { platform: 'ios' } },
  { label: 'Android', changes: { platform: 'android' } },
  { label: 'Facebook', changes: { from: 'facebook' } },
  { label: 'Instagram', changes: { from: 'instagram' } },
  { label: 'TikTok', changes: { from: 'tiktok' } },
  { label: 'YouTube', changes: { from: 'youtube' } },
  { label: 'Friend', changes: { from: 'friend' } },
  { label: 'India', changes: { country: 'IN' } },
];

/** Which header shows the current SQL sort, and the sort each header click asks for. */
const SORT_COLUMN: Record<UserSort, { id: string; desc: boolean }> = {
  last_active: { id: 'last_active', desc: true },
  newest: { id: 'created_at', desc: true },
  oldest: { id: 'created_at', desc: false },
  name: { id: 'user', desc: false },
  app_version: { id: 'device', desc: false },
};

function sortFor(id: string, desc: boolean): UserSort {
  if (id === 'created_at') return desc ? 'newest' : 'oldest';
  if (id === 'user') return 'name';
  if (id === 'device') return 'app_version';
  return 'last_active';
}

function isFiltered(params: UserListParams): boolean {
  return Boolean(
    params.q ||
    params.active !== 'all' ||
    params.plan !== 'all' ||
    params.onboarding !== 'all' ||
    params.platform !== 'all' ||
    params.country !== 'all' ||
    params.from !== 'all' ||
    params.appBelow,
  );
}

export function UsersView() {
  const { params, raw, update } = useListParams(KEYS, parseUserListParams);
  const query = useQuery(usersQuery(params));
  const list = query.data;
  const filtered = isFiltered(params);
  // Ticked people, kept while paging and filtering.
  const [selection, setSelection] = useState<RowSelectionState>({});

  const sorting: SortingState = [SORT_COLUMN[params.sort]];
  const onSortingChange = (updater: Updater<SortingState>) => {
    const next = typeof updater === 'function' ? updater(sorting) : updater;
    const first = next[0];
    // Every column sorts one way only (SQL has one order per sort), except sign-up date.
    const sort = first ? sortFor(first.id, first.desc) : DEFAULT_USER_SORT;
    update({ sort: unlessDefault(sort, DEFAULT_USER_SORT) });
  };

  return (
    <PageBody>
      <PageHeader
        title="Users"
        description={
          list
            ? filtered
              ? `${formatNumber(list.total)} matching`
              : `${formatNumber(list.total)} accounts · sorted by ${USER_SORT_LABELS[params.sort].toLowerCase()}`
            : 'Everyone with an account'
        }
      />

      <div className="grid gap-3">
        <QuickFilters
          items={QUICK_FILTERS}
          isActive={(item) =>
            item.label === 'Everyone'
              ? FILTER_KEYS.every((key) => !raw[key])
              : Object.entries(item.changes).every(([key, value]) => raw[key as Key] === value)
          }
          onSelect={(item) => update(item.changes)}
        />
        <FilterBar>
          <SearchInput
            value={params.q}
            onChange={(q) => update({ q })}
            placeholder="Name, email or user id"
          />
          <FilterSelect
            label="Activity"
            value={params.active}
            options={ACTIVE_WINDOWS.map((value) => ({
              value,
              label: ACTIVE_WINDOW_LABELS[value],
            }))}
            onChange={(value) => update({ active: unlessDefault(value, 'all') })}
          />
          <FilterSelect
            label="Plan"
            value={params.plan}
            options={[
              { value: 'all' as const, label: 'All plans' },
              ...PLAN_STATUSES.map((plan) => ({ value: plan, label: PLAN_LABELS[plan] })),
            ]}
            onChange={(value) => update({ plan: unlessDefault(value, 'all') })}
          />
          <FilterSelect
            label="Onboarding"
            value={params.onboarding}
            options={[
              { value: 'all' as const, label: 'Any' },
              { value: 'complete' as const, label: 'Finished' },
              { value: 'incomplete' as const, label: 'Not finished' },
            ]}
            onChange={(value) => update({ onboarding: unlessDefault(value, 'all') })}
          />
          <FilterSelect
            label="Platform"
            value={params.platform}
            options={[
              { value: 'all' as const, label: 'Any' },
              ...DEVICE_PLATFORMS.map((platform) => ({
                value: platform,
                label: PLATFORM_LABELS[platform],
              })),
              { value: 'none' as const, label: 'No device info yet' },
            ]}
            onChange={(value) => update({ platform: unlessDefault(value, 'all') })}
          />
          <FilterSelect
            label="Source"
            value={params.from}
            options={[
              { value: 'all' as const, label: 'Any source' },
              ...USER_SOURCES.map((key) => ({ value: key, label: USER_SOURCE_LABELS[key] })),
              { value: 'none' as const, label: 'Unknown' },
            ]}
            onChange={(value) => update({ from: unlessDefault(value, 'all') })}
          />
          <FilterSelect
            label="Country"
            value={params.country}
            options={[
              { value: 'all', label: 'Any country' },
              ...COUNTRY_OPTIONS,
              { value: 'none', label: 'Unknown' },
            ]}
            onChange={(value) => update({ country: unlessDefault(value, 'all') })}
          />
          <AppBelowInput value={params.appBelow} onChange={(below) => update({ below })} />
          <FilterSelect
            label="Sort"
            value={params.sort}
            options={USER_SORTS.map((sort) => ({ value: sort, label: USER_SORT_LABELS[sort] }))}
            onChange={(value) => update({ sort: unlessDefault(value, DEFAULT_USER_SORT) })}
          />
          {filtered ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                update({ q: null, ...Object.fromEntries(FILTER_KEYS.map((k) => [k, null])) })
              }
            >
              <X />
              Reset
            </Button>
          ) : null}
        </FilterBar>
      </div>

      {list ? (
        <SelectionBar
          selection={selection}
          setSelection={setSelection}
          params={params}
          total={list.total}
          filtered={filtered}
        />
      ) : null}

      {list ? (
        <div className="grid gap-3" aria-busy={query.isFetching}>
          <DataTable
            columns={columns(list)}
            data={list.rows}
            getRowId={(row) => row.id}
            manualSorting
            enableRowSelection
            rowSelection={selection}
            onRowSelectionChange={setSelection}
            sorting={sorting}
            onSortingChange={onSortingChange}
            caption="Users"
            className={query.isPlaceholderData ? 'opacity-60 transition-opacity' : ''}
            emptyMessage={
              list.total > 0
                ? 'This page is past the end of the list.'
                : 'No users match these filters. Try a wider activity window or clear the search.'
            }
          />
          <DataTablePagination page={params.page} pageSize={list.pageSize} total={list.total} />
        </div>
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <Card className="gap-2 p-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </Card>
      )}
    </PageBody>
  );
}

/** Who is ticked, and what can be done with them. */
function SelectionBar({
  selection,
  setSelection,
  params,
  total,
  filtered,
}: {
  selection: RowSelectionState;
  setSelection: (next: RowSelectionState) => void;
  params: UserListParams;
  total: number;
  filtered: boolean;
}) {
  const [loading, setLoading] = useState(false);
  const ids = Object.keys(selection).filter((id) => selection[id]);
  if (ids.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">Tick people to send them a notification.</p>
    );
  }

  const selectAll = async () => {
    setLoading(true);
    try {
      const result = await matchingUserIdsAction(params);
      if (result.ok) setSelection(Object.fromEntries(result.value.map((id) => [id, true])));
      else toast.error(result.message);
    } catch {
      toast.error('The request didn’t reach the server. Try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm">
      <span className="font-medium" role="status">
        {formatNumber(ids.length)} selected
      </span>
      <Button variant="ghost" size="sm" disabled={loading} onClick={() => void selectAll()}>
        {loading ? 'Selecting…' : `Select all ${formatNumber(total)}${filtered ? ' matching' : ''}`}
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setSelection({})}>
        Clear
      </Button>
      <div className="ml-auto">
        {ids.length > MAX_MESSAGE_USERS ? (
          <span className="text-muted-foreground">
            Select up to {formatNumber(MAX_MESSAGE_USERS)} people.
          </span>
        ) : (
          <SendMessageButton
            label="Send message"
            audience={{
              kind: 'users',
              ids,
              label: `${formatNumber(ids.length)} selected ${ids.length === 1 ? 'person' : 'people'}`,
            }}
          />
        )}
      </div>
    </div>
  );
}

/**
 * An envelope to click once you've emailed her; remembered in this browser
 * (use-mailed-users.ts). An icon, not a tick box: the row's only tick box
 * chooses who gets a notification.
 */
function MailedCell({ userId, who, timeZone }: { userId: string; who: string; timeZone: string }) {
  const { mailed, setMailed } = useMailedUsers();
  const at = mailed[userId] ?? null;
  const Icon = at ? MailCheck : Mail;
  return (
    <button
      type="button"
      aria-pressed={Boolean(at)}
      aria-label={`Emailed ${who}`}
      title={
        at
          ? `You emailed them on ${formatDate(at, timeZone)}. Click to undo.`
          : 'Click to mark as emailed. This sends nothing.'
      }
      onClick={() => setMailed(userId, !at)}
      className={cn(
        'relative flex cursor-pointer rounded-sm outline-none after:absolute after:-inset-2 focus-visible:ring-2 focus-visible:ring-ring',
        at ? 'text-foreground' : 'text-muted-foreground/40 hover:text-foreground',
      )}
    >
      <Icon className="size-4" aria-hidden />
    </button>
  );
}

/** "App below" takes a version like 1.0.5; applied on Enter or when the field loses focus. */
function AppBelowInput({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const [draft, setDraft] = useState(value ?? '');
  const [synced, setSynced] = useState(value);
  // Follow outside changes (back button, Reset) without an effect.
  if (value !== synced) {
    setSynced(value);
    setDraft(value ?? '');
  }
  const apply = () => {
    const next = draft.trim() || null;
    if (next !== value) onChange(next);
  };
  return (
    <Input
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={apply}
      onKeyDown={(event) => {
        if (event.key === 'Enter') apply();
      }}
      placeholder="App below, e.g. 1.0.5"
      aria-label="Only users whose app version is below"
      inputMode="decimal"
      autoComplete="off"
      className="h-8 w-44"
    />
  );
}

function columns(list: UserList): ColumnDef<Row>[] {
  const now = Date.parse(list.generatedAt);
  return [
    {
      id: 'select',
      enableSorting: false,
      header: ({ table }) => (
        <Checkbox
          aria-label="Select everyone on this page"
          checked={
            table.getIsAllRowsSelected()
              ? true
              : table.getRowModel().rows.some((row) => row.getIsSelected())
                ? 'indeterminate'
                : false
          }
          onCheckedChange={(value) => table.toggleAllRowsSelected(value === true)}
        />
      ),
      cell: ({ row }) => (
        <Checkbox
          aria-label={`Select ${row.original.name?.trim() || row.original.email || 'this user'}`}
          checked={row.getIsSelected()}
          onCheckedChange={(value) => row.toggleSelected(value === true)}
        />
      ),
      meta: { className: 'w-8' },
    },
    {
      id: 'mailed',
      header: () => (
        <span title="Emailed">
          <Mail className="size-3.5" aria-label="Emailed" />
        </span>
      ),
      enableSorting: false,
      cell: ({ row }) => (
        <MailedCell
          userId={row.original.id}
          who={row.original.name?.trim() || row.original.email || 'this user'}
          timeZone={list.timeZone}
        />
      ),
      meta: { className: 'w-8 border-r' },
    },
    {
      id: 'user',
      accessorFn: (row) => row.name ?? '',
      header: ({ column }) => <DataTableColumnHeader column={column} title="User" />,
      cell: ({ row }) => (
        <UserCell
          id={row.original.id}
          name={row.original.name}
          email={row.original.email}
          anonymous={row.original.is_anonymous}
        />
      ),
      meta: { className: 'min-w-56' },
    },
    {
      id: 'last_active',
      accessorFn: (row) => row.last_active_at ?? '',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Last active" />,
      cell: ({ row }) => (
        <Time iso={row.original.last_active_at} timeZone={list.timeZone} now={now} />
      ),
      meta: { className: 'whitespace-nowrap' },
    },
    {
      id: 'last_action',
      header: 'Last action',
      enableSorting: false,
      cell: ({ row }) =>
        row.original.last_action ? (
          <ActionLabel action={row.original.last_action} detail={row.original.last_action_detail} />
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      id: 'plan',
      header: 'Plan',
      enableSorting: false,
      cell: ({ row }) => {
        const user = row.original;
        return (
          <span className="flex items-center gap-1">
            <PlanBadge plan={user.plan} />
            {user.will_renew === false && (user.plan === 'premium' || user.plan === 'trial') ? (
              <Badge variant="destructive" title="Auto-renew is off">
                ends
              </Badge>
            ) : null}
          </span>
        );
      },
    },
    {
      id: 'onboarding',
      header: 'Onboarding',
      enableSorting: false,
      cell: ({ row }) =>
        row.original.onboarding_completed_at ? (
          <Badge variant="secondary">Done</Badge>
        ) : (
          <Badge variant="outline">In progress</Badge>
        ),
    },
    {
      id: 'device',
      accessorFn: (row) => row.app_version ?? '',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Device" />,
      cell: ({ row }) =>
        row.original.device_platform ? (
          <span title={row.original.device_model ?? undefined} className="grid leading-tight">
            {platformLabel(row.original.device_platform)}
            <span className="text-xs text-muted-foreground">
              {appVersionLabel(row.original.app_version, row.original.app_build)}
            </span>
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
      meta: { className: 'whitespace-nowrap' },
    },
    {
      id: 'user_source',
      header: 'Source',
      enableSorting: false,
      cell: ({ row }) => {
        const user = row.original;
        const source = userSource(user.install_app);
        if (!source) {
          return (
            <span
              className="text-muted-foreground"
              title={
                user.device_platform === 'ios'
                  ? 'iOS: the App Store passes no link on to the app, so iOS users can’t be told apart. See “Download links” on the Overview for iOS taps per source.'
                  : 'No install referrer: installed before this was recorded, or “Share usage data” is off'
              }
            >
              Unknown
            </span>
          );
        }
        return (
          <span className="grid leading-tight">
            <span className="font-medium">{USER_SOURCE_LABELS[source]}</span>
            {user.install_detail ? (
              <span className="max-w-48 truncate text-xs text-muted-foreground">
                {user.install_detail}
              </span>
            ) : null}
          </span>
        );
      },
      meta: { className: 'whitespace-nowrap' },
    },
    {
      id: 'location',
      header: 'Location',
      enableSorting: false,
      cell: ({ row }) => {
        const loc = installLocation(row.original.install_timezone);
        if (!loc.country) {
          return (
            <span className="text-muted-foreground" title="No device timezone recorded">
              {loc.timezone ?? '—'}
            </span>
          );
        }
        return (
          <span
            className="grid leading-tight"
            title={`Device timezone at install: ${loc.timezone}`}
          >
            <span className="font-medium">
              {countryFlag(loc.country)} {loc.countryName}
            </span>
            {loc.city ? (
              <span className="text-xs text-muted-foreground">{loc.city} time</span>
            ) : null}
          </span>
        );
      },
      meta: { className: 'whitespace-nowrap' },
    },
    {
      id: 'created_at',
      accessorFn: (row) => row.created_at,
      header: ({ column }) => <DataTableColumnHeader column={column} title="Signed up" />,
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          {formatDate(row.original.created_at, list.timeZone)}
        </span>
      ),
      meta: { className: 'whitespace-nowrap' },
    },
    {
      id: 'provider',
      header: 'Sign-in',
      enableSorting: false,
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          {row.original.is_anonymous
            ? 'Anonymous'
            : (PROVIDER_LABELS[row.original.provider ?? ''] ?? row.original.provider ?? '—')}
        </span>
      ),
      meta: { className: 'whitespace-nowrap' },
    },
  ];
}
