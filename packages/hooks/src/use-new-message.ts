import { useEffect, useMemo, useState } from "react";
import {
  draftKeyOf,
  outsidePersonKey,
  readNewMessageDraft,
  withoutGone,
  withoutPeople,
  withPerson,
  withWords,
} from "@repo/chat-core/first-message";
import {
  BETWEEN_WORDS,
  MAX_GROUP_DM_MEMBERS,
  NEW_MESSAGE_WORDS,
  SHARED_REQUEST_MAX_CHARS,
} from "@repo/validation";
import {
  useConversationFace,
  useOutsideFace,
  type ConversationFace,
} from "./conversation-face";
import { conversationTitle, memberLabel } from "./display-names";
import {
  dmSearchNoMatches,
  messageableMembers,
  newMessagePeopleNote,
  searchNewMessage,
  type DmSearchConversation,
  type DmSearchMember,
} from "./dm-search";
import { useFirstHold } from "./first-try";
import { isAlone, whoIsOffered } from "./new-message-offers";
import {
  SHORTEST_NAME,
  useGroupPeople,
  useOutsidePeople,
  useOutsidePerson,
  useWriteToOutside,
  type OutsidePerson,
} from "./other-chapters";
import {
  otherChaptersTitle,
  outsideRows,
  peopleFailure,
  useFinderState,
  useFindsPeople,
  useOtherChaptersRow,
} from "./other-chapters-view";
import {
  isOutsideRow,
  othersIn,
  useSharedConversations,
} from "./shared-conversations";
import {
  groupsIn,
  reachNow,
  type SharedConversations,
} from "./shared-conversations-cache";
import { useIsCouncil } from "./tenant-kind";
import { useBlockedUserIds } from "./use-chat-safety";
import { useActiveChapterId } from "./use-frapp-client";
import { useChapterRoster, useMemberDisplayNames } from "./use-members";
import { useNewMessageDraft } from "./use-new-message-draft";
import { useNewMessageStart } from "./use-new-message-start";
import { useViewerUserId } from "./use-user";

export { useNewMessageDraftKept } from "./use-new-message-draft";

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
 * People at other chapters can be in one with them (`whoIsOffered` says who),
 * and someone who can only be asked is written to alone. A message to somebody
 * else that was being written waits behind one to them, and comes back when
 * they leave To or their message has gone.
 *
 * `send` makes the conversation and opens it with the words
 * (`useNewMessageStart`). Until that has them the box keeps them, dimmed while
 * it starts (`starting`), and they stay the kept draft. Leaving keeps the
 * people and the words for the pencil to bring back, and a start that answers
 * after it closed sends nothing.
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
  const shared = useSharedConversations().data;
  const faceOf = useConversationFace();
  const outsideFace = useOutsideFace();
  const finder = useFinderState();
  const findsPeople = useFindsPeople();
  const chaptersRow = useOtherChaptersRow();
  const isCouncil = useIsCouncil();
  const message = useNewMessageDraft(draftOwner, chapterId);
  const { draft, change } = message;
  const { to, text } = draft;
  const [query, setQuery] = useState("");
  const searching = query.trim().length > 0;
  // Whether anyone in To was picked in this box, where the next name goes too.
  const [pickedHere, setPickedHere] = useState(false);
  const writeTo = useWriteToOutside(draftOwner, {
    openRequest,
    openNewMessage: () => setQuery(""),
    tell,
  });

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
  const known = roster.data !== undefined && blockListReady && !!viewerId;
  useEffect(() => {
    if (!known) return;
    const messageable = new Set(people.map((member) => member.user_id));
    const gone = to.filter(
      (each) => typeof each === "string" && !messageable.has(each),
    );
    if (gone.length > 0) {
      change((now) => withoutGone(now, new Set(gone.map(draftKeyOf))));
    }
  }, [known, people, to, change]);

  const [first] = to;
  /** The one person in To, where they are at another chapter. */
  const outsider =
    to.length === 1 && typeof first === "object" ? first : undefined;
  // A draft can be days old, and their card says how they are reached now.
  const card = useOutsidePerson(
    outsider
      ? { userId: outsider.user_id, chapterId: outsider.chapter.id }
      : null,
  ).data;
  const toNow = useMemo(
    () =>
      outsider && card
        ? [{ ...outsider, can_group: card.can_group ?? false }]
        : to,
    [outsider, card, to],
  );
  const alone = isAlone(toNow);
  const besideOutsiders =
    !alone && to.some((person) => typeof person !== "string");
  // Read only once somebody of another chapter is in To, or a name typed
  // beside people of this one is about to find some.
  const needsIds =
    besideOutsiders ||
    (findsPeople &&
      to.length > 0 &&
      !alone &&
      query.trim().length >= SHORTEST_NAME);
  const idsRead = useGroupPeople({ enabled: needsIds });
  const groupIds = useMemo(
    () =>
      idsRead.data ? new Set(idsRead.data) : idsRead.isError ? "failed" : null,
    [idsRead.data, idsRead.isError],
  );
  const offers = useMemo(
    () => whoIsOffered({ to: toNow, groupIds, findsPeople }),
    [toNow, groupIds, findsPeople],
  );
  const result = useMemo(
    () =>
      searchNewMessage({
        query,
        to,
        conversations,
        titleOf: (channel) => conversationTitle(channel, viewerId, byId),
        othersOf: (channel) => othersIn(channel, viewerId, byId),
        people: people.filter((member) => offers.own(member.user_id)),
      }),
    [query, to, conversations, people, offers, byId, viewerId],
  );
  const now = outsider && reachNow({ ...outsider, ...card }, shared);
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
      outsider && !searching
        ? exact
          ? [exact]
          : []
        : result.conversations.slice(0, CONVERSATIONS_SHOWN),
    [outsider, searching, exact, result],
  );
  const { starting, send } = useNewMessageStart({
    draftOwner,
    chapterId,
    message,
    exact: exact && { id: exact.id, textsLeft: textsLeftIn(shared, exact.id) },
    asks,
    openConversation,
    openRequest,
    failed,
  });

  // Whether a row stands over the people is known first, or it would push them
  // down as it came.
  const rowComing = useFirstHold(finder === "coming", chapterId ?? "");
  const waits = { ready: false, loading: true, note: null };
  const nothingToSay = { ready: true, loading: false, note: null };
  const everyone = newMessagePeopleNote({ viewerId, roster, blockList });
  // To someone written to alone, how the list of people is doing is nothing
  // to them.
  const peopleNote = alone
    ? nothingToSay
    : rowComing
      ? waits
      : everyone.ready && besideOutsiders && offers.full === null
        ? newMessagePeopleNote({ viewerId, roster: idsRead, blockList })
        : everyone;
  const elsewhere = useOutsidePeople(query, {
    enabled:
      findsPeople &&
      draftOwner !== null &&
      (offers.others === "offered" || offers.others === "unread"),
    namesOnly: finder !== "open",
  });
  // Under the chapter's own, so they wait for those: they would be pushed down.
  const held = besideOutsiders && peopleNote.loading;
  const outsidePeople = useMemo(() => {
    if (held) return [];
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
    // Someone who is only written to alone, and whose conversation is listed
    // over them, would be the same press twice. One that takes no words anymore
    // isn't.
    return outsideRows(elsewhere.people).filter(
      ({ key, person }) =>
        offers.outside(person) &&
        (person.can_group ||
          !listed.has(key) ||
          reachNow(person, shared).to !== "conversation"),
    );
  }, [held, elsewhere.people, offers, found, shared]);
  const nameOf = (userId: string) => memberLabel(byId[userId], userId);

  const offered = rowComing ? NO_PEOPLE : result.people;
  const count = found.length + offered.length + outsidePeople.length;
  /** Everywhere has answered the name typed now. */
  const answered =
    searching &&
    peopleNote.ready &&
    !elsewhere.coming &&
    !(needsIds && offers.others === "unread");
  const nobody = answered && !alone && count === 0;
  // With the chapter's own full, others still fit, and are found only by name.
  // One of the chapter's own is hidden then, so it can't be said that nobody
  // has their name.
  const most =
    offers.full ??
    (offers.ownFull && (nobody || !searching) ? MAX_GROUP_DM_MEMBERS : null);
  const full =
    most === null
      ? null
      : NEW_MESSAGE_WORDS.full(
          most,
          findsPeople && most === MAX_GROUP_DM_MEMBERS,
        );
  const lookedElsewhere = elsewhere.asked && !elsewhere.failed;
  /** What a name that found nobody says. */
  const noMatch =
    nobody && full === null
      ? dmSearchNoMatches(
          query,
          offers.limited
            ? offers.others === "none" || lookedElsewhere
              ? "addable"
              : "chapterAddable"
            : lookedElsewhere
              ? "everywhere"
              : "chapter",
        )
      : null;
  const chips: NewMessageChip[] = to.map((person) => {
    const key = draftKeyOf(person);
    const remove = () => {
      change((each) => withoutPeople(each, new Set([key])));
      if (to.length === 1) setPickedHere(false);
    };
    return typeof person === "string"
      ? {
          key,
          name: nameOf(person),
          face: { src: avatarFor(person), tint: avatarTintFor(person) },
          remove,
        }
      : {
          key,
          name: person.name,
          // Too small for the letters: they would cover the face.
          face: { ...outsideFace(person), chapter: undefined },
          remove,
        };
  });

  return {
    viewerId,
    /** Who is in "To", at another chapter or here, in the order picked. */
    chips,
    /** Whether "To" has anyone, so there is something to send. */
    toSomeone: chips.length > 0,
    /** Who is in "To" is written to alone: nobody can be added beside them. */
    alone,
    /**
     * The words are what is left to write: nobody can be added, or who is in To
     * came from their card or chapter with nobody else in mind.
     */
    wordsNext: alone || (besideOutsiders && !pickedHere),
    /** The row that opens the other chapters: over the people, before a name is typed. */
    chaptersRow: searching || chips.length > 0 ? null : chaptersRow,
    /** Who the name found at other chapters, under the chapter's own people. */
    outsidePeople,
    /** What stands over them: a council's chapters are no one else's. */
    outsideTitle: otherChaptersTitle(isCouncil),
    /** Other chapters couldn't be looked in; who is found here still stands. */
    outsideFailed: peopleFailure(
      needsIds && offers.others === "failed"
        ? {
            failed: true,
            error: idsRead.error,
            retry: () => void idsRead.refetch(),
            retrying: idsRead.isFetching,
          }
        : elsewhere,
    ),
    /**
     * Puts them in To beside who is there, or on their own; or opens the
     * request there is between the two. Answers whether the box still takes a
     * name: nothing was opened, and more can be beside whoever is in To.
     */
    pickOutside: (person: OutsidePerson): boolean => {
      setPickedHere(true);
      if (to.length === 0 || !offers.outside(person)) {
        return (
          writeTo(person) &&
          !isAlone(readNewMessageDraft(draftOwner, chapterId).to)
        );
      }
      change((each) => withPerson(each, person));
      setQuery("");
      return true;
    },
    /** The words go as a request, which is said over the box. */
    asRequest,
    /** Why they can't be sent as they are, on Send. */
    needs:
      chips.length === 0
        ? NEW_MESSAGE_WORDS.needsSomeone
        : offers.over
          ? full
          : asks && text.trim().length > SHARED_REQUEST_MAX_CHARS
            ? BETWEEN_WORDS.requestTooLong
            : null,
    text,
    setText: (words: string) => change((each) => withWords(each, words)),
    query,
    setQuery,
    /** A name is being typed. */
    searching,
    /** Conversations you already have, at most three. */
    conversations: found,
    people: offered,
    /** How many a group holds, once nobody else listed fits in "To". */
    full,
    /** Why nobody is listed, so an empty list never reads as "nobody matches". */
    ...peopleNote,
    noMatch,
    /** What a screen reader hears of what the name found. */
    heard:
      noMatch ??
      (searching && full
        ? full
        : answered && count > 0
          ? NEW_MESSAGE_WORDS.resultCount(count)
          : ""),
    nameOf,
    titleOf: (channel: C) => conversationTitle(channel, viewerId, byId),
    /** A conversation's face, `undefined` for a group. */
    faceOf,
    /** The face of someone at another chapter, with its letters. */
    outsideFace,
    avatarFor,
    avatarTintFor,
    /** Who it is to, as the message box names them. */
    toNames:
      chips.length === 1
        ? chips[0]!.name
        : conversationTitle(
            { name: "", type: "SHARED_GROUP", people: chips },
            viewerId,
            byId,
          ),
    pick: (userId: string) => {
      setPickedHere(true);
      change((each) => withPerson(each, userId));
      setQuery("");
    },
    /** Backspace in an empty box takes the last person back. */
    removeLast: () => chips.at(-1)?.remove(),
    starting,
    send,
  };
}

const NO_PEOPLE: readonly DmSearchMember[] = [];

/** How many texts one between chapters takes before a reply, `null` for any. */
function textsLeftIn(
  list: SharedConversations | undefined,
  channelId: string,
): number | null {
  const row = [...(list?.direct ?? []), ...groupsIn(list)].find(
    ({ id }) => id === channelId,
  );
  return row && !row.closed ? row.texts_left : null;
}
