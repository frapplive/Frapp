import type { PhoneControlSize } from "../control-size/control-size";
import { IconButton } from "../icon-button/icon-button.phone";
import { MoreMenu } from "../menu/menu.phone";
import { type AddButtonProps, onlyAdd } from "./add-button.model";

export type { AddButtonProps };

/** The plus beside a heading, which adds to what the heading names. */
export function AddButton({
  label,
  adds,
  surface = "filled",
  size = "small",
}: AddButtonProps & {
  /** `large` at the top of a page, level with its name and its "...". */
  size?: PhoneControlSize;
}) {
  const only = onlyAdd(adds);
  return only ? (
    <IconButton
      symbol="plus"
      size={size}
      surface={surface}
      label={label}
      track={only.track ?? label}
      onPress={only.onSelect}
    />
  ) : (
    <MoreMenu
      symbol="plus"
      size={size}
      surface={surface}
      label={label}
      track={label}
      entries={adds}
    />
  );
}
