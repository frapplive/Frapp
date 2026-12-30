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
  requestIdOfDraft,
  stageFirstMessage,
  subscribeNewMessageDrafts,
  takeOutsideFromDraft,
  type NewMessageDraft,
  type OutsidePerson,
} from "@repo/chat-core/first-message";
import { codeOf } from "@repo/api-sdk";
import {
  BETWEEN_WORDS,
  NEW_MESSAGE_WORDS,
  SHARED_ALREADY_ASKED_CODE,
  SHARED_ASK_FIRST_CODE,
  SHARED_CONVERSATIONS_KEY,
  SHARED_REQUEST_MAX_CHARS,
} from "@repo/validation";
import { useQueryClient } from "@tanstack/react-query";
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
import { useSendRequest } from "./message-requests";
import {
  outsidePersonKey,
  outsideProblem,
  useOutsidePeople,
  useOutsidePerson,
  useStartDirect,
  useWriteToOutside,
} from "./other-chapters";
import {
  otherChaptersTitle,
  outsideRows,
  peopleFailure,
  useFinderState,
  useFindsPeople,
  useOtherChaptersRow,
} from "./other-chapters-view";
import { isOutsideRow, useSharedConversations } from "./shared-conversations";
import {
  reachNow,
  type SharedConversations,
} from "./shared-conversations-cache";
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
 *
 * To someone who can only be asked, the words go as a request
 * (`asRequest`), which isn't a conversation yet: it opens in New message's
 * place, on its own. Someone already asked is never put in To.
 */
export function useNewMessage<C extends NewMessageConversation>({
  conversations,
  draftOwner,
  openConversation,
  openRequest,
  tell,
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
  /** Opens a request in New message's place. */
  openRequest: (requestId: string) => void;
  /** Shows the sentence for someone who can't be written to. */
  tell: (line: string) => void;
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
  const sendRequest = useSendRequest().mutateAsync;
  const queryClient = useQueryClient();
  const shared = useSharedConversations().data;
  const faceOf = useConversationFace();
  const outsideFace = useOutsideFace();
  const finder = useFinderState();
  const findsPeople = useFindsPeople();
  const chaptersRow = useOtherChaptersRow();
  const isCouncil = useIsCouncil();

  // Opens on what was left the last time.
  const [kept] = useState(() => readNewMessageDraft(draftOwner, chapterId));
  const [picked, setPicked] = useState<readonly string[]>(kept.to);
  const [text, setText] = useState(kept.text);
  // What was sent as a request, drawn until the request takes this one's
  // place: its draft goes as it is sent.
  const leaving = useRef<NewMessageDraft | null>(null);
  const { outside = null, aside } = useSyncExternalStore(
    subscribeNewMessageDrafts,
    () => leaving.current ?? readNewMessageDraft(draftOwner, chapterId),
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
  const pickOutside = useWriteToOutside(draftOwner, {
    openRequest,
    openNewMessage: () => setQuery(""),
    tell,
  });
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
    if (draftOwner === null || leaving.current) return;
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
  // A draft can be days old, and their card says how they are reached now.
  const card = useOutsidePerson(
    outside ? { userId: outside.user_id, chapterId: outside.chapter.id } : null,
  ).data;
  const now = outside && reachNow({ ...outside, ...card }, shared);
  // The one with exactly who is in To.
  const exact = !now
    ? result.exact
    : now.to === "conversation"
      ? (conversations.find(({ id }) => id === now.channelId) ?? null)
      : null;
  const asRequest = now?.to === "new" && now.reach === "request";
  /**
   * Sent as a request, not started and then written in. So is what can't be
   * sent: the API's answer to one says why.
   */
  const asks =
    asRequest ||
    now?.to === "asked" ||
    now?.to === "nobody" ||
    (now?.to === "request" && !now.theirs);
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
      findsPeople && draftOwner !== null && !outside && picked.length === 0,
    namesOnly: finder !== "open",
  });
  // Written to alone, so someone whose conversation is already listed over
  // them would be the same press twice. One that takes no words anymore isn't.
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
    return outsideRows(elsewhere.people).filter(
      ({ key, person }) =>
        !listed.has(key) || reachNow(person, shared).to !== "conversation",
    );
  }, [elsewhere.people, found, shared]);
  const nameOf = (userId: string) => memberLabel(byId[userId], userId);

  /**
   * The words go to the conversation they are for, which sends them as it
   * opens. The draft goes once that has them: as it stood when it was sent,
   * since To can change while it starts. `clientMessageId` is the id the words
   * were sent to them under before, if they were.
   */
  const handOver = (
    channelId: string,
    words: string,
    {
      clientMessageId,
      late = false,
    }: { clientMessageId: string | undefined; late?: boolean },
  ) =>
    stageFirstMessage(
      channelId,
      words,
      () => {
        // Something else can have been written since New message closed.
        if (late && !stillTo(outside, words)) return;
        keepNewMessageDraft(draftOwner, chapterId, aside ?? NOTHING);
      },
      draftOwner,
      clientMessageId,
    );
  const stillTo = (person: OutsidePerson | null, words: string) => {
    const kept = readNewMessageDraft(draftOwner, chapterId);
    return (
      person !== null &&
      kept.outside !== undefined &&
      outsidePersonKey(kept.outside) === outsidePersonKey(person) &&
      kept.text.trim() === words.trim()
    );
  };

  /** Asks someone, with `words` as what they are asked. */
  const ask = async (
    person: OutsidePerson,
    words: string,
    clientMessageId: string,
  ) => {
    const { request, conversation } = await sendRequest({
      user_id: person.user_id,
      chapter_id: person.chapter.id,
      content: words.trim(),
      client_message_id: clientMessageId,
    });
    if (conversation) {
      handOver(conversation.id, words, {
        clientMessageId,
        late: !open.current,
      });
      if (open.current) openConversation(conversation.id);
      return;
    }
    // Gone already, whether or not New message is still open to see it.
    const kept = readNewMessageDraft(draftOwner, chapterId);
    if (open.current) leaving.current = kept;
    if (kept.clientMessageId === clientMessageId) {
      keepNewMessageDraft(draftOwner, chapterId, kept.aside ?? NOTHING);
    }
    if (open.current) openRequest(request.id);
  };

  /** What a refusal changes here, before it is said. */
  const learnFrom = (error: unknown, person: OutsidePerson) => {
    const code = codeOf(error);
    if (code === SHARED_ASK_FIRST_CODE) {
      const kept = readNewMessageDraft(draftOwner, chapterId);
      if (kept.outside === person) {
        keepNewMessageDraft(draftOwner, chapterId, {
          ...kept,
          outside: { ...person, reach: "request" },
        });
      }
    } else if (code === SHARED_ALREADY_ASKED_CODE) {
      // From another device: the list was read again before this answered.
      const there = reachNow(
        { ...person, reach: "sent" },
        queryClient.getQueryData<SharedConversations>(SHARED_CONVERSATIONS_KEY),
      );
      if (there.to === "request") openRequest(there.requestId);
    }
  };

  // The words stay in the box, dimmed, until the conversation has them:
  // nothing typed is ever cleared on a promise.
  const send = (words: string) => {
    if (startingNow.current || (!outside && picked.length === 0)) return;
    startingNow.current = true;
    setStarting(true);
    void (async () => {
      try {
        if (outside && asks) {
          return await ask(
            outside,
            words,
            requestIdOfDraft(draftOwner, chapterId),
          );
        }
        const { clientMessageId } = readNewMessageDraft(draftOwner, chapterId);
        const started =
          outside && !exact
            ? await startDirect({
                user_id: outside.user_id,
                chapter_id: outside.chapter.id,
              })
            : null;
        const made =
          exact?.id ??
          dmChannelIdOf(
            started ??
              (picked.length === 1
                ? await startDm({ member_id: picked[0]! })
                : await startGroup({ member_ids: [...picked] })),
          );
        if (!made) throw new Error("No conversation came back");
        // Closed, or left for another conversation, while it was starting:
        // nothing is sent and nobody is moved. The draft is still kept. But a
        // start that accepted what they asked owes them the words: they wait in
        // the conversation, which sends them when it is opened.
        if (!open.current) {
          if (started?.accepted) {
            handOver(made, words, { clientMessageId, late: true });
          }
          return;
        }
        handOver(made, words, { clientMessageId });
        openConversation(made);
      } catch (error) {
        if (!open.current) return;
        // The words are still in the box: nothing was sent.
        startingNow.current = false;
        setStarting(false);
        failed(
          outside
            ? outsideProblem(
                error,
                asks
                  ? BETWEEN_WORDS.requestSendFailed
                  : NEW_MESSAGE_WORDS.startFailed,
              )
            : picked.length === 1
              ? failureLine(error, NEW_MESSAGE_WORDS.startFailed)
              : newGroupFailedBody(error, NEW_MESSAGE_WORDS.startFailed),
        );
        if (outside) learnFrom(error, outside);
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
    /** Puts them in To, or opens the request there is between the two. */
    pickOutside,
    /** The words go as a request, which is said over the box. */
    asRequest,
    /** Why they can't be sent as they are, on Send. */
    needs:
      chips.length === 0
        ? NEW_MESSAGE_WORDS.needsSomeone
        : asks && text.trim().length > SHARED_REQUEST_MAX_CHARS
          ? BETWEEN_WORDS.requestTooLong
          : null,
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
