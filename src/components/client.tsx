'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from 'react';

import { refreshDashboardCache } from '@/app/(dashboard)/actions';

/**
 * Top ember progress bar that only appears if a navigation takes longer than
 * 150ms, so instant/cached transitions stay completely seamless without flicker.
 */
export function NavigationProgress({ routes }: { routes?: string[] }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const locationKey = `${pathname}?${searchParams.toString()}`;
  const [navFrom, setNavFrom] = useState<string | null>(null);
  const [showBar, setShowBar] = useState(false);
  const timerRef = useRef<number | null>(null);

  // Pre-warm main dashboard routes in the background so tab switches are instant.
  useEffect(() => {
    if (!routes?.length) return;
    const id = window.setTimeout(() => {
      for (const href of routes) {
        if (href !== pathname) router.prefetch(href);
      }
    }, 200);
    return () => window.clearTimeout(id);
  }, [pathname, router, routes]);

  useEffect(() => {
    function handleClick(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const anchor = (event.target as HTMLElement | null)?.closest('a');
      if (!anchor) return;
      const href = anchor.getAttribute('href');
      if (
        !href ||
        !href.startsWith('/') ||
        anchor.target === '_blank' ||
        anchor.hasAttribute('download')
      ) {
        return;
      }
      const nextUrl = new URL(href, window.location.origin);
      const current = `${window.location.pathname}${window.location.search}`;
      if (`${nextUrl.pathname}${nextUrl.search}` !== current) {
        const key = `${window.location.pathname}?${window.location.search.replace(/^\?/, '')}`;
        setNavFrom(key);
        setShowBar(false);
        if (timerRef.current !== null) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => setShowBar(true), 150);
      }
    }

    document.addEventListener('click', handleClick, true);
    return () => {
      document.removeEventListener('click', handleClick, true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const navigating = navFrom !== null && navFrom === locationKey;
  if (!navigating || !showBar) return null;
  return <div className="nav-progress" role="progressbar" aria-label="Loading page" />;
}

/** Sidebar links, highlighted immediately on click and for the active section. */
export function NavLinks({ links }: { links: { href: string; label: string; icon: string }[] }) {
  const pathname = usePathname();
  const [pending, setPending] = useState<{ href: string; from: string } | null>(null);

  return (
    <ul className="nav-links">
      {links.map((link) => {
        const active = link.href === '/' ? pathname === '/' : pathname.startsWith(link.href);
        const isPending = pending?.href === link.href && pending.from === pathname && !active;
        return (
          <li key={link.href}>
            <Link
              href={link.href}
              prefetch
              onClick={() => {
                if (!active) setPending({ href: link.href, from: pathname });
              }}
              className={`nav-link${active ? ' nav-link-active' : ''}${isPending ? ' nav-link-pending' : ''}`}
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
 * visible (clearing the short-lived query cache first so live numbers update),
 * plus an on-demand Refresh button.
 */
export function AutoRefresh({ seconds = 60 }: { seconds?: number }) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(true);
  const [isRefreshing, startTransition] = useTransition();

  const refreshNow = useCallback(() => {
    startTransition(async () => {
      await refreshDashboardCache().catch(() => undefined);
      router.refresh();
    });
  }, [router]);

  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') refreshNow();
    }, seconds * 1000);
    return () => window.clearInterval(id);
  }, [enabled, refreshNow, seconds]);

  return (
    <div className="refresh-controls">
      <button
        type="button"
        className="button button-ghost button-xs"
        onClick={refreshNow}
        disabled={isRefreshing}
        title="Fetch latest data from the database"
      >
        {isRefreshing ? 'Refreshing…' : 'Refresh'}
      </button>
      <label className="toggle" title={`Refresh every ${seconds} seconds`}>
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        <span>Auto-refresh</span>
      </label>
    </div>
  );
}

/**
 * Submits its filter form via Next's client router inside a transition so
 * changing filters updates smoothly in place without a loading screen flash.
 */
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
  const debounceRef = useRef<number | null>(null);
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
    };
  }, []);

  function navigateFromForm() {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    const form = ref.current;
    if (!form) return;
    const params = new URLSearchParams();
    for (const [key, value] of new FormData(form).entries()) {
      if (typeof value === 'string' && value !== '') params.append(key, value);
    }
    const query = params.toString();
    startTransition(() => {
      router.push(query ? `${action}?${query}` : action);
    });
  }

  return (
    <form
      ref={ref}
      method="get"
      action={action}
      className={className}
      data-pending={isPending ? 'true' : undefined}
      onSubmit={(event) => {
        event.preventDefault();
        navigateFromForm();
      }}
      onChange={(event) => {
        const target = event.target as HTMLElement;
        if (target instanceof HTMLSelectElement) {
          navigateFromForm();
        } else if (target instanceof HTMLInputElement) {
          if (target.type === 'search' || target.type === 'text') {
            if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
            debounceRef.current = window.setTimeout(navigateFromForm, 320);
          } else {
            navigateFromForm();
          }
        }
      }}
    >
      {children}
      {isPending && (
        <span className="filters-pending muted small" role="status" aria-live="polite">
          Updating…
        </span>
      )}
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
