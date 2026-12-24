"use client";

import { usePathname, useRouter } from "next/navigation";
import { useHideSetup, useSetupRow, useSetupRowState } from "@repo/hooks";
import { SETUP_CHECKLIST_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import { FOCUS_INSIDE_CLASS } from "../ui/focus";
import { ContextMenu, type MenuEntry } from "../ui/menu";
import { pressAttributes } from "../ui/press-name";
import { ProgressRing } from "../ui/progress";
import { S } from "../ui/symbol";
import { tellNoticeAs } from "../ui/toast";
import { HomePlace } from "./home-place";
import { PAGE_PATHS } from "./pages";

const sayHide = tellNoticeAs("setup-row: line");

/** Hide first steps: the row's right click, and the page's dots. */
export function useHideSetupEntry(): MenuEntry {
  const hide = useHideSetup(sayHide);
  return {
    label: SETUP_CHECKLIST_WORDS.hide,
    icon: <S.hide />,
    onSelect: hide,
  };
}

/**
 * The officer setup checklist over the sidebar's channels (#6563, as drawn
 * 12-21): one row with how far along it is, which opens its page. When it
 * shows is `useSetupRow`'s, one rule with the phone.
 */
export function SetupRow() {
  const router = useRouter();
  const open = usePathname() === PAGE_PATHS.setup;
  const row = useSetupRow({ pageOpen: open });
  const hide = useHideSetupEntry();
  const state = useSetupRowState();
  if (!row) {
    return (
      <HomePlace part="setup" state={state}>
        {null}
      </HomePlace>
    );
  }
  return (
    <HomePlace part="setup" state={state}>
      <ContextMenu entries={[hide]} label={row.title}>
        <button
          type="button"
          {...pressAttributes("Setup")}
          aria-current={open ? "page" : undefined}
          onClick={() => router.push(PAGE_PATHS.setup)}
          className={cn(
            "fr:flex fr:w-full fr:min-w-0 fr:shrink-0 fr:cursor-pointer fr:items-center fr:gap-2.5 fr:rounded-control fr:border-0 fr:px-3 fr:py-1.5 fr:text-left fr:transition-colors",
            open ? "fr:bg-held" : "fr:bg-fill-hover fr:hover:bg-fill-active",
            FOCUS_INSIDE_CLASS,
          )}
        >
          <ProgressRing
            className="fr:shrink-0"
            share={row.list.done / row.list.total}
            size={RING}
            line={RING_LINE}
            trackClass="fr:stroke-line-strong"
            fillClass="fr:stroke-accent-primary"
          />
          <span className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col">
            <span className="fr:truncate fr:text-label fr:font-semibold fr:text-text">
              <EmojiText text={row.title} />
            </span>
            <span className="fr:truncate fr:text-meta fr:text-text-muted">
              {row.list.progress}
            </span>
          </span>
        </button>
      </ContextMenu>
    </HomePlace>
  );
}

const RING = 20;
const RING_LINE = 3;
