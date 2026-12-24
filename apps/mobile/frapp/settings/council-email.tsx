import { useCouncilEmailSwitch } from "@repo/hooks/use-council-officers";
import { useConnection } from "@/lib/connection/use-connection";
import { Group, Row } from "../ui/row";
import { Switch } from "../ui/switch";
import { tellAs } from "../ui/toast";

/**
 * Whether the councils of the chapter open now get this officer's email
 * (#8921), under Contact emails. Nobody else has the row. Web's:
 * `apps/web/frapp/settings/council-email.tsx`.
 */
export function CouncilEmailSwitch() {
  const share = useCouncilEmailSwitch(tellAs("council-email: line"));
  const { isOffline } = useConnection();
  if (!share) return null;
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
