import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  hasNewMessageDraft,
  keepNewMessageDraft,
  readNewMessageDraft,
  stageFirstMessage,
  subscribeNewMessageDrafts,
  takeOutsideFromDraft,
  writeDraftToOutside,
  type OutsidePerson,
} from "@repo/chat-core/first-message";
import { NEW_MESSAGE_WORDS } from "@repo/validation";
import {
  useConversationFace,
  useOutsideFace,
  type ConversationFace,
} from "./conversation-face";
import { conversationTitle, memberLabel } from "./display-names";
import {
  dmChannelIdOf,
  dmSearchNoMatches,
  messageableMembers,
  newGroupFailedBody,
  newMessagePeopleNote,
  searchNewMessage,
  type DmSearchConversation,
  type DmSearchMember,
} from "./dm-search";
import { failureLine } from "./error-copy";
import { useFirstHold } from "./first-try";
import {
  outsidePersonKey,
  outsideProblem,
  useOutsidePeople,
  useStartDirect,
} from "./other-chapters";
import {
  otherChaptersTitle,
  outsideRows,
  peopleFailure,
  useFinderState,
  useOtherChaptersRow,
} from "./other-chapters-view";
import { isOutsideRow } from "./shared-conversations";
import { useIsCouncil } from "./tenant-kind";
import { useCreateGroupDm, useGetOrCreateDm } from "./use-chat";
import { useBlockedUserIds } from "./use-chat-safety";
import { useActiveChapterId } from "./use-frapp-client";
import { useChapterRoster, useMemberDisplayNames } from "./use-members";
import { useViewerUserId } from "./use-user";

/** A direct conversation, as both apps' lists hold one. */
type NewMessageConversation = DmSearchConversation &
  Parameters<typeof conversationTitle>[0];

/** Someone in "To", as a chip draws them. */
export type NewMessageChip = {
  key: string;
  name: string;
  face: ConversationFace;
  remove: () => void;
};

/** How many conversations sit over the people: they come first, not instead. */
const CONVERSATIONS_SHOWN = 3;

/**
 * A new message (R15Messages), on web (`NewMessagePane`) and the phone
 * (`NewMessageScreen`): who it is to, what a name finds, and starting it.
 * One name starts a direct conversation and several start a group. A
 * message to exactly the people of a conversation you have goes into it,
 * never into a second one with the same people.
 *
 * Who is offered, and what a name finds, are `dm-search`'s rules: never
 * yourself, the system or a member you blocked, and nobody until the block
 * list has been read, which `note` says in words.
 *
 * Someone at another chapter is written to alone: they are offered only while
 * "To" is empty, and once one is there nobody else is. They live in the draft
 * and nowhere else, since the screen that picks them can stand over this one.
 * A message to somebody else that was being written waits behind theirs, and
 * comes back when they leave To or their message has gone.
 *
 * `send` makes the conversation and opens it; the words go with it and are
 * sent there, through the outbox every send goes through
 * (`stageFirstMessage`). Until the conversation has queued them the box
 * keeps them, dimmed while it starts (`starting`), and they stay the kept
 * draft. Leaving keeps the people and the words for the pencil to bring
 * back, and a start that answers after it closed sends nothing.
 */
export function useNewMessage<C extends NewMessageConversation>({
  conversations,
  draftOwner,
  openConversation,
  failed,
}: {
  /**
   * The member's direct conversations as Messages lists them, those with
   * someone at another chapter too, hidden ones left out.
   */
  conversations: readonly C[];
  /**
   * Who the draft is kept under, as the pencil reads it; `null` until known.
   * Nothing is kept until then: a draft kept under nobody would be the next
   * member's to find.
   */
  draftOwner: string | null;
  /** Opens a conversation in New message's place. */
  openConversation: (channelId: string) => void;
  /** Says why it couldn't be started. */
  failed: (line: string) => void;
}) {
  const viewerId = useViewerUserId();
  const chapterId = useActiveChapterId();
  const roster = useChapterRoster();
  const blockList = useBlockedUserIds();
  const { byId, avatarFor, avatarTintFor } = useMemberDisplayNames();
  const startDm = useGetOrCreateDm({ awaitRefetch: false }).mutateAsync;
  const startGroup = useCreateGroupDm().mutateAsync;
  const startDirect = useStartDirect().mutateAsync;
  const faceOf = useConversationFace();
  const outsideFace = useOutsideFace();
  const finder = useFinderState();
  const chaptersRow = useOtherChaptersRow();
  const isCouncil = useIsCouncil();

  // Opens on what was left the last time.
  const [kept] = useState(() => readNewMessageDraft(draftOwner, chapterId));
  const [picked, setPicked] = useState<readonly string[]>(kept.to);
  const [text, setText] = useState(kept.text);
  const { outside = null, aside } = useSyncExternalStore(
    subscribeNewMessageDrafts,
    () => readNewMessageDraft(draftOwner, chapterId),
    () => kept,
  );
  // Who is signed in became known after it opened: what they kept comes
  // back, unless something has been written here since.
  const [keptFor, setKeptFor] = useState(draftOwner);
  const [heldOutside, setHeldOutside] = useState(outside);
  if (keptFor !== draftOwner) {
    setKeptFor(draftOwner);
    setHeldOutside(outside);
    const theirs = readNewMessageDraft(draftOwner, chapterId);
    if (picked.length === 0 && text === "") {
      setPicked(theirs.to);
      setText(theirs.text);
    }
  } else if (heldOutside !== outside) {
    // Put in To or taken out of it: the draft says who and what is left.
    setHeldOutside(outside);
    const now = readNewMessageDraft(draftOwner, chapterId);
    setPicked(now.to);
    setText(now.text);
  }
  const [query, setQuery] = useState("");
  const [starting, setStarting] = useState(false);
  // Claimed in the press: a second press landing before the next draw would
  // still read `starting` as false, and a group is made anew each time.
  const startingNow = useRef(false);
  // Whether it is still open when a start it sent answers.
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  useEffect(() => {
    if (draftOwner === null) return;
    keepNewMessageDraft(
      draftOwner,
      chapterId,
      outside
        ? { to: NO_ONE, text, outside, ...(aside && { aside }) }
        : { to: picked, text },
    );
  }, [draftOwner, chapterId, picked, text, outside, aside]);

  const blockListReady = blockList.status === "ready";
  const people = useMemo(
    () =>
      messageableMembers({
        roster: (roster.data ?? []) as DmSearchMember[],
        viewerId,
        blockedIds: blockList.ids,
        blockListReady,
      }),
    [roster.data, viewerId, blockList.ids, blockListReady],
  );
  // Someone kept from last time who can't be messaged anymore (blocked
  // since, or gone from the chapter) leaves the field once that is known.
  if (
    roster.data !== undefined &&
    blockListReady &&
    viewerId !== null &&
    picked.some((id) => !people.some((member) => member.user_id === id))
  ) {
    setPicked(
      picked.filter((id) => people.some((member) => member.user_id === id)),
    );
  }
  const result = useMemo(
    () =>
      searchNewMessage({
        query,
        pickedIds: picked,
        conversations,
        titleOf: (channel) => conversationTitle(channel, viewerId, byId),
        people,
        names: byId,
        viewerId,
      }),
    [query, picked, conversations, people, byId, viewerId],
  );
  // The one with exactly who is in To. Someone at another chapter is told by
  // that chapter as well: they can be in this one too, or an officer in two.
  const exact = outside
    ? (conversations.find(
        (channel) =>
          isOutsideRow(channel) &&
          channel.person.user_id === outside.user_id &&
          channel.chapter.id === outside.chapter.id,
      ) ?? null)
    : result.exact;
  const found = useMemo(
    () =>
      outside
        ? exact
          ? [exact]
          : []
        : result.conversations.slice(0, CONVERSATIONS_SHOWN),
    [outside, exact, result],
  );
  const elsewhere = useOutsidePeople(query, {
    enabled:
      finder === "open" &&
      draftOwner !== null &&
      !outside &&
      picked.length === 0,
  });
  // Written to alone, so someone whose conversation is already listed over
  // them would be the same press twice.
  const outsidePeople = useMemo(() => {
    const listed = new Set(
      found.flatMap((channel) =>
        isOutsideRow(channel)
          ? outsidePersonKey({
              user_id: channel.person.user_id,
              chapter: channel.chapter,
            })
          : [],
      ),
    );
    return outsideRows(elsewhere.people).filter(({ key }) => !listed.has(key));
  }, [elsewhere.people, found]);
  const nameOf = (userId: string) => memberLabel(byId[userId], userId);

  // The words stay in the box, dimmed, until the conversation has them:
  // nothing typed is ever cleared on a promise.
  const send = (words: string) => {
    if (startingNow.current || (!outside && picked.length === 0)) return;
    startingNow.current = true;
    setStarting(true);
    void (async () => {
      try {
        const made =
          exact?.id ??
          dmChannelIdOf(
            outside
              ? await startDirect({
                  user_id: outside.user_id,
                  chapter_id: outside.chapter.id,
                })
              : picked.length === 1
                ? await startDm({ member_id: picked[0]! })
                : await startGroup({ member_ids: [...picked] }),
          );
        if (!made) throw new Error("No conversation came back");
        // Closed, or left for another conversation, while it was starting:
        // nothing is sent and nobody is moved. The draft is still kept.
        if (!open.current) return;
        stageFirstMessage(
          made,
          words,
          // As it stood when it was sent: To can change while it starts.
          () => keepNewMessageDraft(draftOwner, chapterId, aside ?? NOTHING),
          draftOwner,
        );
        openConversation(made);
      } catch (error) {
        if (!open.current) return;
        // The words are still in the box: nothing was sent.
        startingNow.current = false;
        setStarting(false);
        failed(
          outside
            ? outsideProblem(error, NEW_MESSAGE_WORDS.startFailed)
            : picked.length === 1
              ? failureLine(error, NEW_MESSAGE_WORDS.startFailed)
              : newGroupFailedBody(error, NEW_MESSAGE_WORDS.startFailed),
        );
      }
    })();
  };

  const remove = (userId: string) =>
    setPicked((now) => now.filter((id) => id !== userId));
  const searching = query.trim().length > 0;
  // Whether a row stands over the people is known first, or it would push them
  // down as it came.
  const rowComing = useFirstHold(finder === "coming", chapterId ?? "");
  const offered = outside || rowComing ? NO_PEOPLE : result.people;
  // To someone written to alone, how the list of people is doing is nothing
  // to them.
  const peopleNote = outside
    ? { ready: true, loading: false, note: null }
    : rowComing
      ? { ready: false, loading: true, note: null }
      : newMessagePeopleNote({ viewerId, roster, blockList });
  const count = found.length + offered.length + outsidePeople.length;
  /** Everywhere has answered the name typed now. */
  const answered = searching && peopleNote.ready && !elsewhere.coming;
  /** What a name that found nobody says. */
  const noMatch =
    answered && !outside && count === 0
      ? dmSearchNoMatches(query, elsewhere.asked && !elsewhere.failed)
      : null;
  const chips: NewMessageChip[] = outside
    ? [
        {
          key: outsidePersonKey(outside),
          name: outside.name,
          // Too small for the letters: they would cover the face.
          face: { ...outsideFace(outside), chapter: undefined },
          remove: () => takeOutsideFromDraft(draftOwner, chapterId),
        },
      ]
    : picked.map((userId) => ({
        key: userId,
        name: nameOf(userId),
        face: { src: avatarFor(userId), tint: avatarTintFor(userId) },
        remove: () => remove(userId),
      }));

  return {
    viewerId,
    picked,
    /** Who is in "To", at another chapter or here, in the order picked. */
    chips,
    /** Whether "To" has anyone, so there is something to send. */
    toSomeone: chips.length > 0,
    /** Who is in "To" is written to alone: nobody can be added beside them. */
    alone: outside !== null,
    /** The row that opens the other chapters: over the people, before a name is typed. */
    chaptersRow: searching || chips.length > 0 ? null : chaptersRow,
    /** Who the name found at other chapters, under the chapter's own people. */
    outsidePeople,
    /** What stands over them: a council's chapters are no one else's. */
    outsideTitle: otherChaptersTitle(isCouncil),
    /** Other chapters couldn't be looked in; who is found here still stands. */
    outsideFailed: peopleFailure(elsewhere),
    pickOutside: (person: OutsidePerson) => {
      writeDraftToOutside(draftOwner, chapterId, person);
      setQuery("");
    },
    text,
    setText,
    query,
    setQuery,
    /** A name is being typed. */
    searching,
    /** Conversations you already have, at most three. */
    conversations: found,
    people: offered,
    /** "To" holds as many as a group may. */
    full: result.full,
    /** Why nobody is listed, so an empty list never reads as "nobody matches". */
    ...peopleNote,
    noMatch,
    /** What a screen reader hears of what the name found. */
    heard:
      noMatch ??
      (answered && count > 0 ? NEW_MESSAGE_WORDS.resultCount(count) : ""),
    nameOf,
    titleOf: (channel: C) => conversationTitle(channel, viewerId, byId),
    /** A conversation's face, `undefined` for a group. */
    faceOf,
    /** The face of someone at another chapter, with its letters. */
    outsideFace,
    avatarFor,
    avatarTintFor,
    /** Who it is to, as the message box names them. */
    toNames: outside
      ? outside.name
      : picked.length === 1
        ? nameOf(picked[0]!)
        : conversationTitle(
            { name: "", type: "GROUP_DM", member_ids: [...picked] },
            viewerId,
            byId,
          ),
    pick: (userId: string) => {
      setPicked((now) => (now.includes(userId) ? now : [...now, userId]));
      setQuery("");
    },
    remove,
    /** Backspace in an empty box takes the last person back. */
    removeLast: () => chips.at(-1)?.remove(),
    starting,
    send,
  };
}

const NO_ONE: readonly string[] = [];
const NO_PEOPLE: readonly DmSearchMember[] = [];
const NOTHING = { to: NO_ONE, text: "" };

/** Whether a new message was left unsent, so the pencil says one is kept. */
export function useNewMessageDraftKept(
  viewerId: string | null,
  chapterId: string | null,
): boolean {
  return useSyncExternalStore(
    subscribeNewMessageDrafts,
    () => hasNewMessageDraft(viewerId, chapterId),
    () => false,
  );
}
