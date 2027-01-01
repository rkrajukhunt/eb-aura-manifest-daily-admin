import { Badge } from '@/components/ui/badge';
import { TICKET_STATUS_LABELS, type TicketStatus } from '@/lib/support';

const VARIANTS = {
  open: 'default',
  in_progress: 'secondary',
  answered: 'outline',
  closed: 'outline',
} as const satisfies Record<TicketStatus, string>;

export function StatusBadge({ status }: { status: TicketStatus }) {
  return <Badge variant={VARIANTS[status]}>{TICKET_STATUS_LABELS[status]}</Badge>;
}

const PLATFORM_LABELS: Record<string, string> = { ios: 'iOS', android: 'Android' };

export function PlatformBadges({
  platform,
  version,
}: {
  platform: string | null;
  version: string | null;
}) {
  return (
    <>
      {platform ? <Badge variant="outline">{PLATFORM_LABELS[platform] ?? platform}</Badge> : null}
      {version ? <Badge variant="outline">v{version}</Badge> : null}
    </>
  );
}
