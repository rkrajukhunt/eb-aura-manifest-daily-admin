import {
  Activity,
  BadgeCheck,
  Bell,
  CreditCard,
  Filter,
  FlaskConical,
  LayoutDashboard,
  LifeBuoy,
  Megaphone,
  Mic,
  Settings2,
  Sparkles,
  Users,
  Workflow,
  type LucideIcon,
} from 'lucide-react';

export interface NavLink {
  href: string;
  label: string;
  icon: LucideIcon;
}

/** The sidebar, grouped. Every dashboard page is listed here exactly once. */
export const NAV: { label: string; links: NavLink[] }[] = [
  {
    label: 'People',
    links: [
      { href: '/', label: 'Overview', icon: LayoutDashboard },
      { href: '/users', label: 'Users', icon: Users },
      { href: '/subscriptions', label: 'Subscriptions', icon: CreditCard },
      { href: '/activity', label: 'Activity', icon: Activity },
      { href: '/funnel', label: 'Funnel', icon: Filter },
    ],
  },
  {
    label: 'Product health',
    links: [
      { href: '/jobs', label: 'Jobs', icon: Workflow },
      { href: '/ai-usage', label: 'AI usage', icon: Sparkles },
      { href: '/notifications', label: 'Notifications', icon: Bell },
      { href: '/quality', label: 'Quality', icon: BadgeCheck },
      { href: '/costs', label: 'Voice & storage', icon: Mic },
      { href: '/ads', label: 'Ads', icon: Megaphone },
    ],
  },
  {
    label: 'Operations',
    links: [
      { href: '/support', label: 'Support', icon: LifeBuoy },
      { href: '/app-config', label: 'App versions & switches', icon: Settings2 },
      { href: '/test-users', label: 'Test users', icon: FlaskConical },
    ],
  },
];

/** Every dashboard route, for background prefetching. */
export const NAV_ROUTES: string[] = NAV.flatMap((group) => group.links.map((link) => link.href));
