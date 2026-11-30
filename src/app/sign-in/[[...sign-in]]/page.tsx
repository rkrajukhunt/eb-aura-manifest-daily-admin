import { SignIn } from '@clerk/nextjs';
import type { Metadata } from 'next';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { clerkConfig } from '@/lib/env';

export const metadata: Metadata = { title: 'Sign in' };

/**
 * The only public page. Sign-in only: there is no sign-up page, and the Clerk
 * instance is in Restricted mode, so only invited admins have an account.
 */
export default function SignInPage() {
  const config = clerkConfig();

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 bg-muted p-6">
      <div className="flex items-center gap-2 text-lg font-semibold">
        Aura <span className="text-muted-foreground">Admin</span>
      </div>
      {config.ok ? (
        <SignIn
          routing="path"
          path="/sign-in"
          withSignUp={false}
          appearance={{ elements: { footerAction: 'hidden' } }}
        />
      ) : (
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Sign-in is not configured</CardTitle>
            <CardDescription>
              Set these environment variables (see <code>.env.example</code>) and restart:
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="list-disc space-y-1 pl-5 font-mono text-sm">
              {config.problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </main>
  );
}
