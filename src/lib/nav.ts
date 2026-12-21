import {
  Activity,
  ChartNoAxesCombined,
  AudioLines,
  Music,
  BadgeCheck,
  Bell,
  CreditCard,
  Filter,
  Frown,
  FlaskConical,
  LayoutDashboard,
  LibraryBig,
  LifeBuoy,
  Megaphone,
  ReceiptText,
  MessageSquareWarning,
  Mic,
  Settings2,
  Sparkles,
  Star,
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
      { href: '/struggles', label: 'User struggles', icon: Frown },
    ],
  },
  {
    label: 'Product health',
    links: [
      { href: '/jobs', label: 'Jobs', icon: Workflow },
      { href: '/ai-usage', label: 'AI usage', icon: Sparkles },
      { href: '/notifications', label: 'Notifications', icon: Bell },
      { href: '/quality', label: 'Quality', icon: BadgeCheck },
      { href: '/feedback', label: 'Moment feedback', icon: MessageSquareWarning },
      { href: '/ratings', label: 'Store rating', icon: Star },
      { href: '/costs', label: 'Voice & storage', icon: Mic },
      { href: '/profit', label: 'Profit', icon: ChartNoAxesCombined },
      { href: '/ads', label: 'Ads', icon: Megaphone },
    ],
  },
  {
    label: 'Operations',
    links: [
      { href: '/support', label: 'Support', icon: LifeBuoy },
      { href: '/app-config', label: 'App versions & switches', icon: Settings2 },
      { href: '/razorpay-failures', label: 'Razorpay failures', icon: ReceiptText },
      { href: '/voices', label: 'Voices', icon: AudioLines },
      { href: '/music', label: 'Music', icon: Music },
      { href: '/library', label: 'Library', icon: LibraryBig },
      { href: '/test-users', label: 'Test users', icon: FlaskConical },
    ],
  },
];
