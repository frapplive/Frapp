"use client";

import type { SettingSwitch, SettingSwitchCopy } from "@repo/hooks";
import { useNetwork } from "@/lib/providers/network-provider";
import { useHoldContent } from "@repo/ui/web/hold-content";
import { Row } from "@repo/ui/web/row";
import { SkeletonRow } from "@repo/ui/web/skeleton";
import { Switch } from "@repo/ui/web/switch";

/**
 * One of the member's own switches: drawn once its value is known, so it never
 * shows on and then flips off, and held while a save is in flight or offline.
 * When its value couldn't be read it draws nothing, and the page says so.
 */
export function SwitchRow({
  settingId,
  copy,
  setting,
}: {
  /** The Settings entry the row draws (`settingMark`). */
  settingId: string;
  copy: SettingSwitchCopy;
  setting: SettingSwitch;
}) {
  const { isOffline } = useNetwork();
  const coming = !setting.ready && setting.loading;
  useHoldContent(coming);
  if (!setting.ready) {
    return coming ? <SkeletonRow lead="none" /> : null;
  }
  return (
    <Row
      setting={settingId}
      title={copy.label}
      meta={copy.description}
      wrap="whole"
      trailing={
        <Switch
          track={`chat-page: ${settingId}`}
          label={copy.label}
          checked={setting.enabled}
          disabled={isOffline || setting.pending}
          onCheckedChange={setting.setEnabled}
        />
      }
    />
  );
}
