"use client";

import { useEffect, useRef } from "react";
import { SettingsGroup, SettingsRow } from "@/components/shared/settings-row";
import { useNetwork } from "@/lib/providers/network-provider";
import { useToast } from "@/lib/hooks/use-toast";

/** A switch from the member's settings, as `useUserSettingSwitch` serves it. */
interface SettingSwitch {
  enabled: boolean;
  ready: boolean;
  pending: boolean;
  failed: boolean;
  setEnabled: (next: boolean) => void;
}

/**
 * One on-or-off account setting as its own group in Settings: Read receipts
 * and Play GIFs automatically under Settings → Chat. Drawn once the settings
 * read has answered, so a member who turned it off never sees it on first;
 * held while a save is in flight or the browser is offline; a failed save is
 * said once, as the AI switch says its own.
 */
export function SettingSwitchSection({
  id,
  heading,
  copy,
  setting,
}: {
  /** The anchor settings search jumps to. */
  id: string;
  heading: string;
  copy: { label: string; description: string; saveFailed: string };
  setting: SettingSwitch;
}) {
  const { isOffline } = useNetwork();
  const { toast } = useToast();

  const failed = setting.failed;
  const told = useRef(false);
  useEffect(() => {
    if (failed && !told.current) {
      toast({ title: copy.saveFailed, variant: "destructive" });
    }
    told.current = failed;
  }, [failed, toast, copy.saveFailed]);

  if (!setting.ready) return null;

  return (
    <section id={id} className="scroll-mt-16">
      <SettingsGroup heading={heading}>
        <SettingsRow
          label={copy.label}
          description={copy.description}
          checked={setting.enabled}
          disabled={isOffline || setting.pending}
          onCheckedChange={setting.setEnabled}
        />
      </SettingsGroup>
    </section>
  );
}
