'use client';

import { Search, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

/** A row of filter controls that wraps on narrow screens. */
export function FilterBar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex flex-wrap items-center gap-2', className)}>{children}</div>;
}

/**
 * A labelled select over a fixed list of options. `value` is the parsed
 * value; choosing `defaultValue` clears the URL param.
 */
export function FilterSelect<V extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: V;
  /** Options with a `group` are shown under that heading, in order. */
  options: readonly { value: V; label: string; group?: string }[];
  onChange: (value: V) => void;
  className?: string;
}) {
  const sections: { group: string | undefined; options: typeof options }[] = [];
  for (const option of options) {
    const last = sections.at(-1);
    if (last && last.group === option.group) (last.options as (typeof option)[]).push(option);
    else sections.push({ group: option.group, options: [option] });
  }
  return (
    <Select value={value} onValueChange={(next) => onChange(next as V)}>
      <SelectTrigger size="sm" aria-label={label} className={cn('min-w-36', className)}>
        <span className="text-muted-foreground">{label}:</span>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {sections.map((section, i) => (
          <SelectGroup key={section.group ?? `_${i}`}>
            {section.group ? <SelectLabel>{section.group}</SelectLabel> : null}
            {section.options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Search box that reports its value after the admin stops typing (300 ms). */
export function SearchInput({
  value,
  onChange,
  placeholder = 'Search…',
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const [draft, setDraft] = useState(value);
  const [synced, setSynced] = useState(value);
  // Follow outside changes (back button, a quick filter) without fighting the user's typing.
  if (value !== synced) {
    setSynced(value);
    setDraft(value);
  }

  useEffect(() => {
    if (draft === value) return;
    const id = window.setTimeout(() => onChange(draft), 300);
    return () => window.clearTimeout(id);
  }, [draft, value, onChange]);

  return (
    <div className={cn('relative w-full sm:w-72', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-8 pr-8 pl-8"
      />
      {draft ? (
        <Button
          variant="ghost"
          size="icon-sm"
          className="absolute top-0 right-0 size-8"
          onClick={() => setDraft('')}
          aria-label="Clear search"
        >
          <X />
        </Button>
      ) : null}
    </div>
  );
}

/** Pill buttons for one-click views ("Active · 24h", "Premium", …). */
export function QuickFilters<T extends { label: string }>({
  items,
  isActive,
  onSelect,
}: {
  items: readonly T[];
  isActive: (item: T) => boolean;
  onSelect: (item: T) => void;
}) {
  return (
    <nav aria-label="Quick filters" className="flex flex-wrap gap-1.5">
      {items.map((item) => {
        const active = isActive(item);
        return (
          <Button
            key={item.label}
            variant={active ? 'default' : 'outline'}
            size="sm"
            className="h-7 rounded-full px-3 text-xs"
            aria-pressed={active}
            onClick={() => onSelect(item)}
          >
            {item.label}
          </Button>
        );
      })}
    </nav>
  );
}

/** A labelled on/off filter ("Include system events"). */
export function FilterSwitch({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex h-8 items-center gap-2 px-1">
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
      <Label htmlFor={id} className="text-sm font-normal">
        {label}
      </Label>
    </div>
  );
}

/** Segmented tabs for a page-wide choice such as the date range. */
export function RangeTabs<V extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: V;
  options: readonly { value: V; label: string }[];
  onChange: (value: V) => void;
  label: string;
}) {
  return (
    <Tabs value={value} onValueChange={(next) => onChange(next as V)}>
      <TabsList aria-label={label} className="h-auto flex-wrap">
        {options.map((option) => (
          <TabsTrigger key={option.value} value={option.value}>
            {option.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
