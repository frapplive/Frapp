"use client";

import { Command } from "cmdk";
import { useRef, useState } from "react";
import {
  FORWARD_SEARCH_PLACEHOLDER,
  FORWARD_SHEET_TITLE,
  type ForwardDestination,
  type ForwardPeopleRead,
  type ForwardPerson,
} from "@repo/hooks/forward-destinations";
import { useForwardDestinations } from "@repo/hooks/use-forward-destinations";
import { useMemberDisplayNames } from "@repo/hooks/use-members";
import { cn } from "../ui/cn";
import { Dialog } from "@repo/ui/web/dialog";
import { EmojiText } from "@repo/ui/web/emoji";
import { Face } from "@repo/ui/web/face";
import { ErrorCard } from "@repo/ui/web/error-card";
import {
  OPTION_EMPTY_CLASS,
  OPTION_LIST_CLASS,
  OPTION_ROW_CLASS,
  OptionSearch,
} from "../ui/picker";
import { Symbol } from "@repo/ui/web/symbol";

/**
 * Forward to (#6524, `spec/behavior/chat/README.md` § Forward): asks only
 * where. A search over the conversations the member can post in, and
 * picking one is the commit: the conversation opens with the message
 * waiting above its composer, where the note is written with every composer
 * rule and Send forwards it. Telegram and WhatsApp forward this way; there
 * is no comment box and no Send here.
 *
 * The conversations, the search and the words are
 * `@repo/hooks/forward-destinations`', the ones today's Forward offers:
 * postable only, no hidden direct conversations, no audit log, the
 * conversation the message is in included.
 *
 * Send in chat on a task, event, document or posted minutes (#8187) asks
 * where with the same picker under its own title ("Send to"), and the
 * conversation picked opens with the item waiting in its box as a card.
 */
export function ForwardPicker({
  open,
  viewerId,
  onPick,
  onClose,
  title = FORWARD_SHEET_TITLE,
  people,
  peopleRead,
  focusBackOnPick = false,
}: {
  open: boolean;
  viewerId: string | null;
  /** The conversation picked. The picker closes itself. */
  onPick: (destination: ForwardDestination) => void;
  onClose: () => void;
  /** What it asks: "Forward to", or "Send minutes to". */
  title?: string;
  /**
   * Members to offer in place of the one-to-one conversations, so one with
   * no conversation yet can be picked: a draft's To tell (#7531). The pick
   * is then that member (`destination.userId`).
   */
  people?: readonly ForwardPerson[];
  /**
   * Where `people` stand: while they load or fail to, the picker says so,
   * as it does for the conversations.
   */
  peopleRead?: ForwardPeopleRead;
  /**
   * Give the focus back to what opened the picker after a pick too, for a
   * pick that stays on the same screen (a draft's To tell chip). Forward
   * and Send in chat hand it on to the composer instead.
   */
  focusBackOnPick?: boolean;
}) {
  // A pick hands the focus on to the composer, so closing doesn't take it
  // back to the menu that opened this.
  const picked = useRef(false);
  return (
    <Dialog
      track="forward-picker: title"
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={title}
      onCloseAutoFocus={(event) => {
        if (!picked.current) return;
        picked.current = false;
        if (!focusBackOnPick) event.preventDefault();
      }}
    >
      {/* Mounted while open, so each opening starts with an empty search. */}
      {open ? (
        <Destinations
          title={title}
          viewerId={viewerId}
          people={people}
          peopleRead={peopleRead}
          onPick={(destination) => {
            picked.current = true;
            onClose();
            onPick(destination);
          }}
        />
      ) : null}
    </Dialog>
  );
}

function Destinations({
  title,
  viewerId,
  people,
  peopleRead,
  onPick,
}: {
  title: string;
  viewerId: string | null;
  people?: readonly ForwardPerson[];
  peopleRead?: ForwardPeopleRead;
  onPick: (destination: ForwardDestination) => void;
}) {
  const [query, setQuery] = useState("");
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  // The rows, and whether they are pending, failed or empty, are the
  // shared hook's, the phone's too (#7062); this only draws them.
  const { shown, failed, empty } = useForwardDestinations({
    viewerId,
    query,
    people,
    peopleRead,
  });
  return (
    // The match is the shared rule's, not cmdk's, so the same letters leave
    // the same conversations here and on the phone, in the same order.
    <Command
      shouldFilter={false}
      loop
      label={title}
      className="fr:-mx-1.5 fr:outline-none"
    >
      {/* No `autoFocus`: the dialog puts the focus on its first field itself,
          after noting what to give it back to. */}
      <OptionSearch
        value={query}
        onValueChange={setQuery}
        placeholder={FORWARD_SEARCH_PLACEHOLDER}
      />
      {/* The list keeps its height as the search narrows it, so the dialog
          doesn't jump under the pointer. */}
      <Command.List className={cn(OPTION_LIST_CLASS, "fr:h-picker-list")}>
        {failed ? (
          <div className="fr:m-2">
            <ErrorCard
              error={failed.error}
              retrying={failed.retrying}
              onRetry={failed.retry}
            />
          </div>
        ) : null}
        {empty ? (
          <p role="status" className={OPTION_EMPTY_CLASS}>
            {empty}
          </p>
        ) : null}
        {shown.map((row) => (
          <Command.Item
            key={row.id}
            value={row.id}
            onSelect={() => onPick(row)}
            className={OPTION_ROW_CLASS}
          >
            {/* A channel's hash is its symbol, as in the sidebar and Search. */}
            {row.direct ? (
              // The name beside it says who.
              <span aria-hidden="true" className="fr:shrink-0">
                <Face
                  name={row.label}
                  src={row.faceId ? avatarFor(row.faceId) : null}
                  tint={row.faceId ? avatarTintFor(row.faceId) : null}
                  size="small"
                />
              </span>
            ) : (
              // As wide as a face, so every name starts on one line.
              <span className="fr:grid fr:w-face-small fr:shrink-0 fr:place-items-center">
                <Symbol
                  name="channel"
                  size="small"
                  className="fr:text-text-muted"
                />
              </span>
            )}
            <span className="fr:min-w-0 fr:flex-1 fr:truncate">
              <EmojiText
                text={row.direct ? row.label : row.label.replace(/^#/, "")}
              />
            </span>
          </Command.Item>
        ))}
      </Command.List>
    </Command>
  );
}
