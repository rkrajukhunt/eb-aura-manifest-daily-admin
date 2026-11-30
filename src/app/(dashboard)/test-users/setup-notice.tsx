import { AlertTriangle } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { SETUP_STEPS, setupGuide, type SetupProblem } from '@/lib/test-users';
import { cn } from '@/lib/utils';

/**
 * Why the list can't load, and the setup checklist with the step to do now
 * highlighted, so whoever opens the page sees exactly what's left.
 */
export function SetupNotice({
  problem,
  detail,
  problems,
  host,
}: {
  problem: SetupProblem;
  detail: string | null;
  problems: string[];
  host: string | null;
}) {
  const guide = setupGuide(problem);
  const currentIndex = SETUP_STEPS.findIndex((step) => step.id === guide.current);
  return (
    <Alert>
      <AlertTriangle aria-hidden />
      <AlertTitle>{guide.title}</AlertTitle>
      <AlertDescription className="gap-3">
        <p>
          {guide.summary}
          {host ? (
            <>
              {' '}
              Backend: <code className="font-mono text-foreground">{host}</code>.
            </>
          ) : null}
        </p>
        {problems.length > 0 ? (
          <ul className="list-disc pl-4 font-mono text-xs">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        ) : null}
        {detail && guide.current === null ? <p>{detail}</p> : null}
        {guide.current ? (
          <>
            <ol className="grid w-full gap-2">
              {SETUP_STEPS.map((step, i) => (
                <li
                  key={step.id}
                  aria-current={i === currentIndex ? 'step' : undefined}
                  className={cn(
                    'grid gap-1 rounded-md border p-3',
                    i === currentIndex && 'border-foreground/40 bg-muted/60',
                  )}
                >
                  <span className="flex flex-wrap items-center gap-2 font-medium text-foreground">
                    Step {i + 1}: {step.title}
                    {i === currentIndex ? <Badge>Do this now</Badge> : null}
                  </span>
                  <span className="text-xs">{step.detail}</span>
                </li>
              ))}
            </ol>
            <p className="text-xs">Full guide: apps/admin/README.md → “Test users”.</p>
          </>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}
