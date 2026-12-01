"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

/**
 * Below this viewport a submenu opens inside its menu, in place of the menu's
 * rows, with a Back row at the top, as Linear's and Slack's menus do on a
 * phone (#6350 for the Filter menu, #6363 for every menu). A submenu beside a
 * 240px menu needs about twice that, and at 375px neither side has it: Radix
 * flips a submenu left or right but never below, so it opened half off the
 * edge. The viewport, not the menu, decides, because Radix places a submenu
 * against the viewport.
 *
 * `dropdown-menu.tsx` and `context-menu.tsx` both build on this, so every
 * menu on web drills in the same way without its caller doing anything but
 * naming each submenu (`label`, which the Back row reads).
 */
export const MENU_IN_PLACE_QUERY = "(max-width: 639px)";

type Chain = readonly string[];

type Drill = {
  /** Submenus open in place, at phone widths. */
  inPlace: boolean;
  /** The submenus open in place, outermost first. */
  path: Chain;
  /** Where an open submenu's rows are drawn: the top of the menu. */
  slot: HTMLElement | null;
  open: (chain: Chain) => void;
  back: () => void;
  /** Steps out of a submenu that has gone (its row left the menu). */
  forget: (id: string) => void;
  trigger: (id: string, element: HTMLElement | null) => void;
  panel: (id: string, element: HTMLElement | null) => void;
  escape: (
    id: string,
    handler: ((event: KeyboardEvent) => void) | null,
  ) => void;
};

const DrillContext = React.createContext<Drill | null>(null);
/** The submenus around a row, outermost first; empty in the menu itself. */
const ChainContext = React.createContext<Chain>([]);

type Sub = { id: string; label: string; chain: Chain };
const SubContext = React.createContext<Sub | null>(null);

/** The menu's Escape, which steps back out of a submenu open in place. */
export type MenuEscape = React.MutableRefObject<
  ((event: KeyboardEvent) => void) | null
>;

function startsWith(path: Chain, chain: Chain) {
  return chain.every((id, index) => path[index] === id);
}

/**
 * Wraps a menu's content (each primitive's `*MenuContent` renders it inside
 * the Radix content, so it unmounts, and starts from the rows again, whenever
 * the menu closes). In place, it draws a slot that an open submenu's rows
 * portal into, and hides the menu's own rows under it; otherwise it draws its
 * children as they are.
 *
 * Hidden rows stay mounted, so a submenu keeps the state it holds (a filter's
 * query). Radix's arrow keys skip them, since focusing a `display: none` row
 * does nothing and Radix moves on to the next; its typeahead tries only one
 * row, so an open panel runs its own (`MenuDrillContent`).
 */
export function MenuDrillRoot({
  escapeRef,
  children,
}: {
  escapeRef: MenuEscape;
  children: React.ReactNode;
}) {
  const inPlace = useMediaQuery(MENU_IN_PLACE_QUERY);
  const [path, setPath] = React.useState<Chain>([]);
  const [slot, setSlot] = React.useState<HTMLElement | null>(null);
  // Crossing the breakpoint drops a drill-in, so turning a phone back doesn't
  // bring back a submenu the person left.
  const [wasInPlace, setWasInPlace] = React.useState(inPlace);
  if (wasInPlace !== inPlace) {
    setWasInPlace(inPlace);
    setPath([]);
  }

  // Where each submenu's row and rows are, and what its Escape does. Written
  // from ref callbacks and effects, read from handlers; never during render.
  const [triggers] = React.useState(() => new Map<string, HTMLElement>());
  const [panels] = React.useState(() => new Map<string, HTMLElement>());
  const [escapes] = React.useState(
    () => new Map<string, (event: KeyboardEvent) => void>(),
  );

  // Stable, so a submenu's unmount cleanup runs once, when it really goes.
  const forget = React.useCallback((id: string) => {
    setPath((current) => {
      const at = current.indexOf(id);
      return at < 0 ? current : current.slice(0, at);
    });
  }, []);

  const drill = React.useMemo<Drill>(() => {
    const register =
      <T,>(map: Map<string, T>) =>
      (id: string, value: T | null) => {
        if (value) map.set(id, value);
        else map.delete(id);
      };
    return {
      inPlace,
      path,
      slot,
      // The rows swap under the focused row, so focus follows: going in, to
      // the search field, else the option that's on, else the first row.
      open: (chain) => {
        setPath(chain);
        const id = chain[chain.length - 1];
        requestAnimationFrame(() => {
          const panel = id ? panels.get(id) : undefined;
          const target =
            panel?.querySelector<HTMLElement>("input") ??
            panel?.querySelector<HTMLElement>(
              '[role="menuitemradio"][data-state="checked"]',
            ) ??
            panel?.querySelector<HTMLElement>(
              '[role^="menuitem"]:not([data-menu-back]):not([data-disabled])',
            );
          target?.focus();
        });
      },
      // Coming back, to the row the submenu opened from.
      back: () => {
        const from = path[path.length - 1];
        setPath(path.slice(0, -1));
        requestAnimationFrame(() => {
          if (from) triggers.get(from)?.focus();
        });
      },
      forget,
      trigger: register(triggers),
      panel: register(panels),
      escape: register(escapes),
    };
  }, [inPlace, path, slot, forget, triggers, panels, escapes]);

  // Escape steps back out of a submenu open in place before it closes the
  // menu, as a submenu's own Escape does. The submenu hears it first, so a
  // search field can clear its query instead.
  React.useLayoutEffect(() => {
    escapeRef.current = (event) => {
      const id = drill.path[drill.path.length - 1];
      if (!drill.inPlace || !id) return;
      escapes.get(id)?.(event);
      if (!event.defaultPrevented) drill.back();
      event.preventDefault();
    };
    return () => {
      escapeRef.current = null;
    };
  }, [drill, escapes, escapeRef]);

  if (!inPlace) return children;
  return (
    <DrillContext.Provider value={drill}>
      <div ref={setSlot} />
      <div hidden={path.length > 0}>{children}</div>
    </DrillContext.Provider>
  );
}

/**
 * A submenu's state, for each primitive's `*MenuSub`. `label` names the
 * submenu on its Back row when it opens in place ("Status", "Notifications").
 * `onOpenChange` hears an in-place submenu open and close as it would hear a
 * Radix one.
 */
export function MenuDrillSub({
  label,
  onOpenChange,
  children,
}: {
  label: string;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
}) {
  const id = React.useId();
  const parent = React.useContext(ChainContext);
  const drill = React.useContext(DrillContext);
  const chain = React.useMemo(() => [...parent, id], [parent, id]);
  const sub = React.useMemo(() => ({ id, label, chain }), [id, label, chain]);

  const isOpen = !!drill?.inPlace && startsWith(drill.path, chain);
  const wasOpen = React.useRef(isOpen);
  React.useEffect(() => {
    if (wasOpen.current === isOpen) return;
    wasOpen.current = isOpen;
    onOpenChange?.(isOpen);
  }, [isOpen, onOpenChange]);

  // A submenu that leaves the menu while open (a filter whose options ran
  // out) takes the person back to the rows, not to an empty menu.
  const forget = drill?.forget;
  React.useEffect(() => () => forget?.(id), [forget, id]);

  return <SubContext.Provider value={sub}>{children}</SubContext.Provider>;
}

/**
 * The menu's Escape, for each primitive's `*MenuContent`: steps out of a
 * submenu open in place first, and hands the caller's own handler only an
 * Escape that would close the menu.
 */
export function useMenuEscape(
  onEscapeKeyDown: ((event: KeyboardEvent) => void) | undefined,
) {
  const escapeRef: MenuEscape = React.useRef(null);
  const handle = (event: KeyboardEvent) => {
    escapeRef.current?.(event);
    if (!event.defaultPrevented) onEscapeKeyDown?.(event);
  };
  return { escapeRef, onEscapeKeyDown: handle };
}

type RadixSub = React.ComponentType<{
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children?: React.ReactNode;
}>;

/**
 * A primitive's `*MenuSub` from its Radix `Sub`: Radix's beside the menu, a
 * `MenuDrillSub` alone in place. `label` names the submenu on its Back row.
 */
export function createMenuSub(Sub: RadixSub) {
  function MenuSub({
    label,
    children,
    onOpenChange,
    ...props
  }: React.ComponentProps<RadixSub> & {
    /** The submenu's name, on its Back row when it opens in place. */
    label: string;
  }) {
    const inPlace = useMenuInPlace();
    const sub = (
      <MenuDrillSub label={label} onOpenChange={onOpenChange}>
        {children}
      </MenuDrillSub>
    );
    if (inPlace) return sub;
    return (
      <Sub {...props} onOpenChange={onOpenChange}>
        {sub}
      </Sub>
    );
  }
  return MenuSub;
}

/** Whether submenus open in place in this menu. */
export function useMenuInPlace() {
  return !!React.useContext(DrillContext)?.inPlace;
}

function useDrillSub() {
  const drill = React.useContext(DrillContext);
  const sub = React.useContext(SubContext);
  if (!drill || !sub) {
    throw new Error("A submenu in place needs its menu and its Sub around it");
  }
  return { drill, sub };
}

function assignRef<T>(ref: React.ForwardedRef<T>, value: T | null) {
  if (typeof ref === "function") ref(value);
  else if (ref) ref.current = value;
}

/** The row each primitive draws: its own `*MenuItem`, Radix-scoped to it. */
type MenuRow = React.ForwardRefExoticComponent<
  Omit<React.HTMLAttributes<HTMLDivElement>, "onSelect"> & {
    disabled?: boolean;
    textValue?: string;
    onSelect?: (event: Event) => void;
  } & React.RefAttributes<HTMLDivElement>
>;
type MenuRule = React.ComponentType<{ className?: string }>;

/**
 * A submenu's row, in place: an ordinary row that drills in on a click,
 * Enter, Space or Right arrow, with the chevron a submenu row draws.
 */
export const MenuDrillTrigger = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & {
    row: MenuRow;
    disabled?: boolean;
    textValue?: string;
    /** Drawn between the label and the chevron ("Muted"). */
    detail?: React.ReactNode;
  }
>(({ row: Row, children, detail, onKeyDown, ...props }, ref) => {
  const { drill, sub } = useDrillSub();
  return (
    <Row
      {...props}
      ref={(element) => {
        assignRef(ref, element);
        drill.trigger(sub.id, element);
      }}
      onSelect={(event) => {
        event.preventDefault();
        drill.open(sub.chain);
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (event.defaultPrevented || event.key !== "ArrowRight") return;
        event.preventDefault();
        drill.open(sub.chain);
      }}
    >
      {children}
      {detail}
      <ChevronRight
        aria-hidden="true"
        className={cn("text-muted-foreground", !detail && "ml-auto")}
      />
    </Row>
  );
});
MenuDrillTrigger.displayName = "MenuDrillTrigger";

/**
 * A submenu's rows, in place: drawn at the top of the menu while the submenu
 * is open, under a Back row named for it. Left arrow and the Back row go back
 * a level; Escape does too (`MenuDrillRoot`), after this submenu's own
 * `onEscapeKeyDown`. A nested submenu draws its own panel in the same slot,
 * and this one hides under it. The panel takes the menu's width: a width
 * meant for a submenu beside the menu would leave its rows short of the
 * menu's edge.
 */
export function MenuDrillContent({
  row: Row,
  rule: Rule,
  onEscapeKeyDown,
  children,
}: {
  row: MenuRow;
  rule: MenuRule;
  onEscapeKeyDown?: (event: KeyboardEvent) => void;
  children?: React.ReactNode;
}) {
  const { drill, sub } = useDrillSub();
  const open = startsWith(drill.path, sub.chain);
  const top = open && drill.path.length === sub.chain.length;

  React.useLayoutEffect(() => {
    drill.escape(sub.id, onEscapeKeyDown ?? null);
    return () => drill.escape(sub.id, null);
  }, [drill, sub.id, onEscapeKeyDown]);

  if (!open || !drill.slot) return null;
  return createPortal(
    <ChainContext.Provider value={sub.chain}>
      <div
        ref={(element) => drill.panel(sub.id, element)}
        data-menu-drill-panel=""
        hidden={!top}
        onKeyDown={(event) => {
          // A nested panel is this one's child in React's tree, so its keys
          // bubble here too once it has handled them.
          if (event.defaultPrevented) return;
          if (event.key === "ArrowLeft") {
            event.preventDefault();
            drill.back();
            return;
          }
          if (isTypeahead(event)) {
            // Radix's typeahead counts the menu's hidden rows and focuses
            // only its first match, so a letter one of them starts with would
            // go nowhere. This one searches the open panel alone.
            event.preventDefault();
            event.stopPropagation();
            typeahead(event.currentTarget, event.key);
          }
        }}
      >
        <Row
          data-menu-back=""
          aria-label={`Back from ${sub.label}`}
          className="font-medium"
          onSelect={(event) => {
            event.preventDefault();
            drill.back();
          }}
        >
          <ChevronLeft className="text-muted-foreground" aria-hidden="true" />
          {sub.label}
        </Row>
        <Rule />
        {children}
      </div>
    </ChainContext.Provider>,
    drill.slot,
  );
}

/** A letter typed on a row, not in a field and not a shortcut. */
function isTypeahead(event: React.KeyboardEvent) {
  const target = event.target as HTMLElement;
  return (
    event.key.length === 1 &&
    event.key !== " " &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !target.closest("input, textarea, [contenteditable]")
  );
}

/** Focuses the panel's next row, after the focused one, that starts with `key`. */
function typeahead(panel: HTMLElement, key: string) {
  const rows = Array.from(
    panel.querySelectorAll<HTMLElement>(
      '[role^="menuitem"]:not([data-disabled])',
    ),
  ).filter((row) => row.closest("[data-menu-drill-panel]") === panel);
  const from = rows.indexOf(document.activeElement as HTMLElement);
  const wrapped = [...rows.slice(from + 1), ...rows.slice(0, from + 1)];
  const letter = key.toLowerCase();
  wrapped
    .find((row) =>
      (row.textContent ?? "").trim().toLowerCase().startsWith(letter),
    )
    ?.focus();
}
