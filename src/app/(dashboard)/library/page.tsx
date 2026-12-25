import type { Metadata } from 'next';

import { PageBody, PageHeader } from '@/components/admin/page-header';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AdminApiError,
  adminApiHost,
  adminApiState,
  listBeds,
  listLibrary,
  listVoices,
} from '@/lib/admin-api';
import { requireAdmin } from '@/lib/auth';
import type { AdminCollection } from '@/lib/library';
import { VENDORS, vendorOf } from '@/lib/voices';
import { musicBedOptions, type BedOption } from '@/lib/music';

import { LibraryView } from './library-view';

export const metadata: Metadata = { title: 'Library' };
export const dynamic = 'force-dynamic';

export default async function LibraryPage() {
  await requireAdmin();
  const header = (
    <PageHeader
      title="Library"
      description="Collections every user sees on their bookshelf, above their own moments. Write a script for us to voice, or upload finished audio. Publish when it has tracks; switch Free on to let free users play it too."
    />
  );

  if (!adminApiState().ok) {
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

  let collections: AdminCollection[] | null = null;
  let voices: { key: string; name: string; isDefault: boolean }[] = [];
  let beds: BedOption[] = [];
  let bedNames: Record<string, string> = {};
  let problem: string | null = null;
  try {
    // Without the music list the page still works: scripts get the default music.
    const [library, catalog, music] = await Promise.all([
      listLibrary(),
      listVoices(),
      listBeds().catch(() => ({ beds: [] })),
    ]);
    collections = library.collections;
    beds = musicBedOptions(music.beds);
    // Every track's name, on or off, so older script tracks still show theirs.
    bedNames = Object.fromEntries(music.beds.map((b) => [b.key, b.name]));
    // Each vendor has a default; the one that speaks first is the default here.
    const first = VENDORS.find((id) => catalog.vendors?.some((v) => v.id === id && v.live));
    voices = catalog.voices
      .filter((v) => v.active)
      .map((v) => ({
        key: v.key,
        name: v.name,
        isDefault: v.isDefault && vendorOf(v) === (first ?? 'elevenlabs'),
      }));
  } catch (error) {
    problem =
      error instanceof AdminApiError
        ? error.message
        : 'The backend could not be reached. Try again.';
  }

  return (
    <PageBody>
      {header}
      {collections ? (
        <LibraryView collections={collections} voices={voices} beds={beds} bedNames={bedNames} />
      ) : (
        <Alert>
          <AlertTitle>Couldn’t load the library</AlertTitle>
          <AlertDescription>
            {problem} {adminApiHost() ? `Backend: ${adminApiHost()}.` : null}
          </AlertDescription>
        </Alert>
      )}
    </PageBody>
  );
}
