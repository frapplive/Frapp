"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import { scrollWithin } from "@repo/ui/web/scroll-within";
import { isTextEntry } from "@repo/ui/web/text-entry";
import { somethingOver, usePaneFrame } from "../ui/pane-frame";
import { recordAt, type OpenRecord, type RecordKind } from "./opens-as";
import { showInstead, useOpenRecord } from "./use-address";

/**
 * Up and Down through a list with one of its rows open beside it, as Linear
 * and Superhuman step through theirs: the row above or below in the list as
 * it is drawn, so they follow its sorting, its sections and Show all.
 *
 * They act while nothing else has the keys: the press is in the list or on
 * nothing at all, with no menu, dialog or toast open and no key held with it.
 * The open row stays in sight as they go, and when it closes, focus is back
 * on its row, where it fell off.
 */

/** Marks the list whose rows are stepped through. */
const LIST = "data-list-steps";

type Step = { link: HTMLElement; record: OpenRecord; href: string };

/** The list's rows of these kinds, top to bottom as drawn, each once. */
function drawn(kinds: readonly RecordKind[]): Step[] {
  const seen = new Set<string>();
  return [
    ...document.querySelectorAll<HTMLElement>(`[${LIST}] a[href]`),
  ].flatMap((link) => {
    const href = link.getAttribute("href")!;
    const record = href.startsWith("/") ? recordAt(href) : null;
    if (!record || !kinds.includes(record.kind) || seen.has(record.key)) {
      return [];
    }
    seen.add(record.key);
    return [{ link, record, href }];
  });
}

const isNowhere = (target: EventTarget | null) =>
  target === null || target === document.body;

/** Spread on the list's pane. `kinds`: what its rows open. */
export function useListSteps(
  kinds: readonly RecordKind[],
): Record<string, string> {
  const open = useOpenRecord();
  const key = open && kinds.includes(open.kind) ? open.key : null;
  const frame = usePaneFrame();
  const steps = key !== null && frame?.taken === true;

  const stepping = useRef(false);
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    const by =
      event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : null;
    if (by === null || isTextEntry(event.target) || somethingOver()) return;
    const inList =
      event.target instanceof Element && event.target.closest(`[${LIST}]`);
    if (!inList && !isNowhere(event.target)) return;
    const rows = drawn(kinds);
    const at = rows.findIndex(({ record }) => record.key === key);
    const next = at === -1 ? undefined : rows[at + by];
    if (!next) return;
    event.preventDefault();
    // A step takes this one's place, so Back leaves in one press.
    stepping.current = true;
    showInstead(next.href);
  });
  useEffect(() => {
    if (!steps) return;
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [steps]);

  const last = useRef<string | null>(null);
  const onOpen = useEffectEvent((was: string | null) => {
    const shown = key ?? was;
    if (shown === null) return;
    const row = drawn(kinds).find(({ record }) => record.key === shown)?.link;
    // One opened from the record beside it leaves the list where it is.
    const follows = was === null || stepping.current;
    stepping.current = false;
    if (key !== null) {
      if (follows) scrollWithin(row ?? null);
    } else if (isNowhere(document.activeElement)) row?.focus();
  });
  useLayoutEffect(() => {
    onOpen(last.current);
    last.current = key;
  }, [key]);

  return { [LIST]: "" };
}
