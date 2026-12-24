"use client";

import { useReadOnlyNotice } from "@repo/hooks";
import { Group, Row } from "../ui/row";
import { S } from "../ui/symbol";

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
          <S.lock
            aria-hidden="true"
            className="fr:size-icon fr:text-text-muted"
          />
        }
        title={notice.title}
        meta={notice.meta}
        wrap
      />
    </Group>
  );
}
