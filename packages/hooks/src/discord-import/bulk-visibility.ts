import type { ChannelChoice } from "./mapping-issues";
import type { StagedChannel } from "./staged";
import type { SameAsDiscordReaders } from "./role-matching";

/**
 * What a "Who can read" control over many channels shows: the answer every
 * new channel in its reach shares, `mixed` when they disagree, `unset` when
 * none of them is answered yet, or null when none of them is imported as a
 * new channel (there is nothing to set).
 *
 * "Same as Discord" is the default a bot import starts from, so it has to
 * read as one answer even though only the private channels hold it: a public
 * channel is whole-chapter in Discord too. It is shown when every channel
 * whose Discord readers are known is on Same as Discord and every other one
 * is whole-chapter.
 *
 * A channel with no answer yet makes it Mixed (or Choose… when none is
 * answered), and so does Same as Discord on a channel none of whose readers
 * is mapped. Showing the others' shared answer instead would make picking
 * that same answer do nothing, since a select only reports a change.
 */
export type BulkVisibilityState =
  NonNullable<ChannelChoice["visibility"]> | "mixed" | "unset";

export function bulkVisibilityState(
  targets: readonly StagedChannel[],
  choices: Record<string, ChannelChoice>,
  readersOf: (channel: StagedChannel) => SameAsDiscordReaders | null,
): BulkVisibilityState | null {
  const creating = targets.filter(
    (channel) => choices[channel.channelId]?.action === "create_new",
  );
  if (creating.length === 0) return null;
  const answered = creating.flatMap((channel) => {
    const visibility = choices[channel.channelId]?.visibility;
    const readers = readersOf(channel);
    // Same as Discord with none of its readers mapped gates on nothing, so
    // it is unanswered here exactly as its row and Needs attention say.
    if (
      visibility === undefined ||
      (visibility === "discord" && (readers?.roles.length ?? 0) === 0)
    ) {
      return [];
    }
    return [{ visibility, knowsReaders: !!readers }];
  });
  if (answered.length === 0) return "unset";
  if (answered.length < creating.length) return "mixed";
  const all = (visibility: ChannelChoice["visibility"]) =>
    answered.every((entry) => entry.visibility === visibility);
  if (all("chapter")) return "chapter";
  if (all("restricted")) return "restricted";
  if (
    answered.some((entry) => entry.visibility === "discord") &&
    answered.every((entry) =>
      entry.knowsReaders
        ? entry.visibility === "discord"
        : entry.visibility === "chapter",
    )
  ) {
    return "discord";
  }
  return "mixed";
}

type ReadersOf = (channel: StagedChannel) => SameAsDiscordReaders | null;

/** A change to one row's choice, applied across many rows. */
export type ChannelPatch = (
  current: ChannelChoice,
  channel: StagedChannel,
) => ChannelChoice;

/**
 * A bulk patch setting who can read every new channel it reaches.
 *
 * "Same as Discord" means what Discord did: a private channel whose readers
 * the scan named takes their roles, a channel that was public takes the
 * whole chapter, and one whose privacy is unknown is left for its row.
 * `keepRestricted` leaves a channel already restricted on its own
 * permissions, so picking Restricted never wipes what a row set by hand.
 */
export function withVisibility(
  visibility: NonNullable<ChannelChoice["visibility"]>,
  permissions: ReadonlySet<string>,
  readersOf: ReadersOf,
  keepRestricted = false,
): ChannelPatch {
  return (current, channel) => {
    if (current.action !== "create_new") return current;
    if (visibility === "discord" && !readersOf(channel)) {
      return channel.privateInDiscord === false
        ? { ...current, visibility: "chapter", requiredPermissions: undefined }
        : current;
    }
    if (
      visibility === "restricted" &&
      keepRestricted &&
      current.visibility === "restricted"
    ) {
      return current;
    }
    return {
      ...current,
      visibility,
      requiredPermissions:
        visibility === "restricted" ? [...permissions] : undefined,
    };
  };
}

/** The permissions every new channel in scope is restricted to, if all are. */
export function sharedRestriction(
  targets: readonly StagedChannel[],
  choices: Record<string, ChannelChoice>,
): ReadonlySet<string> {
  const creating = targets
    .map((channel) => choices[channel.channelId])
    .filter((choice) => choice?.action === "create_new");
  if (
    creating.length === 0 ||
    creating.some((choice) => choice?.visibility !== "restricted")
  ) {
    return new Set();
  }
  let shared = new Set(creating[0]?.requiredPermissions ?? []);
  for (const choice of creating.slice(1)) {
    const held = new Set(choice?.requiredPermissions ?? []);
    shared = new Set([...shared].filter((permission) => held.has(permission)));
  }
  return shared;
}
