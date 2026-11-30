import { Badge, Card, KeyValues, Time } from '@/components/ui';
import { formatDateTime, formatNumber } from '@/lib/format';
import type { SupportCheck } from '@/lib/queries';

/**
 * The checks support runs first (#28, item 4): did her first moment and Letter
 * arrive, are the audio files really in storage, when we last notified her,
 * and what failed last. Facts only, never content.
 */

function FileState({ present }: { present: boolean | null }) {
  if (present === null) return <span className="muted">unknown (no storage access)</span>;
  return present ? <Badge tone="success">in storage</Badge> : <Badge tone="danger">missing</Badge>;
}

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
    <Card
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
                <span className="muted small">
                  · {formatNumber(support.readyMoments)} ready in total
                </span>
              </>
            ) : (
              <Badge tone="danger">none ready yet</Badge>
            ),
          },
          {
            label: 'Letter',
            value: support.letterReadyAt ? (
              formatDateTime(support.letterReadyAt, timeZone)
            ) : (
              <span className="muted">not ready</span>
            ),
          },
          {
            label: 'Latest moment audio',
            value: latest ? (
              <span className="badges">
                <span className="muted small">voice</span>
                <FileState present={latest.voice_file} />
                <span className="muted small">music mix</span>
                <FileState present={latest.music_file} />
                <span className="muted small">
                  {latest.type} · <Time iso={latest.created_at} timeZone={timeZone} now={now} />
                </span>
              </span>
            ) : null,
          },
          {
            label: 'Missing voice files',
            value:
              support.missingVoiceFiles === null ? (
                <span className="muted">unknown (no storage access)</span>
              ) : support.missingVoiceFiles > 0 ? (
                <Badge tone="danger">
                  {formatNumber(support.missingVoiceFiles)} ready moment
                  {support.missingVoiceFiles === 1 ? '' : 's'} without audio
                </Badge>
              ) : support.readyMoments > 0 ? (
                <span className="muted">none</span>
              ) : null,
          },
          {
            label: 'Last notification',
            value: support.lastNotification ? (
              <>
                {support.lastNotification.kind.replaceAll('_', ' ')}{' '}
                <span className="muted small">
                  · sent{' '}
                  <Time iso={support.lastNotification.sent_at} timeZone={timeZone} now={now} />
                  {support.lastNotification.opened_at ? ' · opened' : ' · not opened'}
                </span>
              </>
            ) : (
              <span className="muted">never sent</span>
            ),
          },
          {
            label: 'Last failure',
            value: support.lastFailure ? (
              <>
                {support.lastFailure.artifact.replaceAll('_', ' ')}{' '}
                {support.lastFailure.error ? <code>{support.lastFailure.error}</code> : null}{' '}
                <span className="muted small">
                  <Time iso={support.lastFailure.created_at} timeZone={timeZone} now={now} />
                </span>
              </>
            ) : (
              <span className="muted">none</span>
            ),
          },
        ]}
      />
    </Card>
  );
}
