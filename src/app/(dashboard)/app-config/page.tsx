import type { Metadata } from 'next';

import { Badge, Card, PageHeader, Time } from '@/components/ui';
import { PLATFORM_LABELS } from '@/lib/app-config';
import { requireAdmin } from '@/lib/auth';
import { getAppConfigs } from '@/lib/queries';

import { AppConfigForm } from './app-config-form';

export const metadata: Metadata = { title: 'App versions' };

export default async function AppConfigPage() {
  await requireAdmin();
  const configs = await getAppConfigs();

  if (!configs) {
    return (
      <>
        <PageHeader title="App versions" />
        <div className="notice notice-warn" role="alert">
          <strong>The app_config table isn’t on this database yet.</strong>
          <p>
            It is created by the migration <code>20261113000000_app_config.sql</code>, which runs on
            the next backend deploy. Reload this page after that.
          </p>
        </div>
      </>
    );
  }

  const now = Date.parse(configs.generatedAt);

  return (
    <>
      <PageHeader
        title="App versions"
        subtitle="Force or suggest an app update, per store. Apps read this on launch and whenever they come back to the foreground."
      />

      <div className="notice config-explainer">
        <ul>
          <li>
            <strong>Minimum version:</strong> any build below it shows a full-screen “Update now”
            and can’t be used until it is updated. Raise it only when old builds must stop working.
          </li>
          <li>
            <strong>Latest version:</strong> builds below it get a sheet suggesting the update.
            “Later” hides it for 3 days.
          </li>
          <li>
            Changes reach the apps within about a minute (the backend caches for 60 seconds). Only
            builds that include the update gate react — 1.0.5 and earlier don’t.
          </li>
        </ul>
      </div>

      <div className="grid grid-2">
        {configs.rows.map((row) => (
          <Card
            key={row.platform}
            title={PLATFORM_LABELS[row.platform]}
            description={
              <>
                Blocks below <span className="mono">{row.minVersion}</span> · suggests below{' '}
                <span className="mono">{row.latestVersion}</span> · changed{' '}
                <Time iso={row.updatedAt} timeZone={configs.timeZone} now={now} />
              </>
            }
            action={row.message ? <Badge tone="ember">Custom message</Badge> : undefined}
          >
            <AppConfigForm row={row} />
          </Card>
        ))}
      </div>
    </>
  );
}
