import type { Metadata } from 'next';

import { PageBody, PageHeader } from '@/components/admin/page-header';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  AdminApiError,
  adminApiBaseUrl,
  adminApiHost,
  adminApiState,
  listVoices,
} from '@/lib/admin-api';
import { requireAdmin } from '@/lib/auth';
import { VENDORS, vendorOf } from '@/lib/voices';

import { VendorCard } from './vendor-card';
import { VoicesView } from './voices-view';

export const metadata: Metadata = { title: 'Voices' };
export const dynamic = 'force-dynamic';

export default async function VoicesPage() {
  await requireAdmin();
  const header = (
    <PageHeader
      title="Voices"
      description="The voices users pick from in the app. Inworld and ElevenLabs each have their own switch, voices and default. Voice changes reach the app in about 30 seconds."
    />
  );

  const state = adminApiState();
  if (!state.ok) {
    return (
      <PageBody>
        {header}
        <Alert>
          <AlertTitle>The backend admin API isn’t set up</AlertTitle>
          <AlertDescription>
            Set ADMIN_API_URL and ADMIN_API_SECRET for this dashboard (the same setup as Test
            users).
          </AlertDescription>
        </Alert>
      </PageBody>
    );
  }

  let list: Awaited<ReturnType<typeof listVoices>> | null = null;
  let problem: string | null = null;
  try {
    list = await listVoices();
  } catch (error) {
    problem =
      error instanceof AdminApiError
        ? error.message
        : 'The backend could not be reached. Try again.';
  }

  return (
    <PageBody>
      {header}
      {list?.vendors ? (
        <Tabs defaultValue={VENDORS[0]} className="gap-4">
          <TabsList>
            {list.vendors.map((vendor) => (
              <TabsTrigger key={vendor.id} value={vendor.id} className="px-4">
                {vendor.name}
              </TabsTrigger>
            ))}
          </TabsList>
          {list.vendors.map((vendor) => {
            const voices = list.voices.filter((v) => vendorOf(v) === vendor.id);
            return (
              <TabsContent key={vendor.id} value={vendor.id} className="grid gap-4">
                <VendorCard
                  vendor={vendor}
                  vendors={list.vendors!}
                  defaultVoice={voices.find((v) => v.isDefault) ?? null}
                />
                <VoicesView vendor={vendor.id} voices={voices} previewBase={adminApiBaseUrl()} />
              </TabsContent>
            );
          })}
        </Tabs>
      ) : list ? (
        // A backend from before 2026-12-25: every voice is ElevenLabs'.
        <VoicesView vendor="elevenlabs" voices={list.voices} previewBase={adminApiBaseUrl()} />
      ) : (
        <Alert>
          <AlertTitle>Couldn’t load the voices</AlertTitle>
          <AlertDescription>
            {problem} {adminApiHost() ? `Backend: ${adminApiHost()}.` : null}
          </AlertDescription>
        </Alert>
      )}
    </PageBody>
  );
}
