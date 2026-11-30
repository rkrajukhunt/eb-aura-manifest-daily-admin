import { SignOutButton } from '@clerk/nextjs';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { adminState } from '@/lib/auth';

export const metadata: Metadata = { title: 'No access' };

/** Signed in with Clerk, but without the admin role. */
export default async function NotAuthorizedPage() {
  const state = await adminState();
  if (state.status === 'admin') redirect('/');
  if (state.status === 'signed-out') redirect('/sign-in');

  return (
    <main className="flex min-h-svh items-center justify-center bg-muted p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>You don&apos;t have access</CardTitle>
          <CardDescription>
            This account is signed in but is not an Aura admin. Ask an existing admin to give it the
            admin role in Clerk, or sign in with another account.
          </CardDescription>
        </CardHeader>
        <CardFooter>
          <SignOutButton redirectUrl="/sign-in">
            <Button variant="outline">Sign out</Button>
          </SignOutButton>
        </CardFooter>
      </Card>
    </main>
  );
}
