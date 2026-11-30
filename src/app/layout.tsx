import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import { Providers } from '@/components/providers';

import './theme.css';

export const metadata: Metadata = {
  title: { default: 'Aura Admin', template: '%s · Aura Admin' },
  description: 'Read-only admin dashboard for Aura: Manifest Daily.',
  // Internal tool: never indexed, never followed, never previewed.
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ECE9DF' },
    { media: '(prefers-color-scheme: dark)', color: '#15130D' },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
