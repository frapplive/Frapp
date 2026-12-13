"use client";

import { Command } from "cmdk";
import { Hash, User } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useChannels, useMemberDisplayNames } from "@repo/hooks";
import {
  FORWARD_NO_DESTINATIONS,
  FORWARD_NO_MATCHES,
  FORWARD_SEARCH_PLACEHOLDER,
  FORWARD_SHEET_TITLE,
  filterForwardDestinations,
  forwardDestinations,
  type ForwardDestination,
  type ForwardPeopleRead,
  type ForwardPerson,
  type ForwardableChannel,
} from "@repo/hooks/forward-destinations";
import { cn } from "../ui/cn";
import { Dialog } from "../ui/dialog";
import { EmojiText } from "../ui/emoji";
import { ErrorCard } from "../ui/states";
import {
  OPTION_EMPTY_CLASS,
  OPTION_LIST_CLASS,
  OPTION_ROW_CLASS,
  OPTION_SEARCH_CLASS,
} from "../ui/picker";

const LEAD_CLASS = "fr:size-icon-small fr:shrink-0 fr:text-text-muted";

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
 * Send to a channel on posted minutes (#7285) asks where with the same
 * picker under its own title ("Send minutes to"), and the conversation
 * picked opens with the minutes waiting the same way.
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
   * and Send to a channel hand it on to the composer instead.
   */
  focusBackOnPick?: boolean;
}) {
  // A pick hands the focus on to the composer, so closing doesn't take it
  // back to the menu that opened this.
  const picked = useRef(false);
  return (
    <Dialog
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
  const channels = useChannels();
  const { byId: names } = useMemberDisplayNames();
  const [query, setQuery] = useState("");
  const destinations = useMemo(
    () =>
      forwardDestinations(
        Array.isArray(channels.data)
          ? (channels.data as ForwardableChannel[])
          : [],
        viewerId,
        names,
        people,
      ),
    [channels.data, viewerId, names, people],
  );
  const shown = useMemo(
    () => filterForwardDestinations(destinations, query),
    [destinations, query],
  );
  // A list that couldn't be read is said as that, with a way to read it
  // again, never as nowhere to post.
  const channelsFailed = channels.isError && !Array.isArray(channels.data);
  const peopleFailed = !channelsFailed && !!peopleRead?.failed;
  const failed = channelsFailed || peopleFailed;
  const empty =
    channels.isPending || peopleRead?.loading || failed
      ? null
      : destinations.length === 0
        ? FORWARD_NO_DESTINATIONS
        : shown.length === 0
          ? FORWARD_NO_MATCHES
          : null;
  return (
    // The match is the shared rule's, not cmdk's, so the same letters leave
    // the same conversations here and on the phone, in the same order.
    <Command
      shouldFilter={false}
      loop
      label={title}
      className="fr:overflow-hidden fr:rounded-group fr:border fr:border-line fr:outline-none"
    >
      {/* No `autoFocus`: the dialog puts the focus on its first field itself,
          after noting what to give it back to. */}
      <Command.Input
        value={query}
        onValueChange={setQuery}
        placeholder={FORWARD_SEARCH_PLACEHOLDER}
        className={OPTION_SEARCH_CLASS}
      />
      {/* The list keeps its height as the search narrows it, so the dialog
          doesn't jump under the pointer (P4.2). */}
      <Command.List className={cn(OPTION_LIST_CLASS, "fr:h-picker-list")}>
        {failed ? (
          <ErrorCard
            {...(peopleFailed
              ? {
                  error: peopleRead?.error,
                  retrying: peopleRead?.retrying,
                  onRetry: peopleRead?.retry,
                }
              : {
                  error: channels.error,
                  retrying: channels.isFetching,
                  onRetry: () => void channels.refetch(),
                })}
            className="fr:m-2"
          />
        ) : null}
        {empty ? (
          <p role="status" className={OPTION_EMPTY_CLASS}>
            {empty}
          </p>
        ) : null}
        {(failed ? [] : shown).map((row) => (
          <Command.Item
            key={row.id}
            value={row.id}
            onSelect={() => onPick(row)}
            className={OPTION_ROW_CLASS}
          >
            {/* A channel's hash is its symbol, as in the sidebar and Search. */}
            {row.direct ? (
              <User aria-hidden="true" className={LEAD_CLASS} />
            ) : (
              <Hash aria-hidden="true" className={LEAD_CLASS} />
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
