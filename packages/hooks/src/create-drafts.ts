"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import type { ActionFailure } from "@repo/chat-core/failed-send-notice";
import {
  PLUS_MENU_ROWS,
  type PlusMenuRowCommand,
} from "@repo/chat-core/plus-menu";
import {
  dropAllKeptDrafts,
  hasKeptDraft,
  onDropAllKeptDrafts,
  readKeptDraft,
  writeKeptDraft,
} from "./kept-drafts";
import { useSaveFailure } from "./use-failure-line";

/**
 * A form the new chat's plus opens (R6Composer; web #6450 step 3c, the
 * phone's #7037): web docks it beside the conversation, the phone pushes it
 * over.
 */
export type CreateKind = PlusMenuRowCommand;

/** Whether `kind` (an address's, a pane's) names one of the plus's forms. */
export function isCreateKind(
  kind: string | null | undefined,
): kind is CreateKind {
  return (PLUS_MENU_ROWS as readonly string[]).includes(kind ?? "");
}

/**
 * The plus's forms keep their drafts: one per form per
 * conversation, for this tab or this run of the app, kept when the form goes
 * away (a thread takes web's pane, another conversation opens, a back arrow
 * or a swipe back) and dropped only when the form posts or the member
 * discards it. Keyed by the member too, so another account signed in here
 * never opens on one. Both apps share it, so the two keep drafts alike.
 *
 * A form owns its fields while it is open and reports each edit here; only
 * which forms hold a draft is read back as state, for the plus's Draft mark.
 *
 * They live in the one form-draft store (`kept-drafts.ts`, #7092), so the
 * sign-out, account swap and chapter switch that drop every kept draft drop
 * these too, and the Draft marks go with them.
 */
const listeners = new Set<() => void>();
let version = 0;

const keyOf = (viewerId: string | null, channelId: string, kind: CreateKind) =>
  `draft:create\u0000${viewerId ?? ""}\u0000${channelId}\u0000${kind}`;

function changed() {
  version += 1;
  for (const listener of listeners) listener();
}

onDropAllKeptDrafts(changed);

export function keptCreateDraft<T>(
  viewerId: string | null,
  channelId: string,
  kind: CreateKind,
): T | undefined {
  return readKeptDraft<T>(keyOf(viewerId, channelId, kind));
}

/** Keeps `draft`, or drops the kept one when `draft` is `undefined`. */
export function keepCreateDraft(
  viewerId: string | null,
  channelId: string,
  kind: CreateKind,
  draft: unknown,
): void {
  const key = keyOf(viewerId, channelId, kind);
  const had = hasKeptDraft(key);
  writeKeptDraft(key, draft);
  // Only whether one is kept is state: typing doesn't re-render the chat.
  if (had !== hasKeptDraft(key)) changed();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Which of the conversation's forms hold a draft, for the plus's marks. */
export function useKeptCreateKinds(
  viewerId: string | null,
  channelId: string,
): ReadonlySet<CreateKind> {
  // Re-read whenever a draft is kept or dropped anywhere.
  useSyncExternalStore(
    subscribe,
    () => version,
    () => version,
  );
  const kinds = new Set<CreateKind>();
  for (const kind of PLUS_MENU_ROWS) {
    if (hasKeptDraft(keyOf(viewerId, channelId, kind))) kinds.add(kind);
  }
  return kinds;
}

const waitingKeyOf = (viewerId: string | null, channelId: string) =>
  `draft:card\u0000${viewerId ?? ""}\u0000${channelId}`;

/**
 * The changes made in a waiting card's form, opened again by its pencil
 * (#8187), kept apart from the new form's draft: kept when something else
 * takes web's pane, so pressing the card again finds them, and let go with
 * Update, the form's X, or the card itself.
 */
const editKeyOf = (
  viewerId: string | null,
  channelId: string,
  kind: CreateKind,
) => `draft:card-edit\u0000${viewerId ?? ""}\u0000${channelId}\u0000${kind}`;

/**
 * The card waiting in a conversation's composer (#8187), kept with that
 * conversation's words when the member goes elsewhere and back, for this
 * tab or this run of the app. In the one form-draft store, so sign-out, an
 * account swap and a chapter switch drop it with the rest.
 */
export function useWaitingCard<C>(
  viewerId: string | null,
  channelId: string,
): readonly [C | null, (card: C | null) => void] {
  useSyncExternalStore(
    subscribe,
    () => version,
    () => version,
  );
  const key = waitingKeyOf(viewerId, channelId);
  const card = readKeptDraft<C>(key) ?? null;
  const set = useCallback(
    (next: C | null) => {
      writeKeptDraft(waitingKeyOf(viewerId, channelId), next ?? undefined);
      // Changes half-made to the card that was here don't carry to another.
      for (const kind of PLUS_MENU_ROWS) {
        writeKeptDraft(editKeyOf(viewerId, channelId, kind), undefined);
      }
      changed();
    },
    [viewerId, channelId],
  );
  return [card, set] as const;
}

/** The card waiting in a conversation's composer, outside React. */
export function keptWaitingCard<C>(
  viewerId: string | null,
  channelId: string,
): C | undefined {
  return readKeptDraft<C>(waitingKeyOf(viewerId, channelId));
}

/** What a refused post is recorded under, whichever form it was of. */
const POST_FAILED = "create-drafts: not posted";

/** Forgets every kept create draft: for tests. */
export function forgetCreateDrafts(): void {
  dropAllKeptDrafts();
}

/**
 * One plus form's draft: the kept one or `blank`, kept on every change,
 * with whether it opened kept, what Discard does with it, and its post.
 * Web's create pane and the phone's create screen share it, so a draft
 * behaves the same in both.
 *
 * `onDone` is what the window does once a post lands: web closes its pane,
 * the phone goes back to the conversation. `settle` is what the post means to
 * anything else: a suggestion answered, a card linked.
 */
export function useCreateDraft<T>(
  {
    viewerId,
    channelId,
    onDone,
    settle,
    editing,
  }: {
    viewerId: string | null;
    channelId: string;
    onDone: () => void;
    settle?: () => void;
    /**
     * The draft of a card waiting in the composer, opened again by its
     * pencil (#8187): the form starts from it, or from the changes kept
     * when its pane was last taken, and keeps those apart from a new form's.
     */
    editing?: T;
  },
  kind: CreateKind,
  blank: () => T,
) {
  const editKey =
    editing === undefined ? null : editKeyOf(viewerId, channelId, kind);
  const [kept] = useState(() =>
    editing === undefined
      ? keptCreateDraft<T>(viewerId, channelId, kind)
      : undefined,
  );
  const [edited] = useState(() =>
    editKey ? readKeptDraft<T>(editKey) : undefined,
  );
  const [draft, setDraft] = useState<T>(
    () => edited ?? editing ?? kept ?? blank(),
  );
  const [restored, setRestored] = useState(kept !== undefined);
  // Changes kept from before count as changes: Update takes them.
  const [touched, setTouched] = useState(edited !== undefined);
  const keep = useCallback(
    (next: T | undefined) =>
      editKey
        ? writeKeptDraft(editKey, next)
        : keepCreateDraft(viewerId, channelId, kind, next),
    [editKey, viewerId, channelId, kind],
  );
  const update = (next: T) => {
    setTouched(true);
    setDraft(next);
    keep(next);
  };
  const drop = useCallback(() => keep(undefined), [keep]);
  const [posting, setPosting] = useState(false);
  const { failure, here, movePage, clear, say } = useSaveFailure(
    POST_FAILED,
    edited ?? kept,
  );
  const keptNow = () =>
    editKey
      ? readKeptDraft<T>(editKey)
      : keptCreateDraft<T>(viewerId, channelId, kind);
  /**
   * Posts the draft: `run` answers what refused it, or `null`. The draft is
   * let go at once, so the form opened again while the post is on its way
   * starts blank rather than posting it twice, and comes back if the post
   * is refused, with what part of it went where `run` says so (`mark`).
   * A post can answer after the member moved on. What refused it is said
   * wherever they are (`useSaveFailure`), `settle` runs all the same, and
   * `onDone` only where this form is still there to leave (`useMovePage`).
   * `sent` is the draft that went, where the press added to the one on
   * screen (a step still being typed, #8774).
   */
  const send = async (
    run: () => Promise<(ActionFailure & { mark?: (held: T) => T }) | null>,
    sent: T = draft,
  ) => {
    if (posting) return;
    setPosting(true);
    clear();
    // Tried again once the form has gone, another may have been started since.
    if (here.current || keptNow() === sent) drop();
    const refused = await run();
    setPosting(false);
    if (refused) {
      const { mark = (held: T) => held } = refused;
      const held = mark(sent);
      // Something else may have been typed since, which stays.
      const since = keptNow();
      keep(since === undefined ? held : mark(since));
      setDraft((now) => (now === sent ? held : mark(now)));
      say(refused, () => void send(run, held), held);
      return;
    }
    movePage(onDone);
    settle?.();
  };
  /**
   * Puts the draft in the composer as a card instead of posting it (#8187):
   * the card is made on Send there and carries this draft, so its pencil
   * opens the form again filled in. The form's kept draft (a new form's, or
   * an edit's changes) is let go, as a post lets it go: the card holds it.
   * `sent` as `send` takes it.
   */
  const stage = (place: (draft: T) => void, sent: T = draft) => {
    drop();
    setTouched(false);
    place(sent);
    onDone();
  };
  return {
    draft,
    update,
    restored,
    posting,
    failure,
    send,
    stage,
    /** Whether the member changed anything since the form opened. */
    touched,
    /** Whether the X would throw work away: what is being posted still goes. */
    changed: !posting && (restored || touched),
    discard: () => {
      drop();
      setTouched(false);
      setRestored(false);
      setDraft(blank());
    },
    drop,
  };
}
