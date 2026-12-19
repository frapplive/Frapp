import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import {
  SETTINGS_SEARCHED_EVENT,
  settingsSearchedProperties,
  type SettingsMatchGroup,
  type SettingsSearchOpened,
} from "./settings-pages";

type Send = (
  name: string,
  properties: Record<string, string | number | boolean | null>,
) => void;

/**
 * Reports each Settings search once it ends (`SETTINGS_SEARCHED_EVENT`):
 * call the returned function with what was opened, and a search that is
 * cleared, cancelled or left is reported as opening nothing. The phone's
 * lists and web's window both report through here, with their own `send`
 * (the app's analytics `track`, which keeps the chapter's opt-out).
 */
export function useSettingsSearchReport(input: {
  typed: string;
  found: readonly SettingsMatchGroup[] | null;
  surface: "list" | "window";
  send: Send | null | undefined;
}): (opened: SettingsSearchOpened) => void {
  const { typed, found, surface } = input;
  const send = useRef(input.send);
  useLayoutEffect(() => {
    send.current = input.send;
  }, [input.send]);
  // The search in progress: its last words and finds, and whether a find
  // was opened from it. The phone keeps its results up under the page a
  // find opens, so a member can come back and open another: each open is
  // reported, and clearing it afterwards adds no "nothing".
  const open = useRef<{
    query: string;
    groups: readonly SettingsMatchGroup[];
    opened: boolean;
  } | null>(null);

  const report = useCallback(
    (opened: SettingsSearchOpened) => {
      const search = open.current;
      if (!search) return;
      if (opened.kind === "none") {
        open.current = null;
        if (search.opened) return;
      } else {
        search.opened = true;
      }
      send.current?.(
        SETTINGS_SEARCHED_EVENT,
        settingsSearchedProperties({
          query: search.query,
          groups: search.groups,
          opened,
          surface,
        }),
      );
    },
    [surface],
  );

  useEffect(() => {
    if (typed.trim() && found) {
      // New words are a new search; the same ones keep what was opened.
      const same = open.current?.query === typed;
      open.current = {
        query: typed,
        groups: found,
        opened: same ? open.current!.opened : false,
      };
    } else {
      // Cleared or cancelled: the search ended on nothing.
      report({ kind: "none" });
    }
  }, [typed, found, report]);

  // Left with words still in the field.
  useEffect(() => () => report({ kind: "none" }), [report]);

  return report;
}
