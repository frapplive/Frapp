"use client";

import * as RadixContext from "@radix-ui/react-context-menu";
import * as RadixDropdown from "@radix-ui/react-dropdown-menu";
import {
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { float } from "@repo/theme/tokens";
import { CONTROL_WORDS, menuOrder } from "@repo/validation";
import { cn } from "./cn";
import type { ControlSize } from "./control-size";
import { IconButton } from "./icon-button";
import { pressAttributes } from "./press-name";
import { useFloatLayerClass, useLayerHost } from "./layer-host";
import {
  FLOAT_ENTER_CLASS,
  FLOAT_ROOM_CLASS,
  FLOAT_SURFACE_CLASS,
  Popover,
} from "./popover";
import { S } from "./symbol";
import { useWholeWindowForm } from "../shell/use-window-form";

/**
 * The one action menu: a short list on a solid floating
 * layer, never glass. A thing's menu is written once, as a list of entries,
 * and drawn twice: under its "..." button (`Menu`) and on right click
 * (`ContextMenu`), so the right click always opens the same menu and is
 * never the only way in.
 *
 * How to write one: the actions done most come first; every row has a
 * symbol; rare rows come last, after a line; the destructive row is red, last
 * of all and confirmed by a dialog. Only what the person may do is listed:
 * nothing is greyed for lack of permission (R4Menus). `disabled` is for a row
 * that can't be done right now.
 */
export type MenuEntry =
  | "separator"
  | {
      /** What it does. Sentence case, no ellipsis. */
      label: string;
      /**
       * The name its presses are recorded under (#8313), when the label is
       * built at runtime. Fixed wording needs none (`press-name.ts`).
       */
      track?: string;
      /** Its symbol. Required: a symbol on every row. */
      icon: ReactNode;
      onSelect: () => void;
      /**
       * What it does puts the focus somewhere of its own: the message box, a
       * dialog, a picker. It runs once the menu has closed, and the focus
       * stays where it put it (#8755). Run while the menu is open, the menu
       * holds the focus and then takes it back to its button.
       */
      movesFocus?: boolean;
      /** The address it opens, so its reads start as it is pointed at (`WarmAhead`). */
      opens?: string;
      /** A second, quieter line under the label. */
      detail?: string;
      /** At the trailing edge: a shortcut, or an arrow for "opens elsewhere". */
      trailing?: ReactNode;
      /** Destroys something: red, and last. */
      danger?: boolean;
      /** Can't be done right now. */
      disabled?: boolean;
      /**
       * A row that is a choice or a toggle: `true` for the one chosen (or a
       * toggle that is on), `false` for one that isn't. Either way it is
       * announced as ticked or not; leave it out for a plain action.
       */
      checked?: boolean;
      /**
       * The row opens a second, short list beside it instead of doing
       * something: the chapters to switch to, the statuses to set. It draws
       * its own arrow, and `onSelect` is not called.
       */
      submenu?: readonly MenuEntry[];
    };

/**
 * A menu's entries, either already built or produced lazily when the menu
 * opens so closed rows don't allocate entries on every render.
 */
export type MenuEntries = readonly MenuEntry[] | (() => readonly MenuEntry[]);

const MENU_CLASS = cn(
  FLOAT_SURFACE_CLASS,
  FLOAT_ENTER_CLASS,
  FLOAT_ROOM_CLASS,
  "fr:w-menu fr:p-1.5",
);

/** A menu row's look, which the composer's `@` list draws its rows in too. */
export const MENU_ITEM_CLASS =
  "fr:flex fr:min-h-menu-row fr:cursor-pointer fr:items-center fr:gap-2.5 fr:rounded-tile fr:px-2.5 fr:py-1.5 fr:text-label fr:font-medium fr:outline-none fr:select-none fr:data-[highlighted]:bg-fill-active fr:data-[disabled]:cursor-default fr:data-[disabled]:text-text-off";

export const MENU_SEPARATOR_CLASS = "fr:mx-1 fr:my-1.5 fr:h-px fr:bg-line";

/** What is inside a row, the same in both menus. */
function EntryBody({ entry }: { entry: Exclude<MenuEntry, "separator"> }) {
  return (
    <>
      <span
        aria-hidden="true"
        className={cn(
          "fr:grid fr:size-icon fr:shrink-0 fr:place-items-center fr:[&>svg]:size-icon",
          entry.disabled
            ? "fr:text-text-off"
            : entry.danger
              ? "fr:text-bad"
              : "fr:text-text-muted",
        )}
      >
        {entry.icon}
      </span>
      <span className="fr:min-w-0 fr:flex-1">
        <span className="fr:block fr:truncate">{entry.label}</span>
        {entry.detail ? (
          <span className="fr:block fr:truncate fr:text-small fr:font-regular fr:text-text-faint">
            {entry.detail}
          </span>
        ) : null}
      </span>
      {entry.checked ? (
        <S.check aria-hidden="true" className="fr:size-icon fr:shrink-0" />
      ) : null}
      {/* A row that opens a list stays a plain `menuitem` (it has a popup),
          so it can't say it is ticked the way a choice does: it says so in
          words (Do Not Disturb, chosen, opening its lengths). */}
      {entry.checked && entry.submenu ? (
        <span className="fr:sr-only">{MENU_CHOSEN}</span>
      ) : null}
      {entry.trailing ? (
        <span className="fr:flex fr:shrink-0 fr:text-small fr:text-text-faint fr:[&>svg]:size-icon-small">
          {entry.trailing}
        </span>
      ) : null}
    </>
  );
}

/** What a ticked row that opens a list says after its name. */
const MENU_CHOSEN = ", chosen";

/**
 * A choice says whether it is ticked, since the check itself is a picture. A
 * plain action keeps Radix's own `menuitem`, so nothing is passed for it.
 */
const choiceProps = (checked: boolean | undefined) =>
  checked === undefined
    ? {}
    : ({ role: "menuitemcheckbox", "aria-checked": checked } as const);

const entryKey = (entry: MenuEntry, index: number) =>
  entry === "separator" ? `separator-${index}` : entry.label;

/**
 * The two Radix families a menu is drawn with: under a button, and on right
 * click. Their parts take the same props, so one list draws in either.
 */
const MENU_PARTS = {
  dropdown: RadixDropdown,
  context: RadixContext,
} as const;

type MenuKind = keyof typeof MENU_PARTS;

/**
 * What a menu does with a picked row that `movesFocus`: `after` keeps what
 * the row does until the menu has closed, and `onCloseAutoFocus` does it
 * then. The focus stays where the row put it; a row that put it nowhere (the
 * thread it opens is open already) leaves it to the menu, as any other row.
 * The row runs with the focus on the menu's button, so what it opens can give
 * the focus back there when it closes (`shell/shell-panel.tsx`).
 */
function useFocusMoved() {
  const waiting = useRef<(() => void) | null>(null);
  return {
    after: (run: () => void) => {
      waiting.current = run;
    },
    onCloseAutoFocus: (event: Event) => {
      const run = waiting.current;
      waiting.current = null;
      if (!run) return;
      const menu = event.target as HTMLElement;
      document
        .getElementById(menu.getAttribute("aria-labelledby") ?? "")
        ?.focus({ preventScroll: true });
      const was = document.activeElement;
      // Drawn at once, so what it opened has the focus by the next line.
      flushSync(run);
      if (document.activeElement !== was) event.preventDefault();
    },
  };
}

/** The rows of a menu, and of a list a row opens beside it. */
function MenuRows({
  entries,
  after,
  kind = "dropdown",
}: {
  entries: MenuEntries;
  /** Does what a picked row does once the menu has closed (`movesFocus`). */
  after: (run: () => void) => void;
  kind?: MenuKind;
}) {
  const host = useLayerHost();
  const menuClass = cn(MENU_CLASS, useFloatLayerClass());
  // Both families' parts take the same props; one set of names keeps the
  // rows below written once.
  const Parts = MENU_PARTS[kind] as typeof RadixDropdown;
  const resolved = typeof entries === "function" ? entries() : entries;
  // Destructive rows last under a line, whatever order they came in: one
  // list draws in one order on web and on the phone (#6446, #6681).
  return menuOrder(resolved).map((entry, index) =>
    entry === "separator" ? (
      <Parts.Separator
        key={entryKey(entry, index)}
        className={MENU_SEPARATOR_CLASS}
      />
    ) : entry.submenu ? (
      <Parts.Sub key={entryKey(entry, index)}>
        <Parts.SubTrigger
          {...pressAttributes(entry.track ?? entry.label)}
          disabled={entry.disabled}
          className={cn(
            MENU_ITEM_CLASS,
            "fr:text-text fr:data-[state=open]:bg-fill-active",
          )}
        >
          <EntryBody
            entry={{
              ...entry,
              trailing: <S.open aria-hidden="true" />,
            }}
          />
        </Parts.SubTrigger>
        <Parts.Portal container={host}>
          <Parts.SubContent
            sideOffset={float.submenuOffset}
            collisionPadding={float.edge}
            className={menuClass}
          >
            <MenuRows entries={entry.submenu} after={after} kind={kind} />
          </Parts.SubContent>
        </Parts.Portal>
      </Parts.Sub>
    ) : (
      <Parts.Item
        key={entryKey(entry, index)}
        {...pressAttributes(
          entry.track ?? entry.label,
          entry.disabled ? "greyed" : undefined,
        )}
        disabled={entry.disabled}
        data-warm={entry.opens}
        onSelect={
          entry.movesFocus ? () => after(entry.onSelect) : entry.onSelect
        }
        {...choiceProps(entry.checked)}
        className={cn(
          MENU_ITEM_CLASS,
          entry.danger ? "fr:text-bad" : "fr:text-text",
        )}
      >
        <EntryBody entry={entry} />
      </Parts.Item>
    ),
  );
}

/** A thing's menu under its button: the "..." of a row or a header. */
export function Menu({
  trigger,
  entries,
  label,
  align = "end",
  side = "bottom",
  head,
  open,
  onOpenChange,
  disabled,
}: {
  /** The button that opens it. It must take a ref and spread its props. */
  trigger: ReactNode;
  /**
   * Holds the menu shut. Set it here, not only on the trigger's button:
   * Radix opens on a pointer down, which some browsers still send to a
   * disabled button.
   */
  disabled?: boolean;
  entries: MenuEntries;
  /** What the menu is for, for a screen reader: "More for Calendar". */
  label?: string;
  align?: "start" | "center" | "end";
  /** Which side of its button it opens on: `top` for a menu at the foot. */
  side?: "top" | "bottom";
  /**
   * Whose menu it is, above its rows and a line: your name and address on
   * your own menu (R10MenuB). Never a title that names the menu.
   */
  head?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const host = useLayerHost();
  const menuClass = cn(MENU_CLASS, useFloatLayerClass());
  const moved = useFocusMoved();
  return (
    <RadixDropdown.Root open={open} onOpenChange={onOpenChange}>
      <RadixDropdown.Trigger asChild disabled={disabled}>
        {trigger}
      </RadixDropdown.Trigger>
      <RadixDropdown.Portal container={host}>
        <RadixDropdown.Content
          align={align}
          side={side}
          sideOffset={float.offset}
          collisionPadding={float.edge}
          aria-label={label}
          className={menuClass}
          onCloseAutoFocus={moved.onCloseAutoFocus}
        >
          {head ? (
            <>
              <div className="fr:px-2.5 fr:pt-1.5 fr:pb-1">{head}</div>
              <RadixDropdown.Separator className={MENU_SEPARATOR_CLASS} />
            </>
          ) : null}
          <MenuRows entries={entries} after={moved.after} />
        </RadixDropdown.Content>
      </RadixDropdown.Portal>
    </RadixDropdown.Root>
  );
}

/**
 * Where a right-click menu opens: its corner at the pointer, as Radix places
 * it, which only ever flips it to the pointer's other side. A phone-width
 * window often has room on neither, so there it opens under the pointer,
 * where Radix slides it across to stay in the window (#6398). Radix takes
 * these two, though its types leave them out.
 */
const UNDER_POINTER = { side: "bottom", align: "start" } as const;

/** A right-click menu's surface, mounted only while the menu is open. */
function ContextContent(props: ComponentProps<typeof RadixContext.Content>) {
  const narrow = useWholeWindowForm() === "rail";
  return (
    <RadixContext.Content
      collisionPadding={float.edge}
      {...(narrow ? UNDER_POINTER : {})}
      {...props}
    />
  );
}

/**
 * The same menu on right click. Wrap the row (or anything else the menu is
 * about); the wrapped element must take a ref and spread its props.
 */
export function ContextMenu({
  entries,
  label,
  children,
}: {
  entries: MenuEntries;
  label?: string;
  children: ReactNode;
}) {
  const host = useLayerHost();
  const menuClass = cn(MENU_CLASS, useFloatLayerClass());
  const moved = useFocusMoved();
  return (
    <RadixContext.Root>
      <RadixContext.Trigger asChild>{children}</RadixContext.Trigger>
      <RadixContext.Portal container={host}>
        <ContextContent
          aria-label={label}
          className={menuClass}
          onCloseAutoFocus={moved.onCloseAutoFocus}
        >
          <MenuRows entries={entries} after={moved.after} kind="context" />
        </ContextContent>
      </RadixContext.Portal>
    </RadixContext.Root>
  );
}

/**
 * The row that holds a menu's rare actions (R6Menu): "More", with the "..."
 * symbol, opening them beside it. Written here because this file is the only
 * one that draws the "..." (lint, `moreMenu`).
 */
export function moreEntry(entries: readonly MenuEntry[]): MenuEntry {
  return {
    label: CONTROL_WORDS.more,
    icon: <S.more />,
    onSelect: () => undefined,
    submenu: entries,
  };
}

/**
 * The "..." of a row or a header, with its menu: the visible way in to the
 * list a right click also opens. This file is the only one that draws it
 * (lint, `moreMenu`). An empty list draws nothing.
 */
export function MoreMenu({
  label,
  entries,
  size = "base",
  symbol = "more",
  onOpenChange,
}: {
  /** Named for its thing: `moreLabel("Calendar")` is "More for Calendar". */
  label: string;
  entries: MenuEntries;
  /**
   * "..." by default; a gear where the menu is your own settings, as your
   * Profile's is (Paul, 2026-12-14: "That should be a settings icon").
   */
  symbol?: "more" | "settings";
  /** As tall as an icon button: `base` (36), or `small` (32). */
  size?: Extract<ControlSize, "base" | "small">;
  /** Told as it opens and closes: a row keeps itself lit while it's open. */
  onOpenChange?: (open: boolean) => void;
}) {
  if (Array.isArray(entries) && entries.length === 0) return null;
  return (
    <Menu
      label={label}
      entries={entries}
      onOpenChange={onOpenChange}
      trigger={
        <IconButton
          label={label}
          word={symbol === "settings" ? label : CONTROL_WORDS.more}
          track={symbol === "settings" ? "Settings menu" : "More"}
          size={size}
        >
          {symbol === "settings" ? (
            <S.settings aria-hidden="true" />
          ) : (
            <S.more aria-hidden="true" />
          )}
        </IconButton>
      }
    />
  );
}

/** A row in a list a control opened: a menu's, or a picker's option. */
const PICKED_ROW =
  '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="option"]';

/**
 * The "..." a header too narrow for its controls folds some of them into
 * (#6763), as Slack's and Discord's phone web keep a conversation's name and
 * put the rest behind one overflow button. It opens the controls themselves
 * on a small floating row, in the header's order and in its folded forms: a
 * pane's symbol, a view picker, the page's own "...".
 *
 * The row closes once something is done in it: a press on one of its own
 * buttons, or a pick in a list one of them opened (a view, a menu's row),
 * since that list's press reaches here through React's tree from its
 * portal. Opening a list or a panel keeps it open under that. While a
 * control it holds is on (a kept draft), the "..." wears the on colour, so
 * the state is never hidden behind it.
 */
export function MoreTray({
  label,
  children,
}: {
  /** Named apart from the page's own "...": `moreControlsLabel(title)`. */
  label: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [on, setOn] = useState(false);
  const row = useRef<HTMLDivElement | null>(null);
  const openChange = (next: boolean) => {
    // What it holds unmounts as it closes: what was on is read first.
    if (!next) setOn(Boolean(row.current?.querySelector('[data-tone="on"]')));
    setOpen(next);
  };
  // After a press, once the press has been drawn: a control it turned on
  // is then read as on.
  const closeAfter = () => {
    setTimeout(() => openChange(false), 0);
  };
  const closeOnPress = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (event.currentTarget.contains(target)) {
      const button = target.closest("button");
      if (button && !button.hasAttribute("aria-haspopup")) closeAfter();
      return;
    }
    const picked = target.closest(PICKED_ROW);
    if (
      picked &&
      !picked.hasAttribute("aria-haspopup") &&
      picked.getAttribute("aria-disabled") !== "true"
    ) {
      closeAfter();
    }
  };
  const closeOnEnter = (event: KeyboardEvent<HTMLDivElement>) => {
    // A picker's list picks on Enter where the focus is, not on its row.
    const target = event.target;
    if (event.key !== "Enter" || !(target instanceof Element)) return;
    if (event.currentTarget.contains(target)) return;
    const list = target.closest("[cmdk-root]");
    if (list?.querySelector('[role="option"][aria-selected="true"]')) {
      closeAfter();
    }
  };
  return (
    <Popover
      track="menu: label"
      open={open}
      onOpenChange={openChange}
      align="end"
      width="content"
      padded={false}
      label={label}
      trigger={
        <IconButton
          label={label}
          word={CONTROL_WORDS.more}
          tone={on ? "on" : "plain"}
        >
          <S.more aria-hidden="true" />
        </IconButton>
      }
    >
      <div
        ref={row}
        className="fr:flex fr:items-center fr:gap-1 fr:p-1.5"
        onClick={closeOnPress}
        onKeyDown={closeOnEnter}
      >
        {children}
      </div>
    </Popover>
  );
}
