import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import {
  applyBlockList,
  blockClearance,
  contradictingRows,
  reconcileContradiction,
  rowsToRemember,
  type BlockedThread,
  type BlockState,
} from "@repo/chat-core/blocks";
import { drawnInConversation } from "@repo/chat-core/deleted";
import { blockIdsWithFloor } from "@repo/chat-core/first-chunk";
import type { ChatMessage } from "@repo/chat-core/types";
import { useConversationPeople } from "./conversation-people";
import { useBlockedUserIds, type BlockedUserIds } from "./use-chat-safety";

const NO_IDS: ReadonlySet<string> = new Set();

export interface ThreadBlockList {
  /** The list hook itself, for the notice's status, retry and spinner. */
  blockList: BlockedUserIds;
  /** What every row, quote and reaction in the thread is classified against. */
  blockState: BlockState;
  /**
   * The thread after the list: rendered rows, and how many are held. Deleted
   * messages are left out before the list classifies anything
   * (`drawnInConversation`), so they are neither rows nor counted as held,
   * except a thread parent whose replies are still there to read.
   */
  thread: BlockedThread;
}

/**
 * A conversation's block-list plumbing (#2313, #2257, #2315), in one hook so
 * a screen cannot wire half of it, over the rules in `@repo/chat-core/blocks`
 * (`spec/behavior/chat/README.md` § The masking contract):
 *
 * 1. Classifies every cached row (`applyBlockList`) against the list, this
 *    client's confirmed changes, and this session's clearances.
 * 2. Records every row a `ready` list shows, and every server-cleared row
 *    shown while it is not ready (`rowsToRemember`, `blockClearance`), so an
 *    outage holds only what first arrives during it.
 * 3. Re-reads the list once per distinct set of masked REST rows a ready list
 *    is contradicted by (`reconcileContradiction`): what a block made on
 *    another device looks like until the list is re-read. Once per set, not
 *    once per read: a masked copy that outlived an unblock keeps contradicting
 *    the list, and re-reading on every answer would poll. The set is forgotten
 *    once a ready list stops being contradicted, so the same rows
 *    contradicting it again later are a new question.
 *
 * Clearances are passed to the classifier only while the list is not ready. A
 * ready list never consults them, and holding them out keeps `blockState`
 * stable while new rows are recorded. While the list is not ready a recording
 * re-classifies once and changes nothing, since the rows it adds were already
 * visible, so the effect settles after one pass.
 *
 * `viewerId` is `null` while identity is unresolved; the timeline withholds
 * its rows then anyway (#2243), and nothing is recorded without a viewer.
 *
 * Both apps' conversations and threads run on this (#8783). `floor` is the
 * block list as each app kept it from an earlier visit (web's beside its
 * first-chunk tails, #2688; the phone's from its last launch, #5768). Until
 * the list has been read this session the ids carry it (`blockIdsWithFloor`),
 * because kept rows paint before the list answers and carry old verdicts.
 * `null` or an empty set is the behaviour without one.
 *
 * Inside a conversation between chapters the list is everyone the viewer
 * blocked anywhere. The chapter's floor still holds there, since each block in
 * it is one of them.
 */
export function useThreadBlockList(
  messages: readonly ChatMessage[],
  viewerId: string | null,
  floor: ReadonlySet<string> | null,
): ThreadBlockList {
  const blockList = useBlockedUserIds(
    useConversationPeople() ? "between" : "chapter",
  );
  const clearance = useSyncExternalStore(
    blockClearance.subscribe,
    () => blockClearance.snapshot(viewerId),
    () => blockClearance.snapshot(viewerId),
  );
  const isReady = blockList.status === "ready";
  const cleared = isReady ? NO_IDS : clearance;

  const { ids: liveIds, unblocked, readAt } = blockList;
  const ids = useMemo(
    () => blockIdsWithFloor({ ids: liveIds, unblocked, readAt }, floor),
    [liveIds, unblocked, readAt, floor],
  );

  const blockState = useMemo<BlockState>(
    () => ({
      status: blockList.status,
      ids,
      unblocked,
      cleared,
    }),
    [blockList.status, ids, unblocked, cleared],
  );

  // Deleted messages leave the conversation (Paul, 2026-12-01), so they are
  // taken out first: a held count must not promise rows that never draw.
  const drawnMessages = useMemo(() => {
    const drawn = messages.filter(drawnInConversation);
    return drawn.length === messages.length ? messages : drawn;
  }, [messages]);
  const thread = useMemo(
    () => applyBlockList(drawnMessages, blockState, viewerId),
    [drawnMessages, blockState, viewerId],
  );

  useEffect(() => {
    if (viewerId === null) return;
    blockClearance.record(
      viewerId,
      rowsToRemember(thread.rows, viewerId, isReady),
    );
  }, [isReady, thread.rows, viewerId]);

  const contradicted = useMemo(
    () => contradictingRows(messages, blockState).join(","),
    [messages, blockState],
  );
  const reconciledFor = useRef("");
  const { retry } = blockList;
  useEffect(() => {
    const step = reconcileContradiction(
      contradicted,
      isReady,
      reconciledFor.current,
    );
    reconciledFor.current = step.reconciledFor;
    if (step.reread) retry();
  }, [contradicted, isReady, retry]);

  return { blockList, blockState, thread };
}
