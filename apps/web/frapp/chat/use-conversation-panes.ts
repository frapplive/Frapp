"use client";

import { useCallback, useContext, useEffect, useRef, useState } from "react";
import type { FindTimeSchedule } from "@repo/chat-core/find-time-schedule";
import { MAKE_FIND_TIME_EVENT_FAILED } from "@repo/chat-core/find-times";
import type { ChatMessage } from "@repo/chat-core/types";
import { failureLine } from "@repo/hooks/error-copy";
import { useMakeFindTimeEvent } from "@repo/hooks/use-find-time-schedule";
import {
  CHAT_DETAILS_PANE,
  isBetweenChapters,
  isOneToOne,
  ONE_SHOT_ADDRESS_PARAMS,
} from "@repo/validation";
import {
  closeAddress,
  consumeAddressParam,
  pushAddress,
} from "@/lib/address/address";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { CHAT_MESSAGE_PARAM, CHAT_THREAD_PARAM } from "@/lib/chat/chat-links";
import { useOpenChannelDesk } from "../shell/open-channel";
import { useShellPanel } from "../shell/shell-panel";
import { PanelBesideContext, useWindowForm } from "../shell/use-window-form";
import { errorToast } from "@repo/ui/web/toast";
import {
  sidePaneFor,
  useMembersShown,
  type AskedPane,
  type OpenForm,
  type SidePane,
} from "./side-pane";
import { useSearchParams } from "@repo/ui/web/page-move";

/**
 * What closing a thread takes off the address: `thread=`, and the
 * `message=` beside it, which names a reply in that thread (#7194). Left
 * behind, that reply would become a jump in the timeline, which never holds
 * it, and end on "can't reach".
 */
const THREAD_PARAMS = [CHAT_THREAD_PARAM, CHAT_MESSAGE_PARAM] as const;

/** The one-shot mark that opens a pane as the conversation opens (#6450). */
const PANE_MARK = ONE_SHOT_ADDRESS_PARAMS.pane;

/** What `useConversationPanes` hands the conversation and its parts. */
export type ConversationPanes = ReturnType<typeof useConversationPanes>;

/**
 * Which pane is open beside a conversation (`sidePaneFor`), and everything
 * that opens, swaps or closes one: a thread the address names, else the one
 * asked for from the header, a card, the composer's plus or the sidebar,
 * else Members where the member left it open. A channel opens with its
 * members (R6Chat); a group conversation, and any conversation in a narrow
 * window, only when asked. In a narrow window the pane takes the
 * conversation's place.
 */
export function useConversationPanes({
  channel,
  readerIds,
  direct,
  threads,
}: {
  channel: ChatChannel;
  /** Who can read it (`useConversationReaders`). */
  readerIds: readonly string[] | null;
  direct: boolean;
  /** The conversation offers threads (`allowsThreads`). */
  threads: boolean;
}) {
  const params = useSearchParams();
  const narrow = useWindowForm() !== "wide";
  // New or Frapp Intelligence is in the one column beside (#8548).
  const beside = useContext(PanelBesideContext);
  const shellPanel = useShellPanel();
  const [membersShown, setMembersShown] = useMembersShown();
  const [membersHere, setMembersHere] = useState(false);
  // The pane asked for: one state, so anything that asks for a pane, or
  // gives the middle back, replaces another. A member's card is no pane: it
  // floats beside the name that opened it (`directory/member-popout.tsx`).
  // A form a card opened (#7590 part 3b) is one of them too.
  // So is New event from a Find a time card (#7590).
  const [asking, setAsking] = useState<
    AskedPane | { form: OpenForm } | { schedule: FindTimeSchedule } | null
  >(null);
  // Between chapters there is a search and a poll to make; the rest is a
  // chapter's own channel's.
  const between = isBetweenChapters(channel);
  const asked =
    typeof asking === "string" &&
    (!between || asking === "search" || asking === "poll")
      ? asking
      : null;
  const form =
    typeof asking === "object" && asking && "form" in asking
      ? asking.form
      : null;
  const scheduling =
    typeof asking === "object" && asking && "schedule" in asking
      ? asking.schedule
      : null;
  // The member opens a pane from the conversation: it takes the column
  // beside from the shell's panel, never the conversation's own room.
  const openAsked = useCallback(
    (pane: typeof asking) => {
      shellPanel?.close();
      setAsking(pane);
    },
    [shellPanel],
  );
  const remembers = !narrow && !direct;
  const openSide = sidePaneFor({
    threadId: params.get(CHAT_THREAD_PARAM),
    threads,
    hasMembers: !isOneToOne(channel),
    membersShown: remembers ? membersShown : membersHere,
    asked,
    form,
    schedule: scheduling,
    channel: !direct && !between,
  });
  // The shell's panel opened over a pane that was open here: that pane steps
  // out of sight and the conversation stays, since a member asks about what
  // they are reading. It is back when the panel closes. One that opens after
  // (a source in an answer, on a thread) takes the middle, back arrow and all.
  const openKey = openSide
    ? openSide.kind === "thread"
      ? `thread:${openSide.rootId}:${params.get(CHAT_MESSAGE_PARAM) ?? ""}`
      : openSide.kind
    : null;
  const [stepped, setStepped] = useState({
    beside,
    pane: null as typeof openKey,
  });
  if (stepped.beside !== beside)
    setStepped({ beside, pane: beside ? openKey : null });
  else if (stepped.pane !== null && stepped.pane !== openKey)
    setStepped({ beside, pane: null });
  const side: SidePane | null = stepped.pane !== null ? null : openSide;
  const threadIsOpen = openSide?.kind === "thread";

  const setMembers = (shown: boolean) =>
    remembers ? setMembersShown(shown) : setMembersHere(shown);
  // The shell's panel closes for them, so over it this is the wide window's
  // own choice, and is remembered as it is there.
  const revealMembers = () =>
    beside && !direct ? setMembersShown(true) : setMembers(true);
  // Opening is a step in history; closing goes Back over it when this tab
  // pushed it, as today's chat does, so Back never lands on the same page.
  // A thread takes the pane from a profile, which doesn't come back after.
  const openThread = useCallback(
    (message: ChatMessage) => {
      shellPanel?.close();
      setAsking((now) => (typeof now === "object" ? null : now));
      pushAddress({ [CHAT_THREAD_PARAM]: message.id });
    },
    [shellPanel],
  );
  const closeThread = () => closeAddress(THREAD_PARAMS);
  // Over a thread a pane takes its place, and the thread closes.
  const openPane = (kind: AskedPane) => {
    if (threadIsOpen) closeThread();
    openAsked(kind);
  };
  // A header symbol opens its pane, and closes it when it is the one open.
  const toggle = (kind: AskedPane) => {
    if (side?.kind === kind) setAsking(null);
    else openPane(kind);
  };
  // Gives the pane back: one function, so a pane that leaves by itself (a
  // form deleted while it is open) calls it once.
  const close = useCallback(() => setAsking(null), []);

  // The sidebar asked for one of this conversation's panes (#7833, #7899):
  // its right click's Channel details, Pinned messages or People. Open it
  // here, over a thread as the header would.
  const { paneAsked, paneOpened } = useOpenChannelDesk();
  const paneHere =
    paneAsked?.channelId === channel.id &&
    !(direct && paneAsked.pane === "details")
      ? paneAsked.pane
      : null;
  const [paneTaken, setPaneTaken] = useState<typeof paneHere>(null);
  if (paneHere !== paneTaken) {
    setPaneTaken(paneHere);
    if (paneHere === "members") {
      setAsking(null);
      revealMembers();
    } else if (paneHere) setAsking(paneHere);
  }
  useEffect(() => {
    if (!paneHere) return;
    if (params.get(CHAT_THREAD_PARAM)) closeAddress(THREAD_PARAMS);
    shellPanel?.close();
    paneOpened();
  }, [paneHere, paneOpened, params, shellPanel]);
  // An old link to one channel's settings (`/settings?channel=`, today's
  // Chat admin; #6450) lands here marked `pane=details`: the details open,
  // as the sidebar's Channel details opens them, and the one-shot mark
  // comes off the address, so a reload or Back doesn't open them again.
  const detailsMarked = !direct && params.get(PANE_MARK) === CHAT_DETAILS_PANE;
  const [markTaken, setMarkTaken] = useState(false);
  if (detailsMarked !== markTaken) {
    setMarkTaken(detailsMarked);
    if (detailsMarked) setAsking(CHAT_DETAILS_PANE);
  }
  useEffect(() => {
    if (detailsMarked) consumeAddressParam(PANE_MARK, CHAT_DETAILS_PANE);
  }, [detailsMarked]);
  const showMembers = () => {
    if (threadIsOpen) closeThread();
    openAsked(null);
    revealMembers();
  };

  // Beside `thread=`, `message=` is a reply in that thread (#4975), which
  // the timeline never holds: the thread pane scrolls to it instead
  // (#7194), and takes it off the address once it has.
  const threadNamed = params.get(CHAT_THREAD_PARAM);
  const messageNamed = params.get(CHAT_MESSAGE_PARAM);
  const named = threadNamed ? null : messageNamed;
  const threadSought = useCallback(
    (messageId: string) => consumeAddressParam(CHAT_MESSAGE_PARAM, messageId),
    [],
  );
  // A message the address names is gone to in the conversation, so in a
  // narrow window a pane asked for from the header gives the middle back
  // as the link arrives. Taken as it is first seen, here and not in an
  // effect, like the jump itself.
  const [namedSeen, setNamedSeen] = useState<string | null>(null);
  if (named !== namedSeen) {
    setNamedSeen(named);
    if (named && narrow) setAsking(null);
  }

  // Read when a card is pressed: the rows' kit must not change with the
  // address, or every message is drawn again each time.
  const threadOpen = useRef(false);
  useEffect(() => {
    threadOpen.current = threadNamed !== null;
  }, [threadNamed]);
  // A form card's Fill or Responses takes the pane.
  const openForm = useCallback(
    (message: ChatMessage, view: OpenForm["view"]) => {
      if (threadOpen.current) closeAddress([CHAT_THREAD_PARAM]);
      openAsked({ form: { message, view } });
    },
    [openAsked],
  );
  // A Find a time's Make the event (#6335, #7590): New event filled in from
  // the card, that time and who is here takes the pane as a profile does,
  // from a thread too.
  const scheduleFindTime = useMakeFindTimeEvent({
    channel,
    readerIds,
    open: (schedule) => {
      if (threadOpen.current) closeAddress([CHAT_THREAD_PARAM]);
      openAsked({ schedule });
    },
    failed: (error) =>
      errorToast({ line: failureLine(error, MAKE_FIND_TIME_EVENT_FAILED) }),
  });
  const openMeeting = useCallback(() => openAsked("meeting"), [openAsked]);

  return {
    /** The window is narrow, so a pane covers the conversation. */
    narrow,
    /** The pane drawn beside the conversation, if any. */
    side,
    /** The message the address names in this conversation's own timeline. */
    named,
    /** The reply the address names in the open thread. */
    threadSeek: threadNamed ? messageNamed : null,
    threadSought,
    openPane,
    toggle,
    close,
    /** One pane takes another's place, from inside it (Details' lists). */
    swapTo: (pane: AskedPane) => setAsking(pane),
    openThread,
    closeThread,
    openForm,
    scheduleFindTime,
    openMeeting,
    showMembers,
    closeMembers: () => setMembers(false),
    /**
     * Going to a message from a pane: in a narrow window the pane covers the
     * conversation, so it gives the middle back first.
     */
    giveMiddleBack: () => {
      if (narrow) setAsking(null);
    },
    /** The same for any pane at all, a thread and Members among them. */
    uncover: () => {
      if (!narrow || !side) return;
      if (side.kind === "thread") closeThread();
      setAsking(null);
      setMembers(false);
    },
    /**
     * In a narrow window, the open pane's way back to the conversation,
     * which goes by `heading`.
     */
    backTo: (heading: string) =>
      narrow
        ? {
            to: heading,
            onBack: () =>
              side?.kind === "thread"
                ? closeThread()
                : side?.kind === "members"
                  ? setMembers(false)
                  : setAsking(null),
          }
        : undefined,
  };
}
