import type { Metadata } from 'next';

import { PageBody, PageHeader } from '@/components/admin/page-header';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AdminApiError,
  adminApiBaseUrl,
  adminApiHost,
  adminApiState,
  getAmbientMusic,
  listBeds,
  type AmbientMusicLevel,
} from '@/lib/admin-api';
import { requireAdmin } from '@/lib/auth';
import type { AdminBed } from '@/lib/music';

import { MusicLevel } from './music-level';
import { MusicView } from './music-view';

export const metadata: Metadata = { title: 'Music' };
export const dynamic = 'force-dynamic';

export default async function MusicPage() {
  await requireAdmin();
  const header = (
    <PageHeader
      title="Music"
      description="The background music under spoken moments. Turn tracks on or off and choose when each one plays. New moments pick up changes in about 30 seconds; moments already made keep their music."
    />
  );

  if (!adminApiState().ok) {
    return (
      <PageBody>
        {header}
        <Alert>
          <AlertTitle>The backend admin API isn’t set up</AlertTitle>
          <AlertDescription>
            Set ADMIN_API_URL and ADMIN_API_SECRET for this dashboard (the same setup as Voices and
            Test users).
          </AlertDescription>
        </Alert>
      </PageBody>
    );
  }

  let beds: AdminBed[] | null = null;
  let level: AmbientMusicLevel | null = null;
  let problem: string | null = null;
  try {
    // The level is newer than the track list: an older backend has no
    // endpoint for it, and the tracks still show.
    [beds, level] = await Promise.all([
      listBeds().then((r) => r.beds),
      getAmbientMusic().catch(() => null),
    ]);
  } catch (error) {
    problem =
      error instanceof AdminApiError
        ? error.message
        : 'The backend could not be reached. Try again.';
  }

  return (
    <PageBody>
      {header}
      {level ? <MusicLevel level={level} /> : null}
      {beds ? (
        <MusicView beds={beds} audioBase={adminApiBaseUrl()} />
      ) : (
        <Alert>
          <AlertTitle>Couldn’t load the music</AlertTitle>
          <AlertDescription>
            {problem} {adminApiHost() ? `Backend: ${adminApiHost()}.` : null}
          </AlertDescription>
        </Alert>
      )}
    </PageBody>
  );
}
