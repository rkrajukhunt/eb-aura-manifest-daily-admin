import { KeyValues, Time } from '@/components/admin/display';
import { SectionCard } from '@/components/admin/section-card';
import { Badge } from '@/components/ui/badge';
import { formatDateTime, formatNumber } from '@/lib/format';
import type { SupportCheck } from '@/lib/queries';

/**
 * The checks support runs first (#28, item 4): did her first moment and Letter
 * arrive, are the audio files really in storage, when we last notified her,
 * and what failed last. Facts only, never content.
 */

function FileState({ present }: { present: boolean | null }) {
  if (present === null)
    return <span className="text-muted-foreground">unknown (no storage access)</span>;
  return present ? (
    <Badge variant="secondary">in storage</Badge>
  ) : (
    <Badge variant="destructive">missing</Badge>
  );
}

const muted = 'text-xs text-muted-foreground';

export function SupportCard({
  support,
  timeZone,
  now,
}: {
  support: SupportCheck;
  timeZone: string;
  now: number;
}) {
  const { latest } = support;
  return (
    <SectionCard
      title="Support check"
      description="First moment, Letter, audio files, last notification and last failure"
    >
      <KeyValues
        items={[
          {
            label: 'First moment',
            value: support.firstReadyAt ? (
              <>
                {formatDateTime(support.firstReadyAt, timeZone)}{' '}
                <span className={muted}>· {formatNumber(support.readyMoments)} ready in total</span>
              </>
            ) : (
              <Badge variant="destructive">none ready yet</Badge>
            ),
          },
          {
            label: 'Letter',
            value: support.letterReadyAt ? (
              formatDateTime(support.letterReadyAt, timeZone)
            ) : (
              <span className="text-muted-foreground">not ready</span>
            ),
          },
          {
            label: 'Latest moment audio',
            value: latest ? (
              <span className="flex flex-wrap items-center gap-1.5">
                <span className={muted}>voice</span>
                <FileState present={latest.voice_file} />
                <span className={muted}>music mix</span>
                <FileState present={latest.music_file} />
                <span className={muted}>
                  {latest.type} · <Time iso={latest.created_at} timeZone={timeZone} now={now} />
                </span>
              </span>
            ) : null,
          },
          {
            label: 'Missing voice files',
            value:
              support.missingVoiceFiles === null ? (
                <span className="text-muted-foreground">unknown (no storage access)</span>
              ) : support.missingVoiceFiles > 0 ? (
                <Badge variant="destructive">
                  {formatNumber(support.missingVoiceFiles)} ready moment
                  {support.missingVoiceFiles === 1 ? '' : 's'} without audio
                </Badge>
              ) : support.readyMoments > 0 ? (
                <span className="text-muted-foreground">none</span>
              ) : null,
          },
          {
            label: 'Last notification',
            value: support.lastNotification ? (
              <>
                {support.lastNotification.kind.replaceAll('_', ' ')}{' '}
                <span className={muted}>
                  · sent{' '}
                  <Time iso={support.lastNotification.sent_at} timeZone={timeZone} now={now} />
                  {support.lastNotification.opened_at ? ' · opened' : ' · not opened'}
                </span>
              </>
            ) : (
              <span className="text-muted-foreground">never sent</span>
            ),
          },
          {
            label: 'Last failure',
            value: support.lastFailure ? (
              <>
                {support.lastFailure.artifact.replaceAll('_', ' ')}{' '}
                {support.lastFailure.error ? (
                  <code className="rounded bg-muted px-1 font-mono text-xs">
                    {support.lastFailure.error}
                  </code>
                ) : null}{' '}
                <span className={muted}>
                  <Time iso={support.lastFailure.created_at} timeZone={timeZone} now={now} />
                </span>
              </>
            ) : (
              <span className="text-muted-foreground">none</span>
            ),
          },
        ]}
      />
    </SectionCard>
  );
}
