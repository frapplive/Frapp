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
} from "@repo/chat-core/first-message";
import { NEW_MESSAGE_WORDS } from "@repo/validation";
import { conversationTitle, memberLabel } from "./display-names";
import {
  dmChannelIdOf,
  messageableMembers,
  newGroupFailedBody,
  newMessagePeopleNote,
  searchNewMessage,
  type DmSearchConversation,
  type DmSearchMember,
} from "./dm-search";
import { failureLine } from "./error-copy";
import { useCreateGroupDm, useGetOrCreateDm } from "./use-chat";
import { useBlockedUserIds } from "./use-chat-safety";
import { useActiveChapterId } from "./use-frapp-client";
import { useChapterRoster, useMemberDisplayNames } from "./use-members";
import { useViewerUserId } from "./use-user";

/** A direct conversation, as both apps' lists hold one. */
type NewMessageConversation = DmSearchConversation &
  Parameters<typeof conversationTitle>[0];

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
  /** The member's direct conversations as Messages lists them, hidden ones left out. */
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

  // Opens on what was left the last time.
  const [kept] = useState(() => readNewMessageDraft(draftOwner, chapterId));
  const [picked, setPicked] = useState<readonly string[]>(kept.to);
  const [text, setText] = useState(kept.text);
  // Who is signed in became known after it opened: what they kept comes
  // back, unless something has been written here since.
  const [keptFor, setKeptFor] = useState(draftOwner);
  if (keptFor !== draftOwner) {
    setKeptFor(draftOwner);
    const theirs = readNewMessageDraft(draftOwner, chapterId);
    if (picked.length === 0 && text === "") {
      setPicked(theirs.to);
      setText(theirs.text);
    }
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
    keepNewMessageDraft(draftOwner, chapterId, { to: picked, text });
  }, [draftOwner, chapterId, picked, text]);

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
  const found = useMemo(
    () => result.conversations.slice(0, CONVERSATIONS_SHOWN),
    [result],
  );
  const nameOf = (userId: string) => memberLabel(byId[userId], userId);

  // The words stay in the box, dimmed, until the conversation has them:
  // nothing typed is ever cleared on a promise.
  const send = (words: string) => {
    if (startingNow.current || picked.length === 0) return;
    startingNow.current = true;
    setStarting(true);
    void (async () => {
      try {
        const made =
          result.exact?.id ??
          dmChannelIdOf(
            picked.length === 1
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
          () => keepNewMessageDraft(draftOwner, chapterId, NOTHING),
          draftOwner,
        );
        openConversation(made);
      } catch (error) {
        if (!open.current) return;
        // The words are still in the box: nothing was sent.
        startingNow.current = false;
        setStarting(false);
        failed(
          picked.length === 1
            ? failureLine(error, NEW_MESSAGE_WORDS.startFailed)
            : newGroupFailedBody(error, NEW_MESSAGE_WORDS.startFailed),
        );
      }
    })();
  };

  return {
    viewerId,
    picked,
    text,
    setText,
    query,
    setQuery,
    /** A name is being typed. */
    searching: query.trim().length > 0,
    /** Conversations you already have, at most three. */
    conversations: found,
    people: result.people,
    /** "To" holds as many as a group may. */
    full: result.full,
    /** Why nobody is listed, so an empty list never reads as "nobody matches". */
    ...newMessagePeopleNote({ viewerId, roster, blockList }),
    nameOf,
    titleOf: (channel: C) => conversationTitle(channel, viewerId, byId),
    avatarFor,
    avatarTintFor,
    /** Who it is to, as the message box names them. */
    toNames:
      picked.length === 1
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
    remove: (userId: string) =>
      setPicked((now) => now.filter((id) => id !== userId)),
    /** Backspace in an empty box takes the last person back. */
    removeLast: () => setPicked(picked.slice(0, -1)),
    starting,
    send,
  };
}

const NOTHING = { to: [], text: "" };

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
