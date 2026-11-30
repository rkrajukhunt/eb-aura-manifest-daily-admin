import { NuqsAdapter } from 'nuqs/adapters/next/app';
import type { ReactNode } from 'react';

import { Toaster } from '@/components/ui/sonner';

import { QueryProvider } from './query-provider';

/** Every app-wide provider, mounted once in the root layout. */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <NuqsAdapter>
      <QueryProvider>
        {children}
        <Toaster position="bottom-right" />
      </QueryProvider>
    </NuqsAdapter>
  );
}
