"use client";

import { useCouncilEmailSwitch } from "@repo/hooks/use-council-officers";
import { COUNCIL_OFFICERS_WORDS as WORDS } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Switch } from "@repo/ui/web/switch";
import { tellAs } from "@repo/ui/web/toast";

/**
 * Whether the councils of the chapter open now get this officer's email
 * (#8921), under Contact emails. Nobody else has the row. The phone's:
 * `apps/mobile/frapp/settings/council-email.tsx`.
 */
export function CouncilEmailSwitch() {
  const share = useCouncilEmailSwitch(tellAs("council-email: line"));
  const { isOffline } = useNetwork();
  if (!share) return null;
  if (share.failed) {
    return (
      <ErrorCard
        title={WORDS.shareLoadFailed}
        error={share.error}
        onRetry={share.retry}
        retrying={share.retrying}
      />
    );
  }
  return (
    <Group>
      <Row
        size="compact"
        title={share.label}
        wrap
        trailing={
          <Switch
            label={share.label}
            track="Share your email with the council"
            checked={share.shared}
            disabled={isOffline || share.pending}
            onCheckedChange={share.set}
          />
        }
      />
    </Group>
  );
}
