import type { ReactNode } from 'react';

/** Title row of a page: title, one line of context, and actions on the right. */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** The padded column every migrated page renders in. */
export function PageBody({ children }: { children: ReactNode }) {
  return (
    <div data-slot="page" className="flex min-w-0 flex-1 flex-col gap-6 p-4 md:p-6 lg:p-8">
      {children}
    </div>
  );
}
