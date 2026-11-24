import Link from 'next/link';

/** Overview ↔ Shared data, on both user pages. */
export function UserTabs({ id, active }: { id: string; active: 'overview' | 'data' }) {
  const tabs = [
    { key: 'overview', href: `/users/${id}`, label: 'Overview' },
    { key: 'data', href: `/users/${id}/data`, label: 'Shared data' },
  ] as const;
  return (
    <nav className="tabs" aria-label="User sections">
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          className={tab.key === active ? 'tab tab-active' : 'tab'}
          aria-current={tab.key === active ? 'page' : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
