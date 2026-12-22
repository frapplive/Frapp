"use client";

import { usePathname, useRouter } from "next/navigation";
import { LOADING_WORDS, NOT_FOUND_WORDS } from "@repo/validation";
import { ConversationFrame } from "../chat/conversation-frame";
import { MessagesFrame } from "../chat/messages-frame";
import { HOME_PATH } from "../routes";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Group } from "../ui/row";
import { LinkButton } from "../ui/section-header";
import { EmptyLine, Skeleton, SkeletonLine, SkeletonRow } from "../ui/states";
import { CHAT_PATH, PLACE_PATHS, shellPageFor } from "./pages";

/**
 * The new Frapp's system pages inside the shell (3H, #7693; boards
 * P3HNotFound and P3HLoading, Paul's yes of 2026-12-11), each one state of
 * the kit and nothing else (R15Empty). A page that broke is `FrappError`
 * (`frapp/root/frapp-error.tsx`, board P3HError).
 */

/**
 * An address the app has no page for: the shell stays, and the pane says
 * so in one line with the one way on, to where the app opens. No picture
 * and no 404, as Linear and Notion keep their chrome around theirs. Today's
 * page offered Back to chat and Go back; the shell's sidebar is the way
 * anywhere else, so one link is enough.
 */
export function FrappNotFound() {
  const router = useRouter();
  return (
    <Pane>
      <PaneHeader title={NOT_FOUND_WORDS.title} />
      <PaneBody>
        <EmptyLine
          action={
            <LinkButton onClick={() => router.push(HOME_PATH)}>
              {NOT_FOUND_WORDS.goHome}
            </LinkButton>
          }
        >
          {NOT_FOUND_WORDS.line}
        </EmptyLine>
      </PaneBody>
    </Pane>
  );
}

/**
 * A page loading: its header is drawn at once, named for the page the
 * address belongs to when the shell knows it, and its body is the still
 * shape of its rows, so nothing jumps when they land (P4.3). Each page's own
 * loading shape takes over once its code is in.
 */
export function FrappLoading() {
  const page = shellPageFor(usePathname());
  const title = page?.title;
  // A conversation is messages from the bottom up, never a list of rows.
  if (page?.path === CHAT_PATH) return <ConversationFrame />;
  if (page?.path === PLACE_PATHS.messages) return <MessagesFrame />;
  return (
    <Pane>
      {title ? <PaneHeader title={title} /> : null}
      <PaneBody>
        <Skeleton
          label={title ? LOADING_WORDS.page(title) : LOADING_WORDS.label}
          className="fr:flex fr:flex-col fr:gap-3"
        >
          <SkeletonLine width="short" />
          <Group>
            <SkeletonRow lead="thing" width="long" />
            <SkeletonRow lead="thing" width="medium" />
            <SkeletonRow lead="thing" width="long" />
          </Group>
          <SkeletonLine width="short" />
          <Group>
            <SkeletonRow lead="thing" width="medium" />
            <SkeletonRow lead="thing" width="long" />
          </Group>
        </Skeleton>
      </PaneBody>
    </Pane>
  );
}
