import Link from 'next/link';

export default function UserNotFound() {
  return (
    <div className="notice">
      <strong>No user with that id.</strong>
      <p>The account may have been deleted, or the link is wrong.</p>
      <Link href="/users" className="button button-primary">
        Back to users
      </Link>
    </div>
  );
}
