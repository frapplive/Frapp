import { fireEvent, within } from "@testing-library/react";
import { MESSAGE_MENU_WORDS } from "@repo/validation";

/** Points at every message row on screen, which draws each one's toolbar. */
export function pointAtRows(): void {
  for (const row of document.querySelectorAll("[data-message-id]")) {
    fireEvent.pointerEnter(row);
  }
}

/** The "..." in a message's toolbar, drawn once the row is pointed at. */
export function messageMenuButton(row: HTMLElement): HTMLElement {
  pointAtRows();
  return within(row).getByRole("button", {
    name: MESSAGE_MENU_WORDS.menuLabel,
  });
}
