"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FindTimeSchedule } from "@repo/chat-core/find-time-schedule";
import { MAKE_FIND_TIME_EVENT_FAILED } from "@repo/chat-core/find-times";
import type { FormPageView } from "@repo/chat-core/forms";
import type { ChatMessage } from "@repo/chat-core/types";
import { failureLine } from "@repo/hooks/error-copy";
import { useMakeFindTimeEvent } from "@repo/hooks/use-find-time-schedule";
import {
  CHAT_DETAILS_PANE,
  isBetweenChapters,
  isOneToOne,
  ONE_SHOT_ADDRESS_PARAMS,
  SIDE_PANE_WORDS,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import { useSearchParams } from "@repo/ui/web/page-move";
import { errorToast } from "@repo/ui/web/toast";
import { useWholeWindowForm } from "@repo/ui/web/window-form";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { CHAT_MESSAGE_PARAM, CHAT_THREAD_PARAM } from "@/lib/chat/chat-links";
import type { SuggestedTaskForm } from "../ask/task-beside";
import { useOpenChannelDesk, useOverAPage } from "../shell/open-channel";
import { useShellPanel } from "../shell/shell-panel";
import { useAddress } from "../shell/use-address";
import {
  useOwnPane,
  usePaneFrame,
  type OwnPanePlace,
  type PaneFrame,
} from "../ui/pane-frame";
import { rememberFormRow } from "./form-rows";
import {
  sidePaneFor,
  useMembersShown,
  type AskedPane,
  type OpenedPane,
  type SidePane,
} from "./side-pane";

/**
 * What closing a thread takes off the address: `thread=`, and the
 * `message=` beside it, which names a reply in that thread (#7194). Left
 * behind, that reply would become a jump in the timeline, which never holds
 * it, and end on "can't reach".
 */
const THREAD_PARAMS = [CHAT_THREAD_PARAM, CHAT_MESSAGE_PARAM] as const;

/** The one-shot mark that opens a pane as the conversation opens (#6450). */
const PANE_MARK = ONE_SHOT_ADDRESS_PARAMS.pane;

/** The pane the member opened. */
type Asked = {
  pane: OpenedPane;
  /** What it took the place of, which its arrow goes back to. */
  from?: "details" | "thread";
  /** A search whose result opened over the conversation: it stays beside it. */
  stays?: boolean;
};

/** A pane to draw, and where it stands. */
export type DrawnPane = {
  pane: SidePane;
  place: OwnPanePlace;
  back: PaneFrame["back"];
};

/** What `useConversationPanes` hands the conversation and its parts. */
export type ConversationPanes = ReturnType<typeof useConversationPanes>;

/**
 * Which pane is open beside a conversation (`sidePaneFor`), and everything
 * that opens, swaps or closes one: a thread the address names, else the one
 * asked for from the header, a card, the composer's plus or the sidebar,
 * else Members where the member left it open. A channel that is the page
 * opens with its members (R6Chat); a group conversation, one opened over
 * another page, and any where there is no room beside it, only when asked.
 *
 * `useOwnPane` says where it goes: beside the conversation, over it where
 * there is no room, or out of sight while something opened from the
 * conversation stands there.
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
  const address = useAddress();
  const shellPanel = useShellPanel();
  const frame = usePaneFrame();
  const overAPage = useOverAPage();
  const wide = useWholeWindowForm() === "wide";
  const [membersShown, setMembersShown] = useMembersShown();
  const [membersHere, setMembersHere] = useState(false);
  const [asked, setAsked] = useState<Asked | null>(null);
  // Goes up with every press that opens one, so a pane pressed for again is
  // news: it comes back from under what hides it.
  const [presses, setPresses] = useState(0);
  const pressed = () => setPresses((count) => count + 1);

  const between = isBetweenChapters(channel);
  const roomBeside = !frame || (frame.spot === "middle" && frame.room);
  const keepsMembers = !direct && !overAPage;
  const remembers = keepsMembers && roomBeside && wide;

  const threadNamed = params.get(CHAT_THREAD_PARAM);
  const messageNamed = params.get(CHAT_MESSAGE_PARAM);
  // What a card in a thread opened goes with the thread.
  if (asked?.from === "thread" && !threadNamed) setAsked(null);

  const open = sidePaneFor({
    threadId: threadNamed,
    threads,
    hasMembers: !isOneToOne(channel),
    membersShown: remembers ? membersShown : membersHere,
    asked: asked && offers(asked.pane, between) ? asked.pane : null,
    overThread: asked?.from === "thread",
    channel: !direct && !between,
  });

  // Beside `thread=`, `message=` is a reply in that thread (#4975), which
  // the timeline never holds: the thread pane scrolls to it instead
  // (#7194), and takes it off the address once it has.
  const named = threadNamed ? null : messageNamed;
  const threadSeek = threadNamed ? messageNamed : null;
  // A message the address names is gone to in the conversation, so a pane
  // over it gives it back as the link arrives, and one that names a reply
  // brings the thread back. Taken as it is first seen, here and not in an
  // effect, like the jump itself.
  const [seen, setSeen] = useState({ named, threadSeek });
  if (named !== seen.named || threadSeek !== seen.threadSeek) {
    setSeen({ named, threadSeek });
    if (threadSeek) pressed();
    if (named && !roomBeside) {
      setAsked(null);
      setMembersHere(false);
    }
  }

  const openKey =
    open &&
    `${presses}:${open.kind}:${open.kind === "thread" ? open.rootId : ""}`;
  const own = useOwnPane(openKey);
  // With the conversation at the side of what was opened from it, or with
  // Frapp Intelligence beside it, the one column left is the conversation's:
  // what it had open waits out of sight, as a member reads it beside the
  // other. What they open after that takes its place, back arrow and all.
  const squeezed = frame
    ? frame.aside || (!frame.room && wide && frame.spot === "middle")
    : false;
  const [waits, setWaits] = useState({
    squeezed,
    key: frame?.aside ? openKey : null,
  });
  if (waits.squeezed !== squeezed) {
    setWaits({ squeezed, key: squeezed ? openKey : null });
    if (!squeezed && asked?.stays) setAsked({ ...asked, stays: false });
  } else if (waits.key !== null && waits.key !== openKey) {
    setWaits({ squeezed, key: null });
  }
  const waiting = waits.key !== null;
  const place: OwnPanePlace = waiting && !asked?.stays ? "hidden" : own;
  const side = place === "hidden" ? null : open;

  const closeMembers = () => {
    setAsked((now) => (now?.pane.kind === "members" ? null : now));
    setMembersHere(false);
    if (remembers) setMembersShown(false);
  };
  // The shell's panel closes for them, so over it this is the wide window's
  // own choice, and is remembered as it is there.
  const revealMembers = () =>
    keepsMembers && wide ? setMembersShown(true) : setMembersHere(true);

  // The member opens a pane from the conversation: it takes the column
  // beside from the shell's panel, never the conversation's own room.
  const openAsked = useCallback(
    (next: Asked | null) => {
      shellPanel?.close();
      pressed();
      setAsked(next);
    },
    [shellPanel],
  );
  // Opening is a step in history; closing goes Back over it when this tab
  // pushed it, as today's chat does, so Back never lands on the same page.
  // A thread takes the pane from a form, which doesn't come back after.
  const openThread = useCallback(
    (message: ChatMessage) => {
      shellPanel?.close();
      pressed();
      setAsked((now) =>
        now?.pane.kind === "form" || now?.pane.kind === "schedule" ? null : now,
      );
      address.push({ [CHAT_THREAD_PARAM]: message.id });
    },
    [shellPanel, address],
  );
  const closeThread = useCallback(
    () => address.close(THREAD_PARAMS),
    [address],
  );
  const threadIsOpen = threadNamed !== null && threads;
  // Over a thread a pane takes its place, and the thread closes.
  const openPane = (kind: AskedPane) => {
    if (threadIsOpen) closeThread();
    openAsked({ pane: { kind } });
  };
  // A header symbol opens its pane, and closes it when it is the one open.
  const toggle = (kind: AskedPane) => {
    if (side?.kind === kind) setAsked(null);
    else openPane(kind);
  };
  // Gives the pane back: one function, so a pane that leaves by itself (a
  // form deleted while it is open) calls it once.
  const close = useCallback(() => setAsked(null), []);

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
    if (paneHere) {
      pressed();
      if (paneHere === "members") {
        setAsked(null);
        revealMembers();
      } else setAsked({ pane: { kind: paneHere } });
    }
  }
  useEffect(() => {
    if (!paneHere) return;
    if (threadNamed) closeThread();
    shellPanel?.close();
    paneOpened();
  }, [paneHere, paneOpened, threadNamed, closeThread, shellPanel]);
  // An old link to one channel's settings (`/settings?channel=`, today's
  // Chat admin; #6450) lands here marked `pane=details`: the details open,
  // as the sidebar's Channel details opens them, and the one-shot mark
  // comes off the address, so a reload or Back doesn't open them again.
  const detailsMarked = !direct && params.get(PANE_MARK) === CHAT_DETAILS_PANE;
  const [markTaken, setMarkTaken] = useState(false);
  if (detailsMarked !== markTaken) {
    setMarkTaken(detailsMarked);
    if (detailsMarked) setAsked({ pane: { kind: CHAT_DETAILS_PANE } });
  }
  useEffect(() => {
    if (detailsMarked) address.consume(PANE_MARK, CHAT_DETAILS_PANE);
  }, [detailsMarked, address]);
  const showMembers = () => {
    if (threadIsOpen) closeThread();
    openAsked(null);
    revealMembers();
  };
  const threadSought = useCallback(
    (messageId: string) => address.consume(CHAT_MESSAGE_PARAM, messageId),
    [address],
  );

  // Read when a card is pressed: the rows' kit must not change with the
  // address, or every message is drawn again each time.
  const threadOpen = useRef(false);
  useEffect(() => {
    threadOpen.current = threadIsOpen;
  }, [threadIsOpen]);
  /** What a card opens: in the conversation's pane, or in its thread's place. */
  const openCard = useCallback(
    (pane: OpenedPane, from?: "thread") => {
      if (from) openAsked({ pane, from });
      else {
        if (threadOpen.current) closeThread();
        openAsked({ pane });
      }
    },
    [openAsked, closeThread],
  );
  // A form card's Fill takes the pane. Everyone's answers are read, so
  // Responses takes the middle.
  const openFormFrom = useCallback(
    (message: ChatMessage, view: FormPageView, from?: "thread") => {
      if (view === "fill") {
        openCard({ kind: "form", message }, from);
        return;
      }
      rememberFormRow(message);
      address.push({
        [WEB_ADDRESS_PARAMS.chat.responses]: message.id,
        [CHAT_MESSAGE_PARAM]: null,
        // The thread says where to read a reply again.
        ...(from ? {} : { [CHAT_THREAD_PARAM]: null }),
      });
    },
    [openCard, address],
  );
  const openForm = useCallback(
    (message: ChatMessage, view: FormPageView) => openFormFrom(message, view),
    [openFormFrom],
  );
  const openFormInThread = useCallback(
    (message: ChatMessage, view: FormPageView) =>
      openFormFrom(message, view, "thread"),
    [openFormFrom],
  );
  // A Find a time's Make the event (#6335, #7590): New event filled in from
  // the card, that time and who is here takes the pane as a form does.
  const schedules = {
    channel,
    readerIds,
    failed: (error: unknown) =>
      errorToast({ line: failureLine(error, MAKE_FIND_TIME_EVENT_FAILED) }),
  };
  const scheduleFindTime = useMakeFindTimeEvent({
    ...schedules,
    open: (schedule: FindTimeSchedule) =>
      openCard({ kind: "schedule", schedule }),
  });
  const scheduleInThread = useMakeFindTimeEvent({
    ...schedules,
    open: (schedule: FindTimeSchedule) =>
      openCard({ kind: "schedule", schedule }, "thread"),
  });
  const openSuggestedTask = useCallback(
    (form: SuggestedTaskForm) => openCard({ kind: "suggested-task", form }),
    [openCard],
  );
  const openMeeting = useCallback(
    () => openAsked({ pane: { kind: "meeting" } }),
    [openAsked],
  );

  /** The open pane's X, and its arrow where it is over the conversation. */
  const closeSide = () => {
    // What took the thread's place goes with it.
    if (open?.kind === "thread" || asked?.from === "thread") closeThread();
    else if (open?.kind === "members") closeMembers();
    else setAsked(null);
  };
  // What its arrow goes back to stays drawn under it, as it was.
  const under: SidePane | null =
    open !== asked?.pane || !asked
      ? null
      : asked.from === "details"
        ? { kind: "details" }
        : asked.from === "thread" && threadNamed
          ? { kind: "thread", rootId: threadNamed }
          : null;
  const back: PaneFrame["back"] = under && {
    to:
      under.kind === "details"
        ? SIDE_PANE_WORDS.details
        : SIDE_PANE_WORDS.thread,
    onBack: () =>
      setAsked(under.kind === "details" ? { pane: { kind: "details" } } : null),
  };
  const drawn: DrawnPane[] = [
    ...(under ? [{ pane: under, place: "hidden" as const, back: null }] : []),
    ...(open ? [{ pane: open, place, back }] : []),
  ];

  return {
    /** The pane on screen, if any. */
    side,
    /** It is over the conversation, which has no room beside it. */
    covers: side !== null && place === "over",
    /** What to draw: that pane, and any that waits under it. */
    drawn,
    /** It stayed beside what its result opened (`Asked.stays`). */
    quiet: waiting && asked?.stays === true && frame?.aside === true,
    /** The message the address names in this conversation's own timeline. */
    named,
    /** The reply the address names in the open thread. */
    threadSeek,
    threadSought,
    openPane,
    toggle,
    close,
    closeSide,
    /** One pane takes the details' place, with an arrow back to them. */
    openFromDetails: (kind: AskedPane) =>
      setAsked({ pane: { kind }, from: "details" }),
    /** The search stays where it is as its result opens over the page. */
    keepSearch: () => setAsked((now) => now && { ...now, stays: true }),
    openThread,
    openForm,
    openFormInThread,
    scheduleFindTime,
    scheduleInThread,
    openSuggestedTask,
    openMeeting,
    showMembers,
    closeMembers,
    /** Going to a message from a pane over the conversation closes it first. */
    giveMiddleBack: () => {
      if (place === "over") setAsked(null);
    },
    /** The same for any pane at all, a thread and Members among them. */
    uncover: () => {
      if (place === "over" && side) closeSide();
    },
  };
}

/** Between chapters there is a search and a poll to make, and forms. */
const BETWEEN_PANES: readonly OpenedPane["kind"][] = [
  "search",
  "poll",
  "form",
  "schedule",
  "suggested-task",
];

const offers = (pane: OpenedPane, between: boolean) =>
  !between || BETWEEN_PANES.includes(pane.kind);
