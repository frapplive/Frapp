"use client";

import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
} from "react";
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
 * The open row stays in sight as they go, and has the focus when it closes. A
 * record opened from anywhere else (the sidebar, the record beside it) leaves
 * the list where it is, and its row has the focus only if what opened it
 * can't.
 */

/** Marks the list whose rows are stepped through. */
const LIST = "data-list-steps";

type Step = { link: HTMLElement; record: OpenRecord; href: string };

/** Whether what was pressed is in a list that is stepped through. */
export const inStepList = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest(`[${LIST}]`) !== null;

/** The rows of these kinds in `list`, top to bottom as drawn, each once. */
function drawn(list: string, kinds: readonly RecordKind[]): Step[] {
  const seen = new Set<string>();
  return [
    ...document.querySelectorAll<HTMLElement>(
      `[${LIST}="${CSS.escape(list)}"] a[href]`,
    ),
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
  const list = useId();
  const open = useOpenRecord();
  const key = open && kinds.includes(open.kind) ? open.key : null;
  const frame = usePaneFrame();
  const steps = key !== null && frame?.taken === true;

  /** What is opened next is this list's own: a row pressed, or a step. */
  const ours = useRef(false);
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    const by =
      event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : null;
    if (by === null || isTextEntry(event.target) || somethingOver()) return;
    if (!inStepList(event.target) && !isNowhere(event.target)) return;
    const rows = drawn(list, kinds);
    const at = rows.findIndex(({ record }) => record.key === key);
    const next = at === -1 ? undefined : rows[at + by];
    if (!next) return;
    event.preventDefault();
    // A step takes this one's place, so Back leaves in one press.
    ours.current = true;
    showInstead(next.href);
  });
  useEffect(() => {
    if (!steps) return;
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [steps]);

  useEffect(() => {
    // Enter on a link is a click too, and one in Find is a key alone.
    const onPress = ({ target }: Event) => {
      ours.current =
        target instanceof Element &&
        target.closest(`[${LIST}]`)?.getAttribute(LIST) === list;
    };
    const onAnyKey = () => {
      ours.current = false;
    };
    window.addEventListener("click", onPress, true);
    window.addEventListener("keydown", onAnyKey, true);
    return () => {
      window.removeEventListener("click", onPress, true);
      window.removeEventListener("keydown", onAnyKey, true);
    };
  }, [list]);

  const last = useRef<string | null>(null);
  /** The open record is one this list opened, so the focus is its row's. */
  const followed = useRef(false);
  const onOpen = useEffectEvent((was: string | null) => {
    const shown = key ?? was;
    if (shown === null) return;
    const follows = ours.current;
    ours.current = false;
    const row = drawn(list, kinds).find(
      ({ record }) => record.key === shown,
    )?.link;
    if (key !== null) {
      followed.current = follows;
      if (follows) scrollWithin(row ?? null);
      return;
    }
    const focusRow = () => {
      if (isNowhere(document.activeElement))
        row?.focus({ preventScroll: true });
    };
    if (followed.current) focusRow();
    // What opened it from elsewhere has the focus back first (`useFocusBack`).
    else queueMicrotask(focusRow);
  });
  useLayoutEffect(() => {
    onOpen(last.current);
    last.current = key;
  }, [key]);

  return { [LIST]: list };
}
