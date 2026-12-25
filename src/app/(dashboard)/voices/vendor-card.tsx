'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import { SectionCard } from '@/components/admin/section-card';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Switch } from '@/components/ui/switch';
import { voiceOrder, type AdminVoice, type VendorStatus } from '@/lib/voices';

import { setVendorEnabledAction } from './actions';

/** One vendor's switch, its default voice, and the order voices are tried in now. */
export function VendorCard({
  vendor,
  vendors,
  defaultVoice,
}: {
  vendor: VendorStatus;
  vendors: VendorStatus[];
  defaultVoice: AdminVoice | null;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const turningOn = !vendor.enabled;
  const ready = vendor.configured && Boolean(defaultVoice?.active);
  const after = voiceOrder(
    vendors.map((v) => (v.id === vendor.id ? { ...v, live: turningOn && ready } : v)),
  );

  const save = async () => {
    setSaving(true);
    try {
      const result = await setVendorEnabledAction(vendor.id, turningOn);
      (result.ok ? toast.success : toast.error)(result.message);
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <SectionCard
      title={vendor.name}
      description={`New moments try the voices in this order: ${voiceOrder(vendors)}. A voice someone picked always goes first, while its provider is on.`}
      action={
        <Switch
          checked={vendor.enabled}
          disabled={saving || (turningOn && !ready)}
          aria-label={`${vendor.name} on`}
          onCheckedChange={() => setOpen(true)}
        />
      }
    >
      <p className="text-sm text-muted-foreground">
        {!vendor.configured
          ? `The server has no ${vendor.name} key yet, so it can’t be turned on.`
          : !defaultVoice
            ? 'No default voice yet. Add a voice, turn it on, then press its star.'
            : `Default voice: ${defaultVoice.name}.${
                vendor.enabled && !vendor.live
                  ? ' On, but the server is set to OpenAI only (TTS_PROVIDER).'
                  : ''
              }`}
      </p>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Turn {vendor.name} {turningOn ? 'on' : 'off'}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              New moments will try the voices in this order: {after}. Anyone who hasn’t picked a
              voice may hear a different one.
              {turningOn
                ? null
                : ` Anyone who picked ${vendor.id === 'elevenlabs' ? 'an ElevenLabs voice, or uses their own voice,' : 'an Inworld voice'} hears the default instead.`}{' '}
              Moments already made don’t change.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void save()}>
              Turn {turningOn ? 'on' : 'off'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SectionCard>
  );
}
