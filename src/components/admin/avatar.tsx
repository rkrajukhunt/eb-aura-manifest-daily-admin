import { initials } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Initials in a circle; never a photo. */
export function Avatar({
  name,
  email,
  className,
}: {
  name: string | null;
  email: string | null;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground',
        className,
      )}
    >
      {initials(name, email)}
    </span>
  );
}
