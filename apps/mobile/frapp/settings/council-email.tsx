import { useCouncilEmailSwitch } from "@repo/hooks/use-council-officers";
import { COUNCIL_OFFICERS_WORDS as WORDS } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Switch } from "@repo/ui/phone/switch";
import { tellAs } from "@repo/ui/phone/toast";

/**
 * Whether the councils of the chapter open now get this officer's email
 * (#8921), under Contact emails. Nobody else has the row. Web's:
 * `apps/web/frapp/settings/council-email.tsx`.
 */
export function CouncilEmailSwitch() {
  const share = useCouncilEmailSwitch(tellAs("council-email: line"));
  const { isOffline } = useConnection();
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
