"use client";

import { useCallback, useEffect, useState } from "react";
import type { FindTimeSchedule } from "@repo/chat-core/find-time-schedule";
import { MAKE_FIND_TIME_EVENT_FAILED } from "@repo/chat-core/find-times";
import type { FormPageView } from "@repo/chat-core/forms";
import type { ChatMessage } from "@repo/chat-core/types";
import { failureLine } from "@repo/hooks/error-copy";
import { useMakeFindTimeEvent } from "@repo/hooks/use-find-time-schedule";
import {
  isBetweenChapters,
  isOneToOne,
  SIDE_PANE_WORDS,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import { useSearchParams } from "@repo/ui/web/page-move";
import { errorToast } from "@repo/ui/web/toast";
import { useWholeWindowForm } from "@repo/ui/web/window-form";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { CHAT_MESSAGE_PARAM, CHAT_THREAD_PARAM } from "@/lib/chat/chat-links";
import type { SuggestedTaskForm } from "../ask/task-beside";
import { useOverAPage } from "../shell/open-channel";
import { partsOf } from "../shell/opens-as";
import { useShellPanel, useShellPanelView } from "../shell/shell-panel";
import { useAddress } from "../shell/use-address";
import {
  useOwnPane,
  usePaneFrame,
  type OwnPanePlace,
  type PaneFrame,
} from "../ui/pane-frame";
import { rememberFormRow } from "./form-rows";
import {
  listInDetails,
  overThread,
  PANE_PARAMS,
  paneNamed,
  paneParams,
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

const [PANE_PARAM, ITEM_PARAM] = PANE_PARAMS;
const ALL_PARAMS = [...PANE_PARAMS, ...THREAD_PARAMS] as const;
const NOTHING_OPEN = Object.fromEntries(ALL_PARAMS.map((name) => [name, null]));

/** A pane to draw, and where it stands. */
export type DrawnPane = {
  pane: SidePane;
  place: OwnPanePlace;
  back: PaneFrame["back"];
  /** It was opened last, so Escape leaves it. */
  top: boolean;
};

/** What `useConversationPanes` hands the conversation and its parts. */
export type ConversationPanes = ReturnType<typeof useConversationPanes>;

/**
 * Which pane is open beside a conversation (`sidePaneFor`), and everything
 * that opens, swaps or closes one: what the address names, a thread or a pane
 * asked for from the header, a card, the composer's plus or the sidebar,
 * else Members where the member left it open. A channel that is the page
 * opens with its members (R6Chat); a group conversation, one opened over
 * another page, and any where there is no room beside it, only when asked.
 *
 * Opening one is a step in history, and its arrow, its X and Escape go Back
 * over it. One opened in another's place takes that one's step.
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
  const panelOpen = useShellPanelView() !== null;
  const frame = usePaneFrame();
  const overAPage = useOverAPage();
  const wide = useWholeWindowForm() === "wide";
  const [membersShown, setMembersShown] = useMembersShown();
  // Goes up with every press that opens one, so a pane pressed for again is
  // news: it comes back from under what hides it.
  const [presses, setPresses] = useState(0);
  const pressed = () => setPresses((count) => count + 1);

  const between = isBetweenChapters(channel);
  const hasMembers = !isOneToOne(channel);
  const roomBeside = !frame || (frame.spot === "middle" && frame.room);
  const keepsMembers = !direct && !overAPage;
  const remembers = keepsMembers && roomBeside && wide;

  const threadNamed = threads ? params.get(CHAT_THREAD_PARAM) : null;
  const messageNamed = params.get(CHAT_MESSAGE_PARAM);
  const asked = paneNamed(params, {
    channel: !direct && !between,
    members: hasMembers,
    between,
  });
  const open = sidePaneFor({
    threadId: threadNamed,
    threads,
    hasMembers,
    membersShown: remembers && membersShown,
    asked,
  });

  // Members asked for where it is left open is that choice, and no step.
  const keeps =
    remembers && asked?.kind === "members" && !params.has(ITEM_PARAM);
  // Nothing here to open by that name: a card's form after a reload, or a
  // pane this conversation hasn't got.
  const dead = asked === null && params.has(PANE_PARAM);
  useEffect(() => {
    if (!keeps && !dead) return;
    if (keeps) setMembersShown(true);
    address.replace({ [PANE_PARAM]: null, [ITEM_PARAM]: null });
  }, [keeps, dead, setMembersShown, address]);

  // Beside `thread=`, `message=` is a reply in that thread (#4975), which
  // the timeline never holds: the thread pane scrolls to it instead
  // (#7194), and takes it off the address once it has.
  const named = threadNamed ? null : messageNamed;
  const threadSeek = threadNamed ? messageNamed : null;
  // One that names a reply brings the thread back from under what hides it.
  // Taken as it is first seen, here and not in an effect, like the jump
  // itself.
  const [seek, setSeek] = useState(threadSeek);
  if (threadSeek !== seek) {
    setSeek(threadSeek);
    if (threadSeek) pressed();
  }

  const openKey = open && `${presses}:${open.kind}:${idOf(open)}`;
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
  // A search whose result opened over the conversation: it stays beside it.
  const [stays, setStays] = useState<string | null>(null);
  if (waits.squeezed !== squeezed) {
    setWaits({ squeezed, key: squeezed ? openKey : null });
    if (!squeezed) setStays(null);
  } else if (waits.key !== null && waits.key !== openKey) {
    setWaits({ squeezed, key: null });
  }
  const waiting = waits.key !== null;
  const staying = stays !== null && stays === openKey;
  const place: OwnPanePlace = waiting && !staying ? "hidden" : own;
  const side = place === "hidden" ? null : open;

  /**
   * The member opens a pane from the conversation: it takes the column
   * beside from the shell's panel, never the conversation's own room. `over`
   * leaves what is open under it; any other takes its place, step and all.
   * It reads the address as it is pressed: the rows' kit must not change
   * with it, or every message is drawn again each time.
   */
  const show = useCallback(
    (changes: Record<string, string | null>, over = false) => {
      shellPanel?.close();
      pressed();
      const { query } = partsOf(address.now());
      const taken =
        !over && (query.has(PANE_PARAM) || query.has(CHAT_THREAD_PARAM));
      address[taken ? "replace" : "push"](
        over ? changes : { ...NOTHING_OPEN, ...changes },
      );
    },
    [shellPanel, address],
  );
  // A thread stands over a search or the details, which are back as it
  // closes, and takes the place of a form a card opened.
  const openThread = useCallback(
    (message: ChatMessage) => {
      const { query } = partsOf(address.now());
      const kind = query.get(PANE_PARAM);
      show(
        { [CHAT_THREAD_PARAM]: message.id, [CHAT_MESSAGE_PARAM]: null },
        kind !== "form" && kind !== "schedule",
      );
    },
    [show, address],
  );
  const openPane = useCallback(
    (kind: AskedPane) => show(paneParams({ kind })),
    [show],
  );
  const closeMembers = () => {
    if (remembers) setMembersShown(false);
    address.close(PANE_PARAMS);
  };
  // The shell's panel closes for them, so over it this is the wide window's
  // own choice, and is remembered as it is there.
  const showMembers = () => {
    if (!keepsMembers || !wide) {
      openPane("members");
      return;
    }
    shellPanel?.close();
    pressed();
    setMembersShown(true);
    address.close(ALL_PARAMS);
  };
  // Gives the pane back: one function, so a pane that leaves by itself (a
  // form deleted while it is open) calls it once.
  const close = useCallback(() => address.close(PANE_PARAMS), [address]);

  /** The open pane's X, and its arrow where it is over the conversation. */
  const closeSide = () => {
    if (open?.kind === "thread") address.close(THREAD_PARAMS);
    else if (open?.kind === "members") closeMembers();
    // What took the thread's place goes with it.
    else address.close(ALL_PARAMS);
  };
  // A header symbol opens its pane, and closes it when it is the one open.
  const toggle = (kind: AskedPane) => {
    if (side?.kind === kind) closeSide();
    else openPane(kind);
  };
  const threadSought = useCallback(
    (messageId: string) => address.consume(CHAT_MESSAGE_PARAM, messageId),
    [address],
  );

  /** What a card opens: in the conversation's pane, or over its thread. */
  const openCard = useCallback(
    (pane: OpenedPane, from?: "thread") =>
      show(paneParams(pane), from === "thread"),
    [show],
  );
  // A form card's Fill takes the pane. Everyone's answers are read, so
  // Responses takes the middle.
  const openFormFrom = useCallback(
    (message: ChatMessage, view: FormPageView, from?: "thread") => {
      rememberFormRow(message);
      if (view === "fill") {
        openCard({ kind: "form", messageId: message.id }, from);
        return;
      }
      address.push({
        [WEB_ADDRESS_PARAMS.chat.responses]: message.id,
        [CHAT_MESSAGE_PARAM]: null,
        [PANE_PARAM]: null,
        [ITEM_PARAM]: null,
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
  const openMeeting = useCallback(() => openPane("meeting"), [openPane]);

  // What its arrow goes back to stays drawn under it, as it was.
  const under: SidePane | null =
    open === null || open !== asked
      ? null
      : params.get(PANE_PARAM) === "details" && open.kind !== "details"
        ? { kind: "details" }
        : overThread(open) && threadNamed
          ? { kind: "thread", rootId: threadNamed }
          : null;
  const back: PaneFrame["back"] =
    under &&
    (under.kind === "details"
      ? {
          to: SIDE_PANE_WORDS.details,
          onBack: () => address.close([ITEM_PARAM]),
        }
      : { to: SIDE_PANE_WORDS.thread, onBack: close });
  // Escape leaves what was opened last: not Members left open, and nothing
  // here while the conversation is at the side of another page, or under
  // Frapp Intelligence.
  const inFront =
    !frame?.aside && frame?.spot !== "hidden" && (wide || !panelOpen);
  const top =
    inFront && side !== null && (side.kind === "thread" || asked !== null);
  const drawn: DrawnPane[] = [
    ...(under
      ? [{ pane: under, place: "hidden" as const, back: null, top: false }]
      : []),
    ...(open ? [{ pane: open, place, back, top }] : []),
  ];

  return {
    /** The pane on screen, if any. */
    side,
    /** It is over the conversation, which has no room beside it. */
    covers: side !== null && place === "over",
    /** Escape is its to leave by, and not the conversation's. */
    top,
    /** What to draw: that pane, and any that waits under it. */
    drawn,
    /** It stayed beside what its result opened (`stays`). */
    quiet: waiting && staying && frame?.aside === true,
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
    openFromDetails: (list: "members" | "links") =>
      address.push(listInDetails(list)),
    /** The search stays where it is as its result opens over the page. */
    keepSearch: () => setStays(openKey),
    openThread,
    openForm,
    openFormInThread,
    scheduleFindTime,
    scheduleInThread,
    openSuggestedTask,
    openMeeting,
    showMembers,
    closeMembers,
    /**
     * Goes to a message from a pane over the conversation, which gives its
     * place back: one move, so the message is gone to where it can be seen.
     */
    goToUnder: (messageId: string) =>
      address.replace({ ...NOTHING_OPEN, [CHAT_MESSAGE_PARAM]: messageId }),
    /** Gives the conversation its place back from any pane over it. */
    uncover: () => {
      if (place === "over" && side) closeSide();
    },
  };
}

/** Which one of its kind a pane is. */
const idOf = (pane: SidePane): string =>
  pane.kind === "thread"
    ? pane.rootId
    : pane.kind === "form"
      ? pane.messageId
      : "";
