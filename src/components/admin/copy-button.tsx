'use client';

import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * Copies a value (an id, an email) to the clipboard and says so for a moment.
 * `iconOnly` fits it inside a table cell; the label then becomes its tooltip.
 */
export function CopyButton({
  value,
  label = 'Copy',
  iconOnly = false,
  className,
}: {
  value: string;
  label?: string;
  iconOnly?: boolean;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(id);
  }, [copied]);

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={cn(
        'text-xs text-muted-foreground',
        iconOnly ? 'size-5 p-0' : 'h-6 gap-1 px-1.5',
        className,
      )}
      title={copied ? 'Copied' : label}
      aria-label={copied ? 'Copied' : label}
      onClick={(event) => {
        // Inside a clickable row or link, copy without opening it.
        event.preventDefault();
        event.stopPropagation();
        void navigator.clipboard
          .writeText(value)
          .then(() => setCopied(true))
          .catch(() => undefined);
      }}
    >
      {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
      {iconOnly ? null : copied ? 'Copied' : label}
    </Button>
  );
}
