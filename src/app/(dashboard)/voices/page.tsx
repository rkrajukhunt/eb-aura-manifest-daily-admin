import type { Metadata } from 'next';

import { PageBody, PageHeader } from '@/components/admin/page-header';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AdminApiError,
  adminApiBaseUrl,
  adminApiHost,
  adminApiState,
  listVoices,
} from '@/lib/admin-api';
import { requireAdmin } from '@/lib/auth';
import type { AdminVoice } from '@/lib/voices';

import { VoicesView } from './voices-view';

export const metadata: Metadata = { title: 'Voices' };
export const dynamic = 'force-dynamic';

export default async function VoicesPage() {
  await requireAdmin();
  const header = (
    <PageHeader
      title="Voices"
      description="The voices users pick from in the app. Add an ElevenLabs voice from its ID or link, turn voices on or off, or delete them. Changes reach the app in about 30 seconds."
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

  let voices: AdminVoice[] | null = null;
  let problem: string | null = null;
  try {
    voices = (await listVoices()).voices;
  } catch (error) {
    problem =
      error instanceof AdminApiError
        ? error.message
        : 'The backend could not be reached. Try again.';
  }

  return (
    <PageBody>
      {header}
      {voices ? (
        <VoicesView voices={voices} previewBase={adminApiBaseUrl()} />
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
