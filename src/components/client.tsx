'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Sidebar links, highlighted for the current section. */
export function NavLinks({ links }: { links: { href: string; label: string; icon: string }[] }) {
  const pathname = usePathname();
  return (
    <ul className="nav-links">
      {links.map((link) => {
        const active = link.href === '/' ? pathname === '/' : pathname.startsWith(link.href);
        return (
          <li key={link.href}>
            <Link
              href={link.href}
              className={`nav-link${active ? ' nav-link-active' : ''}`}
              aria-current={active ? 'page' : undefined}
            >
              <span className="nav-icon" aria-hidden>
                {link.icon}
              </span>
              {link.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Re-renders the page's Server Components on an interval while the tab is
 * visible, so the live numbers stay live without a manual reload.
 */
export function AutoRefresh({ seconds = 60 }: { seconds?: number }) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(true);

  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, seconds * 1000);
    return () => window.clearInterval(id);
  }, [enabled, router, seconds]);

  return (
    <label className="toggle" title={`Refresh every ${seconds} seconds`}>
      <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
      <span>Auto-refresh</span>
    </label>
  );
}

/** Submits its form as soon as a select or checkbox inside it changes. */
export function AutoSubmitForm({
  children,
  className,
  action,
}: {
  children: ReactNode;
  className?: string;
  action: string;
}) {
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={ref}
      method="get"
      action={action}
      className={className}
      onChange={(event) => {
        const target = event.target as HTMLElement;
        if (target instanceof HTMLSelectElement || target instanceof HTMLInputElement) {
          if (target.type !== 'search' && target.type !== 'text') ref.current?.requestSubmit();
        }
      }}
    >
      {children}
    </form>
  );
}

export function CopyButton({ value, label = 'Copy' }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(id);
  }, [copied]);

  return (
    <button
      type="button"
      className="button button-ghost button-xs"
      onClick={() => {
        void navigator.clipboard
          .writeText(value)
          .then(() => setCopied(true))
          .catch(() => undefined);
      }}
    >
      {copied ? 'Copied' : label}
    </button>
  );
}
