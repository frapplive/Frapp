import { loneMenuRow } from "@repo/hooks/event-menu";
import { IconButton } from "../icon-button/icon-button.phone";
import { type MenuEntry, MoreMenu } from "../menu/menu.phone";

/** The one row a page's menu would hold, which is its own button instead. */
export function loneEntry(entries: readonly MenuEntry[] | undefined) {
  // A greyed row stays in its menu, which has the room to say why.
  const only = loneMenuRow(entries);
  return only?.disabled ? null : only;
}

/**
 * A page's menu at the top of it: a ···, or, where it would hold one row, that
 * row's own button, never a ··· of one (`loneMenuRow`). It is on glass only
 * over something that scrolls under it, and in a card's own ink on one.
 */
export function HeaderMenu({
  label,
  entries,
  surface,
}: {
  label: string;
  entries: readonly MenuEntry[];
  surface?: "glass" | "paper" | "card";
}) {
  const lone = loneEntry(entries);
  return lone ? (
    <IconButton
      track={lone.track ?? "Header: its one row"}
      surface={surface}
      symbol={lone.icon}
      label={lone.label}
      onPress={lone.onSelect}
    />
  ) : (
    <MoreMenu surface={surface} label={label} entries={entries} />
  );
}
