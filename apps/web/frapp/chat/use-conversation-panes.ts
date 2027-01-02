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
  isGroupConversation,
  isOneToOne,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import { useSearchParams } from "@repo/ui/web/page-move";
import { errorToast } from "@repo/ui/web/toast";
import { useWholeWindowForm } from "@repo/ui/web/window-form";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import {
  CHAT_MESSAGE_PARAM,
  CHAT_THREAD_PARAM,
  NO_PANES,
  PANE_PARAMS,
  PANES_PARAMS,
  THREAD_PARAMS,
} from "@/lib/chat/chat-links";
import type { SuggestedTaskForm } from "../ask/task-beside";
import { useOverAPage } from "../shell/open-channel";
import { partsOf } from "../shell/opens-as";
import { useShellPanel, useShellPanelView } from "../shell/shell-panel";
import { useAddress, useShowsResult } from "../shell/use-address";
import {
  useOwnPane,
  usePaneFrame,
  type OwnPanePlace,
  type PaneFrame,
} from "../ui/pane-frame";
import { rememberFormRow } from "./form-rows";
import {
  listInDetails,
  paneName,
  paneParams,
  panesNamed,
  panesOpen,
  useMembersShown,
  type AskedPane,
  type OpenedPane,
  type SidePane,
} from "./side-pane";

const [PANE_PARAM, ITEM_PARAM] = PANE_PARAMS;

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
 * Which pane is open beside a conversation (`panesOpen`), and everything
 * that opens, swaps or closes one: what the address names, a thread or a pane
 * asked for from the header, a card, the composer's plus or the sidebar,
 * else Members where the member left it open. A channel that is the page
 * opens with its members (R6Chat); a group conversation, one opened over
 * another page, and any where there is no room beside it, only when asked.
 *
 * Opening one is a step in history, and every way out of it (its arrow, its X,
 * Escape and Back) goes Back over that step. One opened over another (a list
 * of the details, a thread from the timeline, a form from a card in the
 * thread) comes off it again, and it is there as it was. Any other takes the
 * place of all there were, so it is one step from the conversation.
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
  const showsResult = useShowsResult();
  const [membersShown, setMembersShown] = useMembersShown();
  // Goes up when the pane that is open is pressed for again, so that is news
  // too: it comes back from under what hides it.
  const [presses, setPresses] = useState(0);
  const pressed = () => setPresses((count) => count + 1);

  const between = isBetweenChapters(channel);
  const hasMembers = !isOneToOne(channel);
  const roomBeside = !frame || (frame.spot === "middle" && frame.room);
  const keepsMembers = !direct && !overAPage;
  const remembers = keepsMembers && roomBeside && wide;

  const threadNamed = threads ? params.get(CHAT_THREAD_PARAM) : null;
  const messageNamed = params.get(CHAT_MESSAGE_PARAM);
  const asked = panesNamed(params, {
    channel: !direct && !between,
    members: hasMembers,
    between,
  });
  const beside = {
    threads,
    hasMembers,
    membersShown: remembers && membersShown,
  };
  const stack = panesOpen({ ...beside, threadId: threadNamed, asked });
  const open = stack.at(-1) ?? null;
  /** What it was opened over, which every way out of it shows again. */
  const under = stack.at(-2);
  const leftOpen = open?.kind === "members" && asked.length === 0;

  // Members asked for where it is left open is that choice, and no step.
  const keeps = remembers && asked.length === 1 && asked[0]!.kind === "members";
  // Nothing here to open by that name: a card's form after a reload, or a
  // pane this conversation hasn't got.
  const dead = asked.length === 0 && params.has(PANE_PARAM);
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

  const keyOf = (pane: SidePane) => `${presses}:${pane.kind}:${idOf(pane)}`;
  const openKey = open && keyOf(open);
  // What shows again once it closes, Members left open too: no one pressed
  // for that, so it takes the place of nothing opened since.
  const underKeys = [
    ...panesOpen({ ...beside, threadId: null }),
    ...stack.slice(0, -1),
  ].map(keyOf);
  const own = useOwnPane(openKey, underKeys);
  // With the conversation at the side of what was opened from it, or with
  // Frapp Intelligence beside it, the one column left is the conversation's:
  // what it had open waits out of sight, as a member reads it beside the
  // other. What they open after that takes its place, back arrow and all.
  const squeezed = frame ? frame.aside || (!frame.room && wide) : false;
  const [waits, setWaits] = useState({
    squeezed,
    key: frame?.aside ? openKey : null,
    under: underKeys,
  });
  if (waits.squeezed !== squeezed) {
    setWaits({ squeezed, key: squeezed ? openKey : null, under: underKeys });
  } else if (waits.key !== null && waits.key !== openKey) {
    const shownAgain = openKey !== null && waits.under.includes(openKey);
    setWaits({ squeezed, key: shownAgain ? openKey : null, under: underKeys });
  }
  // A search whose result took the middle stays, to go on to the next from.
  const quiet = showsResult && frame?.aside === true && open?.kind === "search";
  const place: OwnPanePlace = waits.key !== null && !quiet ? "hidden" : own;
  const side = place === "hidden" ? null : open;

  /**
   * The member opens a pane from the conversation: it takes the column
   * beside from the shell's panel, never the conversation's own room. `over`
   * leaves what is open under it; any other takes the place of it all.
   * It reads the address as it is pressed: the rows' kit must not change
   * with it, or every message is drawn again each time.
   */
  const show = useCallback(
    (changes: Record<string, string | null>, over = false) => {
      shellPanel?.close();
      const { query } = partsOf(address.now());
      const to = over ? changes : { ...NO_PANES, ...changes };
      if (Object.entries(to).every(([name, is]) => query.get(name) === is)) {
        pressed();
      } else if (
        !over &&
        (query.has(PANE_PARAM) || query.has(CHAT_THREAD_PARAM))
      ) {
        address.instead(to, PANES_PARAMS);
      } else {
        address.push(to);
      }
    },
    [shellPanel, address],
  );
  // A thread stands over what is open, which is back as it closes, and takes
  // the place of a form a card opened.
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
    address.close(PANES_PARAMS);
  };
  // Gives the pane back: one function, so a pane that leaves by itself (a
  // form deleted while it is open) calls it once. It closes the pane that is
  // open as it is made, so one that is done late, when another has taken its
  // place, closes nothing.
  const paneNamed = params.get(PANE_PARAM);
  const itemNamed = params.get(ITEM_PARAM);
  const close = useCallback(() => {
    const { query } = partsOf(address.now());
    const stands =
      query.get(PANE_PARAM) === paneNamed &&
      query.get(ITEM_PARAM) === itemNamed;
    if (stands) address.close(PANE_PARAMS);
  }, [address, paneNamed, itemNamed]);

  /**
   * The one way out of the open pane, for its arrow, its X, Escape and its
   * symbol in the header: to what it was opened over.
   */
  const closeSide = () => {
    if (leftOpen) setMembersShown(false);
    else if (open?.kind === "thread") address.close(THREAD_PARAMS);
    else if (under?.kind === "details") address.close([ITEM_PARAM]);
    else close();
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

  // Escape leaves what was opened last: not Members left open, and nothing
  // here while the conversation is at the side of another page, or under
  // Frapp Intelligence.
  const inFront =
    !frame?.aside && frame?.spot !== "hidden" && (wide || !panelOpen);
  const top = inFront && side !== null && !leftOpen;
  const nameOf = (pane: SidePane) =>
    paneName(pane, { group: isGroupConversation(channel) });
  const drawn = stack.map((pane): DrawnPane => {
    // Any it was opened over stays drawn under it, as it was.
    if (pane !== open) return { pane, place: "hidden", back: null, top: false };
    const back = under ? { to: nameOf(under), onBack: closeSide } : null;
    return { pane, place, back, top };
  });

  return {
    /** The pane on screen, if any. */
    side,
    /** It is over the conversation, which has no room beside it. */
    covers: side !== null && place === "over",
    /** Escape is its to leave by, and not the conversation's. */
    top,
    /** What to draw: that pane, and any that waits under it. */
    drawn,
    /** It is a search beside what its result opened. */
    quiet,
    /** The message the address names in this conversation's own timeline. */
    named,
    /** The reply the address names in the open thread. */
    threadSeek,
    threadSought,
    openPane,
    toggle,
    close,
    closeSide,
    /** One of the details' lists opens over them. */
    openFromDetails: (list: "members" | "links") =>
      address.push(listInDetails(list)),
    openThread,
    openForm,
    openFormInThread,
    scheduleFindTime,
    scheduleInThread,
    openSuggestedTask,
    openMeeting,
    showMembers,
    /**
     * Goes to a message from a pane over the conversation, where the message
     * can be seen: a step, so Back is the pane again. A search beside what its
     * last result opened gives the conversation the middle for this one, and
     * stays at its side.
     */
    goToUnder: (messageId: string) => {
      if (!frame?.aside) {
        address.push({ ...NO_PANES, [CHAT_MESSAGE_PARAM]: messageId });
        return;
      }
      address.replace({ [CHAT_MESSAGE_PARAM]: messageId });
      frame.onClearSide();
    },
    /** Gives the conversation its place back from every pane over it. */
    uncover: () => {
      if (place === "over" && side) address.close(PANES_PARAMS);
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
