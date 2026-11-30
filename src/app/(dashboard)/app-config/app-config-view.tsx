'use client';

import { useQuery } from '@tanstack/react-query';
import { Info } from 'lucide-react';

import { Time } from '@/components/admin/display';
import { EmptyState } from '@/components/admin/empty-state';
import { ListRow, ListRows, SubLine } from '@/components/admin/list-rows';
import { PageBody, PageHeader } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { SectionCard } from '@/components/admin/section-card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { PLATFORM_LABELS } from '@/lib/app-config';
import type { AppConfigPageData } from '@/lib/loaders';
import { appConfigQuery } from '@/queries/app-config';

import { SwitchesForm } from './switches-form';
import { VersionForm } from './version-form';

export function AppConfigView() {
  const query = useQuery(appConfigQuery());

  return (
    <PageBody>
      <PageHeader
        title="App versions & switches"
        description="Force or suggest an app update, per store, and turn things off without a release. Apps read this on launch and whenever they come back to the foreground."
      />
      {query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : !query.data ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-96" />
          <Skeleton className="h-96" />
        </div>
      ) : (
        <>
          <Versions configs={query.data.configs} />
          <Switches switches={query.data.switches} />
        </>
      )}
    </PageBody>
  );
}

function Versions({ configs }: { configs: AppConfigPageData['configs'] }) {
  if (!configs) {
    return (
      <SectionCard title="App versions">
        <EmptyState title="The app_config table isn’t on this database yet">
          It is created by the migration <code>20261113000000_app_config.sql</code>, which runs on
          the next backend deploy. Reload this page after that.
        </EmptyState>
      </SectionCard>
    );
  }
  const now = Date.parse(configs.generatedAt);

  return (
    <section className="grid gap-4">
      <Alert>
        <Info aria-hidden />
        <AlertTitle>How the two versions work</AlertTitle>
        <AlertDescription>
          <ul className="list-disc space-y-1 pl-4">
            <li>
              <strong className="text-foreground">Minimum version:</strong> any build below it shows
              a full-screen “Update now” and can’t be used until it is updated. Raise it only when
              old builds must stop working.
            </li>
            <li>
              <strong className="text-foreground">Latest version:</strong> builds below it get a
              sheet suggesting the update. “Later” hides it for 3 days.
            </li>
            <li>
              Changes reach the apps within about a minute (the backend caches for 60 seconds). Only
              builds that include the update gate react: 1.0.5 and earlier don’t.
            </li>
          </ul>
        </AlertDescription>
      </Alert>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {configs.rows.map((row) => (
          <SectionCard
            key={row.platform}
            title={PLATFORM_LABELS[row.platform]}
            description={
              <>
                Blocks below <span className="font-mono">{row.minVersion}</span> · suggests below{' '}
                <span className="font-mono">{row.latestVersion}</span> · changed{' '}
                <Time iso={row.updatedAt} timeZone={configs.timeZone} now={now} />
              </>
            }
            action={row.message ? <Badge variant="secondary">Custom message</Badge> : undefined}
          >
            {/* A new revision (after a save) remounts the form with the saved values. */}
            <VersionForm key={row.revision} row={row} />
          </SectionCard>
        ))}
      </div>
    </section>
  );
}

function Switches({ switches }: { switches: AppConfigPageData['switches'] }) {
  if (!switches) {
    return (
      <SectionCard title="Switches">
        <EmptyState title="The app_switches table isn’t on this database yet">
          It is created by the migration <code>20261130010000_app_switches.sql</code>, which runs on
          the next backend deploy.
        </EmptyState>
      </SectionCard>
    );
  }
  const now = Date.parse(switches.generatedAt);
  const somethingOff = switches.row.maintenanceEnabled || switches.row.generationPaused;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <SectionCard
        title="Kill switches"
        description={
          <>
            Turn things off without an app release. Reaches the apps and the backend within about a
            minute
            {switches.row.updatedBy ? (
              <>
                {' '}
                · last changed by {switches.row.updatedBy}{' '}
                <Time iso={switches.row.updatedAt} timeZone={switches.timeZone} now={now} />
              </>
            ) : null}
          </>
        }
        action={
          somethingOff ? <Badge variant="destructive">Something is switched off</Badge> : undefined
        }
      >
        <SwitchesForm key={switches.row.revision} row={switches.row} />
      </SectionCard>
      <SectionCard title="Change log" description="Every save, newest first (last 10)" flush>
        {switches.changes.length === 0 ? (
          <p className="px-6 pb-6 text-sm text-muted-foreground">No changes yet.</p>
        ) : (
          <ListRows>
            {switches.changes.map((change) => (
              <ListRow
                key={change.id}
                top
                meta={<Time iso={change.changedAt} timeZone={switches.timeZone} now={now} />}
              >
                {change.changes.length > 0 ? change.changes.join(' · ') : 'Saved, no change'}
                <SubLine>{change.changedBy ?? 'unknown'}</SubLine>
              </ListRow>
            ))}
          </ListRows>
        )}
      </SectionCard>
    </div>
  );
}
