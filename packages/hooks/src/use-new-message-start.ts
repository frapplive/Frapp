import { useEffect, useRef, useState } from "react";
import { codeOf, statusOf } from "@repo/api-sdk";
import {
  draftKeyOf,
  keepNewMessageDraft,
  leaveFirstMessage,
  NO_DRAFT,
  readNewMessageDraft,
  requestIdOfDraft,
  sameTo,
  stageFirstMessage,
  withoutPeople,
  type DraftPerson,
  type OutsidePerson,
} from "@repo/chat-core/first-message";
import {
  BETWEEN_WORDS,
  NEW_MESSAGE_WORDS,
  SHARED_ALREADY_ASKED_CODE,
  SHARED_ASK_FIRST_CODE,
  SHARED_CONVERSATIONS_KEY,
} from "@repo/validation";
import { useQueryClient } from "@tanstack/react-query";
import { dmChannelIdOf, newGroupFailedBody } from "./dm-search";
import { failureLine } from "./error-copy";
import { useSendRequest } from "./message-requests";
import {
  groupProblem,
  outsideProblem,
  useAskWhoCantGroup,
  useStartDirect,
  useStartGroup,
} from "./other-chapters";
import {
  reachNow,
  type SharedConversations,
} from "./shared-conversations-cache";
import { useCreateGroupDm, useGetOrCreateDm } from "./use-chat";
import type { useNewMessageDraft } from "./use-new-message-draft";

/** What a press on Send starts, by who is in To. */
type Start =
  | { kind: "member"; userId: string }
  | { kind: "members"; userIds: string[] }
  /** One person at another chapter: `asks` sends the words as a request. */
  | { kind: "outsider"; person: OutsidePerson; asks: boolean }
  | { kind: "group" };

function startOf(to: readonly DraftPerson[], asks: boolean): Start {
  const [first] = to;
  if (to.length === 1 && first !== undefined) {
    return typeof first === "string"
      ? { kind: "member", userId: first }
      : { kind: "outsider", person: first, asks };
  }
  const own = to.filter((person) => typeof person === "string");
  return own.length === to.length
    ? { kind: "members", userIds: own }
    : { kind: "group" };
}

/** Where the words go, and whether it takes them now. */
type Made = {
  id: string;
  /** Starting it accepted what they had asked. */
  accepted?: boolean;
  textsLeft?: number | null;
};

/**
 * Sends a new message: into the conversation there is with exactly those people
 * (`exact`), or into the one it starts, which it opens. The words go with it
 * and are sent there, through the outbox every send goes through. Until that
 * has them they are still the kept draft, and nothing is cleared on a promise.
 */
export function useNewMessageStart({
  draftOwner,
  chapterId,
  message: { draft, change, freeze },
  exact,
  asks,
  openConversation,
  openRequest,
  failed,
}: {
  draftOwner: string | null;
  chapterId: string | null;
  message: ReturnType<typeof useNewMessageDraft>;
  exact: Made | null;
  /** Who it is to can only be asked. */
  asks: boolean;
  openConversation: (channelId: string) => void;
  openRequest: (requestId: string) => void;
  failed: (line: string) => void;
}): { starting: boolean; send: (words: string) => void } {
  const startDm = useGetOrCreateDm({ awaitRefetch: false }).mutateAsync;
  const startMembers = useCreateGroupDm().mutateAsync;
  const startDirect = useStartDirect().mutateAsync;
  const startGroup = useStartGroup().mutateAsync;
  const sendRequest = useSendRequest().mutateAsync;
  const askWhoCantGroup = useAskWhoCantGroup();
  const queryClient = useQueryClient();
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

  const send = (words: string) => {
    const { to, aside, fromAll } = draft;
    if (startingNow.current || to.length === 0) return;
    startingNow.current = true;
    setStarting(true);
    const start = startOf(to, asks);

    /**
     * The words go to the conversation they are for, which sends them as it
     * opens. The draft goes once that has them: as it stood when it was sent,
     * since To can change while it starts.
     */
    const handOver = (
      { id, textsLeft }: Made,
      clientMessageId: string | undefined,
    ) => {
      const late = !open.current;
      const taken = () => {
        // Something else can have been written since New message closed.
        if (late) {
          const kept = readNewMessageDraft(draftOwner, chapterId);
          if (!sameTo(kept.to, to) || kept.text.trim() !== words.trim()) return;
        }
        keepNewMessageDraft(draftOwner, chapterId, aside ?? NO_DRAFT);
      };
      if (textsLeft === 0) leaveFirstMessage(id, words, taken, draftOwner);
      else stageFirstMessage(id, words, taken, draftOwner, clientMessageId);
      if (late) return;
      freeze(draft);
      openConversation(id);
    };

    /** Asks someone, with the words as what they are asked. */
    const ask = async (person: OutsidePerson) => {
      const clientMessageId = requestIdOfDraft(draftOwner, chapterId);
      const { request, conversation } = await sendRequest({
        user_id: person.user_id,
        chapter_id: person.chapter.id,
        content: words.trim(),
        client_message_id: clientMessageId,
      });
      if (conversation) {
        return handOver(
          { id: conversation.id, textsLeft: conversation.texts_left },
          clientMessageId,
        );
      }
      // Gone already, whether or not New message is still open to see it.
      const kept = readNewMessageDraft(draftOwner, chapterId);
      if (open.current) freeze(kept);
      if (kept.clientMessageId === clientMessageId) {
        keepNewMessageDraft(draftOwner, chapterId, kept.aside ?? NO_DRAFT);
      }
      if (open.current) openRequest(request.id);
    };

    const begin = async (): Promise<Made> => {
      switch (start.kind) {
        case "outsider": {
          const row = await startDirect({
            user_id: start.person.user_id,
            chapter_id: start.person.chapter.id,
          });
          return {
            id: row.id,
            accepted: row.accepted,
            textsLeft: row.texts_left,
          };
        }
        case "group": {
          const { conversation } = await startGroup({
            people: to.map((person) =>
              typeof person === "string"
                ? { user_id: person, chapter_id: chapterId! }
                : { user_id: person.user_id, chapter_id: person.chapter.id },
            ),
            ...(fromAll && { from_all: true }),
          });
          return { id: conversation.id, textsLeft: conversation.texts_left };
        }
        default: {
          const id = dmChannelIdOf(
            start.kind === "member"
              ? await startDm({ member_id: start.userId })
              : await startMembers({ member_ids: start.userIds }),
          );
          if (!id) throw new Error("No conversation came back");
          return { id };
        }
      }
    };

    /** Why it didn't start, in words. */
    const problem = (error: unknown): string => {
      switch (start.kind) {
        case "outsider":
          return outsideProblem(
            error,
            start.asks
              ? BETWEEN_WORDS.requestSendFailed
              : NEW_MESSAGE_WORDS.startFailed,
          );
        case "group":
          return groupProblem(error);
        case "member":
          return failureLine(error, NEW_MESSAGE_WORDS.startFailed);
        case "members":
          return newGroupFailedBody(error, NEW_MESSAGE_WORDS.startFailed);
      }
    };

    /** What a refusal changes here, once it is said. */
    const learnFrom = async (error: unknown) => {
      if (start.kind === "group") {
        if (statusOf(error) !== 404) return;
        const cant = await askWhoCantGroup(to);
        // They stay where nobody can be told apart: each can be written to, and
        // not with one of the others. So do they where nobody would be left,
        // or the words would go on to whoever was set aside for them.
        change((now) =>
          now.to.every((each) => cant.has(draftKeyOf(each)))
            ? now
            : withoutPeople(now, cant),
        );
        return;
      }
      if (start.kind !== "outsider") return;
      const { person } = start;
      const code = codeOf(error);
      if (code === SHARED_ASK_FIRST_CODE) {
        const asked = {
          ...person,
          reach: "request",
          can_group: false,
        } as const;
        change((now) => ({
          ...now,
          to: now.to.map((each) => (each === person ? asked : each)),
        }));
      } else if (code === SHARED_ALREADY_ASKED_CODE) {
        // From another device: the list was read again before this answered.
        const there = reachNow(
          { ...person, reach: "sent" },
          queryClient.getQueryData<SharedConversations>(
            SHARED_CONVERSATIONS_KEY,
          ),
        );
        if (there.to === "request") openRequest(there.requestId);
      }
    };

    void (async () => {
      try {
        if (start.kind === "outsider" && start.asks) {
          return await ask(start.person);
        }
        const { clientMessageId } = draft;
        const made = exact ?? (await begin());
        // Closed, or left for another conversation, while it was starting:
        // nothing is sent and nobody is moved. The draft is still kept. But a
        // start that accepted what they asked owes them the words: they wait in
        // the conversation, which sends them when it is opened.
        if (open.current || made.accepted) handOver(made, clientMessageId);
      } catch (error) {
        if (!open.current) return;
        // The words are still in the box: nothing was sent.
        startingNow.current = false;
        setStarting(false);
        failed(problem(error));
        await learnFrom(error);
      }
    })();
  };
  return { starting, send };
}
