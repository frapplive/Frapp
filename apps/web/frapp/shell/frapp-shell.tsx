"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { CSSProperties, ReactNode } from "react";
import {
  Calendar,
  Ellipsis,
  FolderClosed,
  MessageCircle,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import {
  newFrappFailureCopy,
  useCurrentChapter,
  useSetNewFrappPreview,
} from "@repo/hooks";
import {
  chapterAccentVars,
  readChapterAccent,
} from "@repo/chapter-theme/accent-vars";
import { realPathFor, writeNewFrappCookie } from "../preview.js";

/**
 * The new Frapp's web shell, empty (cutover Stage 0, #6443): the glass
 * sidebar of the picked shell boards (`spec/ui/reference/app/R10*`, R15Shell)
 * with the web sidebar Paul ruled on 2026-11-30 (Messages, Calendar,
 * Resources, More), and a solid pane floating beside it for the page.
 *
 * Only Messages is built so far. The other rows open the current app's page
 * until their stage lands, and the foot row turns the preview off. Stage 1
 * rebuilds this from the new components (the chapter's name and mark at the
 * top, your menu at the foot).
 */
const ROWS: readonly { label: string; href: string; icon: LucideIcon }[] = [
  { label: "Messages", href: "/messages", icon: MessageCircle },
  { label: "Calendar", href: "/events", icon: Calendar },
  { label: "Resources", href: "/documents", icon: FolderClosed },
  { label: "More", href: "/members", icon: Ellipsis },
];

export function FrappShell({ children }: { children: ReactNode }) {
  const pathname = realPathFor(usePathname());
  // The chapter's own colour, by role, over the house default the stylesheet
  // carries. Either key set a stored palette can hold is read (#6444).
  const accent = readChapterAccent(useCurrentChapter().data?.theme_palette);
  return (
    <div
      style={accent ? (chapterAccentVars(accent) as CSSProperties) : undefined}
      className="fr:fixed fr:inset-0 fr:flex fr:gap-pane-gap fr:bg-ground fr:p-window-inset fr:font-sans fr:text-body fr:text-text">
      <nav
        aria-label="Frapp"
        className="fr:flex fr:w-sidebar fr:shrink-0 fr:flex-col fr:gap-1 fr:rounded-pane fr:border fr:border-chrome-glass-edge fr:bg-chrome-glass fr:bg-chrome-glass-sheen fr:p-2.5 fr:backdrop-blur-chrome-glass"
      >
        {ROWS.map((row) => {
          const current =
            pathname === row.href || pathname.startsWith(`${row.href}/`);
          return (
            <Link
              key={row.href}
              href={row.href}
              aria-current={current ? "page" : undefined}
              className={
                current
                  ? "fr:flex fr:h-nav-row fr:items-center fr:gap-3 fr:rounded-control fr:bg-accent-subtle-bg fr:px-3 fr:text-body fr:font-semibold fr:text-accent-text"
                  : "fr:flex fr:h-nav-row fr:items-center fr:gap-3 fr:rounded-control fr:px-3 fr:text-body fr:font-semibold fr:text-text-muted"
              }
            >
              <row.icon aria-hidden="true" className="fr:size-icon" />
              {row.label}
            </Link>
          );
        })}
        <div className="fr:mt-auto">
          <LeavePreview />
        </div>
      </nav>
      <main className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:overflow-hidden fr:rounded-pane fr:border fr:border-line fr:bg-pane">
        {children}
      </main>
    </div>
  );
}

/**
 * Turns the preview off and reloads the same address in the current app. A
 * write that fails says so above the button, until the next press, in the
 * words both apps share (`newFrappFailureCopy`).
 */
function LeavePreview() {
  const pathname = realPathFor(usePathname());
  const setPreview = useSetNewFrappPreview();
  const failed = setPreview.isError
    ? newFrappFailureCopy("leave", setPreview.error)
    : null;
  return (
    <>
      {failed ? (
        <p role="alert" className="fr:px-3 fr:pb-2 fr:text-meta fr:text-text">
          {`${failed.title}. ${failed.body}`}
        </p>
      ) : null}
      <button
        type="button"
        disabled={setPreview.isPending}
        onClick={() =>
          setPreview.mutate(false, {
            onSuccess: () => {
              writeNewFrappCookie(false);
              window.location.replace(`${pathname}${window.location.search}`);
            },
          })
        }
        className="fr:flex fr:h-nav-row fr:w-full fr:items-center fr:gap-3 fr:rounded-control fr:px-3 fr:text-body fr:text-text-muted fr:disabled:text-text-faint"
      >
        <Undo2 aria-hidden="true" className="fr:size-icon" />
        Back to the current Frapp
      </button>
    </>
  );
}
