import { useMemo } from "react";
import {
  FORWARD_NO_DESTINATIONS,
  FORWARD_NO_MATCHES,
  filterForwardDestinations,
  forwardDestinations,
  type ForwardDestination,
  type ForwardPeopleRead,
  type ForwardPerson,
  type ForwardableChannel,
} from "./forward-destinations";
import { useChannels } from "./use-chat";
import { useMemberDisplayNames } from "./use-members";

/** What a Forward picker draws, whichever app draws it (#7062). */
export interface ForwardDestinationsState {
  /** The conversations offered for the search, in the order drawn. */
  shown: ForwardDestination[];
  /** The conversations (or the people offered) are still being read. */
  pending: boolean;
  /**
   * The list couldn't be read: its error and a way to read it again, said
   * as that and never as nowhere to post. `null` while nothing failed.
   */
  failed: {
    error: unknown;
    retrying: boolean | undefined;
    retry: (() => void) | undefined;
  } | null;
  /**
   * The line in place of the list: nowhere the member can post, or nothing
   * the search matches. `null` while there are rows, or while the list is
   * pending or failed.
   */
  empty: string | null;
}

/**
 * The Forward picker's list state (#7062), one for web's dialog and the
 * phone's sheet, which only draw it: the conversations the member can post
 * in (`forwardDestinations`: postable only, channels then people), the
 * search narrowing them (`filterForwardDestinations`), and whether the list
 * is pending, failed with a retry, or empty and with which line.
 *
 * With `people` (a draft's To tell, #7531), members are offered in place of
 * the one-to-one conversations, and `peopleRead` says where they stand: a
 * failed read of the conversations is said before one of the people, since
 * it is the one the retry fixes first.
 */
export function useForwardDestinations({
  viewerId,
  query,
  people,
  peopleRead,
}: {
  viewerId: string | null;
  query: string;
  people?: readonly ForwardPerson[];
  peopleRead?: ForwardPeopleRead;
}): ForwardDestinationsState {
  const channels = useChannels();
  const { byId: names } = useMemberDisplayNames();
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
  const { refetch } = channels;
  const failed = channelsFailed
    ? {
        error: channels.error,
        retrying: channels.isFetching,
        retry: () => void refetch(),
      }
    : peopleFailed
      ? {
          error: peopleRead?.error,
          retrying: peopleRead?.retrying,
          retry: peopleRead?.retry,
        }
      : null;
  const pending = channels.isPending || !!peopleRead?.loading;
  const empty =
    pending || failed
      ? null
      : destinations.length === 0
        ? FORWARD_NO_DESTINATIONS
        : shown.length === 0
          ? FORWARD_NO_MATCHES
          : null;
  return { shown: failed ? [] : shown, pending, failed, empty };
}
