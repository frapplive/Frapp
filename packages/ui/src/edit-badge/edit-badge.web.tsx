import { webLook } from "../look/web";
import { Symbol } from "../symbol/symbol.web";
import type { EditBadgeLook } from "./edit-badge.look";
import type { EditBadgeProps } from "./edit-badge.model";

const uiClass = webLook<EditBadgeLook>("edit-badge");

const CORNER_CLASSES = {
  accent: "fr:right-0 fr:bottom-0",
  paper: "fr:-right-1.5 fr:-bottom-1.5",
};

/**
 * The pencil on the corner of a picture a press changes. It goes inside that
 * press, which says what it does and is what the corner is measured from.
 */
export function EditBadge({ as }: EditBadgeProps) {
  return (
    <span
      aria-hidden="true"
      className={uiClass("frame", { as }, CORNER_CLASSES[as])}
    >
      <Symbol name="edit" size="small" />
    </span>
  );
}
