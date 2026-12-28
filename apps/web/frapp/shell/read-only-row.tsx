"use client";

import { useReadOnlyNotice } from "@repo/hooks";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { Symbol } from "@repo/ui/web/symbol";

/**
 * The row at the top of a page a chat only chapter can read and not change
 * (#8877; `useReadOnlyNotice`). Every other chapter draws nothing.
 */
export function ReadOnlyRow() {
  const notice = useReadOnlyNotice();
  if (!notice) return null;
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
