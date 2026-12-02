"use client";

import * as RadixContext from "@radix-ui/react-context-menu";
import * as RadixDropdown from "@radix-ui/react-dropdown-menu";
import { Check, ChevronRight, Ellipsis } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./cn";
import { IconButton } from "./icon-button";
import { useLayerHost } from "./layer-host";
import { FLOAT_ENTER_CLASS, FLOAT_SURFACE_CLASS } from "./popover";

/**
 * The one action menu (rulebook § 9): a short list on a solid floating
 * layer, never glass. A thing's menu is written once, as a list of entries,
 * and drawn twice: under its "..." button (`Menu`) and on right click
 * (`ContextMenu`), so the right click always opens the same menu and is
 * never the only way in (principles 15 and 22).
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
      /** Its symbol. Required: a symbol on every row. */
      icon: ReactNode;
      onSelect: () => void;
      /** A second, quieter line under the label. */
      detail?: string;
      /** At the trailing edge: a shortcut, or an arrow for "opens elsewhere". */
      trailing?: ReactNode;
      /** Destroys something: red, and last. */
      danger?: boolean;
      /** Can't be done right now. */
      disabled?: boolean;
      /** A row that is a choice, and is the one chosen. */
      checked?: boolean;
      /**
       * The row opens a second, short list beside it instead of doing
       * something: the chapters to switch to, the statuses to set. It draws
       * its own arrow, and `onSelect` is not called.
       */
      submenu?: readonly MenuEntry[];
    };

const MENU_CLASS = cn(
  FLOAT_SURFACE_CLASS,
  FLOAT_ENTER_CLASS,
  "fr:w-menu fr:p-1.5",
);

const MENU_ITEM_CLASS =
  "fr:flex fr:min-h-menu-row fr:cursor-pointer fr:items-center fr:gap-2.5 fr:rounded-tile fr:px-2.5 fr:py-1.5 fr:text-label fr:font-medium fr:outline-none fr:select-none fr:data-[highlighted]:bg-fill-active fr:data-[disabled]:cursor-default fr:data-[disabled]:text-text-off";

const MENU_SEPARATOR_CLASS = "fr:mx-1 fr:my-1.5 fr:h-px fr:bg-line";

/** What is inside a row, the same in both menus. */
function EntryBody({ entry }: { entry: Exclude<MenuEntry, "separator"> }) {
  return (
    <>
      <span
        aria-hidden="true"
        className={cn(
          "fr:grid fr:size-icon fr:shrink-0 fr:place-items-center fr:[&>svg]:size-4.5",
          entry.danger ? "fr:text-bad" : "fr:text-text-muted",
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
        <Check aria-hidden="true" className="fr:size-icon-small fr:shrink-0" />
      ) : null}
      {entry.trailing ? (
        <span className="fr:flex fr:shrink-0 fr:text-small fr:text-text-faint fr:[&>svg]:size-icon-small">
          {entry.trailing}
        </span>
      ) : null}
    </>
  );
}

const entryKey = (entry: MenuEntry, index: number) =>
  entry === "separator" ? `separator-${index}` : entry.label;

/** The rows of a menu, and of a list a row opens beside it. */
function MenuRows({ entries }: { entries: readonly MenuEntry[] }) {
  const host = useLayerHost();
  return entries.map((entry, index) =>
    entry === "separator" ? (
      <RadixDropdown.Separator
        key={entryKey(entry, index)}
        className={MENU_SEPARATOR_CLASS}
      />
    ) : entry.submenu ? (
      <RadixDropdown.Sub key={entryKey(entry, index)}>
        <RadixDropdown.SubTrigger
          disabled={entry.disabled}
          className={cn(
            MENU_ITEM_CLASS,
            "fr:text-text fr:data-[state=open]:bg-fill-active",
          )}
        >
          <EntryBody
            entry={{
              ...entry,
              trailing: <ChevronRight aria-hidden="true" />,
            }}
          />
        </RadixDropdown.SubTrigger>
        <RadixDropdown.Portal container={host}>
          <RadixDropdown.SubContent
            sideOffset={8}
            collisionPadding={12}
            className={MENU_CLASS}
          >
            <MenuRows entries={entry.submenu} />
          </RadixDropdown.SubContent>
        </RadixDropdown.Portal>
      </RadixDropdown.Sub>
    ) : (
      <RadixDropdown.Item
        key={entryKey(entry, index)}
        disabled={entry.disabled}
        onSelect={entry.onSelect}
        className={cn(
          MENU_ITEM_CLASS,
          entry.danger ? "fr:text-bad" : "fr:text-text",
        )}
      >
        <EntryBody entry={entry} />
      </RadixDropdown.Item>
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
}: {
  /** The button that opens it. It must take a ref and spread its props. */
  trigger: ReactNode;
  entries: readonly MenuEntry[];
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
  return (
    <RadixDropdown.Root open={open} onOpenChange={onOpenChange}>
      <RadixDropdown.Trigger asChild>{trigger}</RadixDropdown.Trigger>
      <RadixDropdown.Portal container={host}>
        <RadixDropdown.Content
          align={align}
          side={side}
          sideOffset={6}
          collisionPadding={12}
          aria-label={label}
          className={MENU_CLASS}
        >
          {head ? (
            <>
              <div className="fr:px-2.5 fr:pt-1.5 fr:pb-1">{head}</div>
              <RadixDropdown.Separator className={MENU_SEPARATOR_CLASS} />
            </>
          ) : null}
          <MenuRows entries={entries} />
        </RadixDropdown.Content>
      </RadixDropdown.Portal>
    </RadixDropdown.Root>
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
  entries: readonly MenuEntry[];
  label?: string;
  children: ReactNode;
}) {
  const host = useLayerHost();
  return (
    <RadixContext.Root>
      <RadixContext.Trigger asChild>{children}</RadixContext.Trigger>
      <RadixContext.Portal container={host}>
        <RadixContext.Content
          collisionPadding={12}
          aria-label={label}
          className={MENU_CLASS}
        >
          {entries.map((entry, index) =>
            entry === "separator" ? (
              <RadixContext.Separator
                key={entryKey(entry, index)}
                className={MENU_SEPARATOR_CLASS}
              />
            ) : (
              <RadixContext.Item
                key={entryKey(entry, index)}
                disabled={entry.disabled}
                onSelect={entry.onSelect}
                className={cn(
                  MENU_ITEM_CLASS,
                  entry.danger ? "fr:text-bad" : "fr:text-text",
                )}
              >
                <EntryBody entry={entry} />
              </RadixContext.Item>
            ),
          )}
        </RadixContext.Content>
      </RadixContext.Portal>
    </RadixContext.Root>
  );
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
}: {
  /** Named for its thing: `moreLabel("Calendar")` is "More for Calendar". */
  label: string;
  entries: readonly MenuEntry[];
  size?: "base" | "small";
}) {
  if (entries.length === 0) return null;
  return (
    <Menu
      label={label}
      entries={entries}
      trigger={
        <IconButton label={label} size={size}>
          <Ellipsis aria-hidden="true" />
        </IconButton>
      }
    />
  );
}
