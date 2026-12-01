import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import { ClerkProvider } from '@clerk/nextjs';

import { Providers } from '@/components/providers';
import { clerkConfig } from '@/lib/env';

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
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0a0a' },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const page = (
    // Browser extensions (e.g. ColorZilla's cz-shortcut-listen) add attributes
    // to <html>/<body> before React loads; don't report those as mismatches.
    // This only affects these two tags' own attributes, not their children.
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
  // Without Clerk keys only /sign-in is reachable, and it explains what to set.
  if (!clerkConfig().ok) return page;
  return (
    <ClerkProvider
      signInUrl="/sign-in"
      signInFallbackRedirectUrl="/"
      appearance={{
        // Clerk's sign-in and user menu follow the shadcn/ui theme tokens.
        variables: {
          colorPrimary: 'var(--primary)',
          colorPrimaryForeground: 'var(--primary-foreground)',
          colorBackground: 'var(--card)',
          colorForeground: 'var(--card-foreground)',
          colorMutedForeground: 'var(--muted-foreground)',
          colorMuted: 'var(--muted)',
          colorInput: 'var(--background)',
          colorInputForeground: 'var(--foreground)',
          colorBorder: 'var(--border)',
          colorRing: 'var(--ring)',
          colorDanger: 'var(--destructive)',
          borderRadius: 'var(--radius)',
        },
      }}
    >
      {page}
    </ClerkProvider>
  );
}
