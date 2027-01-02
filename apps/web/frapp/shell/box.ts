import { useCallback, useContext, useSyncExternalStore } from "react";
import type { LogHoursDraft } from "@repo/hooks/profile-records";
import type { OutsidePersonOf } from "@repo/hooks/other-chapters";
import type { KnownOutsidePerson } from "@repo/hooks/other-chapters-view";
import type { AddressedBox } from "./opens-as";
import { PaneKeyContext } from "./use-address";

/**
 * What is open over the page and no address names: someone's card, hung from
 * what was pressed, Invite, and Log hours. Any page, the sidebar, Find, a
 * notice and a menu open one, so the shell draws it once (`box-host.tsx`) and
 * there is never more than one.
 */

/** What a card hangs from: where it was last, once it is gone or out of sight. */
type Anchor = {
  element: HTMLElement;
  /** What the card follows as the page under it scrolls. */
  contextElement: HTMLElement;
  getBoundingClientRect: () => DOMRect;
};

function anchorTo(element: HTMLElement): Anchor {
  let last = element.getBoundingClientRect();
  return {
    element,
    contextElement: element,
    getBoundingClientRect: () => {
      const now = element.getBoundingClientRect();
      if (now.width > 0 || now.height > 0) last = now;
      return last;
    },
  };
}

/**
 * Which side of it the card opens on. The member list opens it to its left,
 * over the conversation; a name in the conversation to its right; anything
 * else under itself.
 */
export type CardSide = "left" | "right" | "bottom";

export type PersonBox = {
  kind: "person";
  userId: string;
  /** The chapter they speak for, where that isn't this one. */
  chapterId?: string;
  /** The request from them that it was opened from (`outside-card.tsx`). */
  request?: { id: string; onAnswered: () => void };
  /** What the list it was opened from already says of them. */
  known?: KnownOutsidePerson;
  /** `null` from a link, until the Directory says where they are in it. */
  anchor: Anchor | null;
  side: CardSide;
  /** Opened by an address, which for yourself is your Profile's. */
  addressed?: boolean;
};

export type OpenBox = (
  | PersonBox
  | { kind: "invite" }
  /** `draft`: a new start, on what was sent before. */
  | { kind: "log-hours"; draft?: LogHoursDraft }
) & {
  /** The pane it was opened from, where what it opens goes; `null` for none. */
  from: string | null;
};

let open: OpenBox | null = null;
const listeners = new Set<() => void>();

function show(next: OpenBox | null): void {
  if (next === open) return;
  open = next;
  listeners.forEach((listener) => listener());
}

function follow(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

const none = () => null;

export const readBox = (): OpenBox | null => open;

/** What is open over the page. */
export const useBox = (): OpenBox | null =>
  useSyncExternalStore(follow, readBox, none);

export const closeBox = (): void => show(null);

/**
 * Opens one in place of what is open. The same person from the same name or
 * row again closes their card, as a menu's button does.
 */
export function openBox(box: OpenBox): void {
  const again =
    open?.kind === "person" &&
    box.kind === "person" &&
    box.anchor !== null &&
    open.userId === box.userId &&
    open.anchor?.element === box.anchor.element;
  show(again ? null : box);
}

/**
 * Opens what an address names (`boxAt`): a card hangs from what was pressed.
 * Says no to a card nothing on screen was pressed for (a system notice).
 */
export function openAddressed(box: AddressedBox, from: string | null): boolean {
  const hook = pressed && hookOf(pressed);
  if (box.kind === "person" && !hook) return false;
  openBox(
    box.kind === "person"
      ? {
          ...box,
          anchor: hook && anchorTo(hook),
          side: "bottom",
          addressed: true,
          from,
        }
      : { ...box, from },
  );
  return true;
}

/** Opens what the app was opened at, over the page it lands on. */
export function landOn(box: AddressedBox): void {
  show(
    box.kind === "person"
      ? { ...box, anchor: null, side: "bottom", addressed: true, from: null }
      : { ...box, from: null },
  );
}

/** Hangs a card a link opened from `element`, the member's place on the page. */
export function hangCard(element: HTMLElement): void {
  if (open?.kind === "person" && open.anchor === null) {
    show({ ...open, anchor: anchorTo(element) });
  }
}

/** The person whose card a link opened, until the page says where they are. */
export function useCardToHang(): string | null {
  const box = useBox();
  return box?.kind === "person" && !box.anchor ? box.userId : null;
}

/** Whose card is open, which a list of people holds lit, and on which side. */
export function useOpenCard(): { userId: string; side: CardSide } | null {
  const box = useBox();
  return box?.kind === "person" ? box : null;
}

/** Who a card is for, and the name, face or row it hangs from. */
export type PersonToOpen = Partial<Pick<OutsidePersonOf, "chapterId">> &
  Pick<PersonBox, "userId" | "request" | "known" | "side"> & {
    anchor: HTMLElement;
  };

/** Opens someone's card from what was pressed, in the page this is called in. */
export function useOpenPerson(): (person: PersonToOpen) => void {
  const from = useContext(PaneKeyContext);
  return useCallback(
    ({ anchor, ...person }) =>
      openBox({
        kind: "person",
        ...person,
        anchor: anchorTo(anchor),
        from,
      }),
    [from],
  );
}

/** What is being pressed, which a card opened by an address hangs from. */
let pressed: HTMLElement | null = null;
/** A press is over once what listens for it has run. */
let over: ReturnType<typeof setTimeout> | undefined;

function press(element: HTMLElement | null): void {
  clearTimeout(over);
  pressed = element;
  if (element) over = setTimeout(() => (pressed = null));
}

/** Keeps what is pressed. Returns how to stop. */
export function followPresses(): () => void {
  const onClick = ({ target }: Event) => {
    if (target instanceof Element) press(target as HTMLElement);
  };
  // A list picked through with the arrows keeps the focus in its field.
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || !(event.target instanceof Element)) return;
    const active = event.target.getAttribute("aria-activedescendant");
    press(
      (active ? document.getElementById(active) : null) ??
        (event.target as HTMLElement),
    );
  };
  document.addEventListener("click", onClick, true);
  document.addEventListener("keydown", onKey, true);
  return () => {
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("keydown", onKey, true);
    press(null);
  };
}

/** The member's row a press was in, or the control itself. */
const hookOf = (element: HTMLElement): HTMLElement =>
  element.closest<HTMLElement>("[data-member]") ??
  element.closest<HTMLElement>(
    'a, button, [role="menuitem"], [role="option"]',
  ) ??
  element;
