"use client";

import { cn } from "@/lib/utils";
import type { ChatNotificationLevel } from "@repo/hooks";
import {
  FOLLOW_MY_SETTING_LABEL,
  followMySettingDescription,
  selectedChannelPick,
  type ChannelLevelSource,
  type ChannelNotificationPick,
} from "@repo/validation";

/**
 * Per-channel notification level (#296), rendered as the "Notifications" view
 * of the channel overflow menu (`channel-menu.tsx`). The menu owns the popover,
 * its trigger and the dismissal, so this file is content only.
 *
 * **Why the header and not the channel row.** The row in `channel-list.tsx` is
 * a single `<button>`; a mute control inside it would be a nested button, which
 * is invalid HTML and does not receive clicks reliably. The alternative —
 * revealing it on row hover — is exactly the defect #1193 tracks for message
 * actions: hover-only controls are unreachable on touch. The header has room,
 * is unambiguous about which channel it acts on, and is where Slack and Discord
 * both put this. The row keeps its `muted` indicator, which this finally
 * populates.
 *
 * The three levels are the schema's, not an invention
 * (`chat_notification_preferences.level`).
 *
 * **`level` is the EFFECTIVE level, resolved server-side.** It is not "the
 * stored row, else `mentions`": `defaultLevelFor` sends `#announcements` to
 * `all` and `#chapter-audit` to `off`, so a client-side `mentions` assumption
 * misreported exactly the channels members most want to turn down — and the
 * no-op guard below then swallowed the corrective click. The server resolves
 * the default so this component never has to know one.
 *
 * **No heading names the selected row** (Paul, 2026-11-30): the selected
 * row's colour already shows it, and the list's accessible name carries it
 * for a screen reader. A visible line stays only when the level can't be
 * read. The lock disables every row while the level is unknown, so an unknown
 * level cannot be read as a real one or be overwritten by a stray click.
 *
 * **"Follow my setting"** (2026-12-02) leads the list when the server says
 * where the level came from: selected unless the member set this channel, and
 * picking it clears the channel's own level so it follows Settings → Chat
 * messages again.
 */

/** The three levels and their words, shared with the rail's right-click menu. */
export const NOTIFICATION_LEVEL_OPTIONS: {
  level: ChatNotificationLevel;
  label: string;
  description: string;
}[] = [
  {
    level: "all",
    label: "Every message",
    description: "Notify me whenever anyone posts here.",
  },
  {
    level: "mentions",
    label: "Only @mentions",
    // Not labelled "the default": a channel's default is officer-set, and
    // without one it is `all` for #general, #announcements and DMs and `off`
    // for #chapter-audit (#2771), and the panel is shown on all of them.
    description: "Notify me when someone addresses me.",
  },
  {
    level: "off",
    label: "Mute",
    description: "No notifications, but @mentions still reach you.",
  },
];

// The words the list's accessible name uses for each level.
const CURRENT_LABEL: Record<ChatNotificationLevel, string> = {
  all: "every message",
  mentions: "only @mentions",
  off: "muted",
};

export function NotificationLevelPanel({
  level,
  levelSource,
  onChange,
  disabled,
  isSaving,
}: {
  /**
   * The channel's server-resolved EFFECTIVE level, or `null` when it is not
   * known yet. `null` renders a neutral, disabled panel: a `mentions`
   * stand-in would state a level, and stating the wrong one is the defect
   * this whole change exists to remove.
   */
  level: ChatNotificationLevel | null;
  /** Where `level` came from; `undefined` offers no "Follow my setting". */
  levelSource?: ChannelLevelSource;
  onChange: (pick: ChannelNotificationPick) => void;
  disabled?: boolean;
  isSaving?: boolean;
}) {
  const unknown = level === null;
  // No channel to act on, or no level read yet: there is nothing to change, and
  // `spec/ui/design-system/README.md` §5 rule 2 bans a control that silently
  // no-ops.
  const locked = disabled || unknown;
  const picked = unknown ? null : selectedChannelPick(level, levelSource);
  const rows: {
    pick: ChannelNotificationPick;
    label: string;
    description: string;
  }[] = [
    ...(levelSource !== undefined && !unknown
      ? [
          {
            pick: "follow" as const,
            label: FOLLOW_MY_SETTING_LABEL,
            description: followMySettingDescription(
              level,
              picked === "follow" ? levelSource : "channel",
            ),
          },
        ]
      : []),
    ...NOTIFICATION_LEVEL_OPTIONS.map((option) => ({
      pick: option.level,
      label: option.label,
      description: option.description,
    })),
  ];

  return (
    <>
      {unknown ? (
        <p className="border-b border-border px-3 py-3 text-caption text-foreground">
          Notification level unavailable. Try again in a moment.
        </p>
      ) : null}
      <ul
        aria-label={
          unknown
            ? "Notification level unavailable"
            : `Notifications: ${picked === "follow" ? `${FOLLOW_MY_SETTING_LABEL.toLowerCase()}, ` : ""}${CURRENT_LABEL[level]}`
        }
        className="divide-y divide-border"
      >
        {rows.map((row) => {
          const selected = row.pick === picked;
          return (
            <li key={row.pick}>
              <button
                type="button"
                disabled={isSaving || locked}
                aria-current={selected ? "true" : undefined}
                onClick={() => {
                  // Nothing here waits on the write: the failure is reported
                  // in the channel header, which does not unmount, and
                  // dismissal is the overflow menu's business. Holding the
                  // menu open for the write once froze it while TanStack
                  // paused the mutation offline (#1707).
                  if (!selected) onChange(row.pick);
                }}
                className={cn(
                  "flex w-full flex-col gap-0.5 px-3 py-2.5 text-left transition-colors disabled:opacity-60",
                  selected
                    ? "bg-accent-subtle text-accent-text"
                    : "text-foreground hover:bg-card-hover",
                )}
              >
                <span className="text-label font-semibold">{row.label}</span>
                <span
                  className={cn(
                    "text-caption",
                    selected ? "text-accent-text" : "text-muted-foreground",
                  )}
                >
                  {row.description}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
