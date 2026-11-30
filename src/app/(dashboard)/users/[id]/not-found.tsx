import Link from 'next/link';

import { PageBody } from '@/components/admin/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export default function UserNotFound() {
  return (
    <PageBody>
      <Card className="max-w-md">
        <CardHeader>
          <CardTitle>No user with that id</CardTitle>
          <CardDescription>
            The account may have been deleted, or the link is wrong.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild>
            <Link href="/users">Back to users</Link>
          </Button>
        </CardContent>
      </Card>
    </PageBody>
  );
}
