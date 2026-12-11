import { useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";

import { Icon } from "./icon.js";

export interface MenuItem {
  /** What pressing it does: "Start now", "Remove". */
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** True when it opens another page: it carries the ↗ mark, so it never reads as a press that acts here (#7467). */
  leaves?: boolean;
}

/**
 * A ⋮ button that opens a short list of what can be done to one row (#7353). The list is a menu: the arrow keys move
 * between its items, Escape or a press anywhere else closes it, and the focus goes back to the ⋮ when it closes.
 * `label` names the row, so a screen reader hears which row's menu it is.
 */
export function Menu({ label, items }: { label: string; items: readonly MenuItem[] }) {
  const [open, setOpen] = useState(false);
  // Where the ⋮ is: the list is drawn fixed beside it, so a row's rounded group (overflow hidden) never cuts it off.
  const [at, setAt] = useState<{ top: number; bottom: number; right: number } | null>(null);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const entries = () => [...(box.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])];

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };

  // Placed before it is painted, so it never shows where it was not meant to be.
  useLayoutEffect(() => {
    if (!open || !at || !list.current) return;
    const style = list.current.style;
    style.right = `${at.right}px`;
    // Under the ⋮ when it fits; above it near the bottom of the screen, where scrolling to it would close it.
    const below = at.bottom + 4;
    if (below + list.current.offsetHeight > window.innerHeight && at.top - 4 - list.current.offsetHeight >= 0) style.bottom = `${window.innerHeight - at.top + 4}px`;
    else style.top = `${below}px`;
  }, [open, at]);

  useEffect(() => {
    if (!open) return;
    // Without preventScroll, focusing an item in the fixed list makes Chrome fire a scroll on a long page (the MCP gateway),
    // which closes the list it just opened (#7403 click-through).
    entries()[0]?.focus({ preventScroll: true });
    const away = (event: PointerEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    // A list drawn where the ⋮ was would float loose once the page scrolls or resizes: it closes instead.
    const gone = () => setOpen(false);
    document.addEventListener("pointerdown", away);
    window.addEventListener("scroll", gone, true);
    window.addEventListener("resize", gone);
    return () => {
      document.removeEventListener("pointerdown", away);
      window.removeEventListener("scroll", gone, true);
      window.removeEventListener("resize", gone);
    };
  }, [open]);

  const keys = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close(true);
      return;
    }
    if (event.key === "Tab") {
      close(false);
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const all = entries();
    const here = all.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? all.length - 1 : (here + (event.key === "ArrowDown" ? 1 : -1) + all.length) % all.length;
    all[next]?.focus({ preventScroll: true });
  };

  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!box.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
  };

  if (!items.length) return null;
  return (
    <div className="rmenu" ref={box} onKeyDown={open ? keys : undefined} onBlur={open ? onBlur : undefined}>
      <button
        ref={button}
        type="button"
        className="mn"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          const rect = button.current?.getBoundingClientRect();
          setAt(rect ? { top: rect.top, bottom: rect.bottom, right: Math.max(8, window.innerWidth - rect.right) } : null);
          setOpen((was) => !was);
        }}
      >
        <Icon name="kebab" />
      </button>
      {open ? (
        <div className="mnl" role="menu" id={id} aria-label={label} ref={list}>
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              disabled={item.disabled}
              onClick={() => {
                close(true);
                item.onPress();
              }}
            >
              {item.label}
              {item.leaves ? <Icon name="out" className="mno" /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
