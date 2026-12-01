import type { NextConfig } from 'next';

/**
 * Hardened for an internal tool: no framing, no MIME sniffing, no referrers,
 * no powered-by banner. The Content-Security-Policy is set in src/proxy.ts,
 * where Clerk merges in the origins its sign-in needs.
 */
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Dev only: hide the "Rendering…" badge that shows on every page change,
  // which reads as a loading state. Errors still open the overlay.
  devIndicators: false,
  reactStrictMode: true,
  // Builds stay self-contained: `next build` must not reach for the network.
  images: { unoptimized: true },
  experimental: {
    // Keep visited pages in the browser's router cache for 5 min, so going
    // back to a page needs no server round trip at all. Data only changes
    // on Refresh, so there is nothing newer to fetch in between.
    staleTimes: { dynamic: 300 },
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
