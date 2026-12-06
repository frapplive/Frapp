"use client";

import { useRouter } from "next/navigation";
import { PLACEHOLDER_LINE } from "@repo/validation";
import { PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import { EmptyLine } from "../ui/states";
import { CHAT_PATH, shellPage } from "./pages";

/**
 * A page of the new shell before its stage builds it (#6447): its pane, its
 * name in the header and, where the page closes, its close. It holds
 * nothing else, so the shell can be walked end to end with the switch on
 * and nothing of today's app showing. The stage that builds the page
 * replaces this with the real one and keeps the header.
 */
export function PlaceholderPage({ path }: { path: string }) {
  const page = shellPage(path);
  const router = useRouter();
  return (
    <Pane>
      <PaneHeader
        title={page.title}
        onClose={page.closes ? () => router.push(CHAT_PATH) : undefined}
      />
      <PaneBody>
        <EmptyLine>{PLACEHOLDER_LINE}</EmptyLine>
      </PaneBody>
    </Pane>
  );
}
