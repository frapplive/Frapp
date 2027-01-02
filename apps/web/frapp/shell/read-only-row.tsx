"use client";

import { useReadOnlyNotice } from "@repo/hooks";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { Symbol } from "@repo/ui/web/symbol";
import { usePaneFrame } from "../ui/pane-frame";

/**
 * The row at the top of a page a chat only chapter can read and not change
 * (#8877; `useReadOnlyNotice`), once: not in the pane at its side too. Every
 * other chapter draws nothing.
 */
export function ReadOnlyRow() {
  const notice = useReadOnlyNotice();
  const frame = usePaneFrame();
  if (!notice || frame?.spot === "side") return null;
  return (
    <Group>
      <Row
        lead={
          <Symbol name="lock" size="regular" className="fr:text-text-muted" />
        }
        title={notice.title}
        meta={notice.meta}
        wrap
      />
    </Group>
  );
}
