/**
 * Words on their way to the conversation they were sent to: Send in chat on
 * a link in a Frapp Intelligence answer (#8555). It asks only where, as Send
 * in chat on a task does (`staged-card.ts`), and the address then waits in
 * that conversation's message box, after whatever is already written there.
 * Nothing is sent without Send there.
 *
 * One at a time, in memory, never written to the device. Unlike a card, the
 * words may be for a conversation that is already on screen (on the web
 * Frapp Intelligence sits beside one), so an open box takes them at once.
 * Any other conversation opening lets them go, so they can't turn up later
 * in a box the member didn't pick.
 */

type Receive = (words: string) => void;

let staged: { channelId: string; words: string } | null = null;
const boxes = new Map<string, Receive>();

/** Hands `words` to `channelId`'s open box, or holds them until it opens. */
export function stageWords(channelId: string, words: string): void {
  const receive = boxes.get(channelId);
  staged = receive ? null : { channelId, words };
  receive?.(words);
}

/**
 * Takes the words sent to `channelId`, now and while its box is open. Call it
 * once the saved draft is in the box, since the words go after it. Returns
 * what to call as the box goes.
 */
export function receiveStagedWords(
  channelId: string,
  receive: Receive,
): () => void {
  boxes.set(channelId, receive);
  const waiting = staged;
  staged = null;
  if (waiting?.channelId === channelId) receive(waiting.words);
  return () => {
    if (boxes.get(channelId) === receive) boxes.delete(channelId);
  };
}

/** A draft with `words` after it, a space between. */
export function draftWithWords(draft: string, words: string): string {
  return !draft || /\s$/.test(draft) ? draft + words : `${draft} ${words}`;
}
