"use client";

import { useRouter } from "next/navigation";
import { useViewerDisplayName } from "@repo/hooks";
import { SHELL_WORDS } from "@repo/validation";
import { CHAT_PATH, PAGE_PATHS, shellPage } from "../shell/pages";
import { cn } from "../ui/cn";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { AskGreeting } from "./ask-start";
import { NewActions } from "./new-actions";

/** The column New keeps to, matching Ask's start view. */
const COLUMN_CLASS = "fr:mx-auto fr:w-full fr:max-w-ask-column";

/**
 * New's own page at `/new` (#8548): the greeting and the six things a member
 * can start, for everyone.
 */
export function NewPage() {
  const router = useRouter();
  const displayName = useViewerDisplayName();
  const page = shellPage(PAGE_PATHS.new);
  const close = page.closes ? () => router.push(CHAT_PATH) : undefined;
  return (
    <Pane>
      <PaneHeader title={SHELL_WORDS.new} onClose={close} />
      <div
        data-scroll-gutter
        className="fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:overflow-y-auto fr:px-pane-pad fr:pb-6"
      >
        <div className={cn(COLUMN_CLASS, "fr:flex fr:flex-col fr:gap-5")}>
          <AskGreeting displayName={displayName} />
          <NewActions />
        </div>
      </div>
    </Pane>
  );
}
