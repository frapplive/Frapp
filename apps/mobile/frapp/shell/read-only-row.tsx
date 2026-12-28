import { useReadOnlyNotice } from "@repo/hooks";
import { color } from "@repo/theme/phone";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Symbol } from "@repo/ui/phone/symbol";

/**
 * The row at the top of a screen a chat only chapter can read and not change
 * (#8877; `useReadOnlyNotice`), as web's. Every other chapter draws nothing.
 */
export function ReadOnlyRow() {
  const notice = useReadOnlyNotice();
  if (!notice) return null;
  return (
    <Group>
      <Row
        lead={<Symbol name="lock" tint={color.textMuted} />}
        title={notice.title}
        meta={notice.meta}
        wrap
      />
    </Group>
  );
}
