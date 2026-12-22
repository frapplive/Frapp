"use client";

import {
  asNewChannel,
  choiceIsReadOnly,
  privacyReason,
  type ChannelChoice,
  type PrivacyReason,
} from "@repo/hooks/discord-import/mapping-issues";
import type { SameAsDiscordReaders } from "@repo/hooks/discord-import/role-matching";
import type { StagedChannel } from "@repo/hooks/discord-import/staged";
import { Button } from "../../ui/button";
import { Dialog } from "../../ui/dialog";
import { Face } from "../../ui/face";
import { Field, TextField } from "../../ui/field";
import { Picker } from "../../ui/picker";
import { Group, Row } from "../../ui/row";
import { Choice } from "../../ui/segments";
import { StatusSymbol } from "../../ui/status-symbol";
import { Switch } from "../../ui/switch";
import { S } from "../../ui/symbol";
import {
  PermissionList,
  visibilityOptions,
  type PermissionSource,
  type Visibility,
} from "./channels-visibility";

const ACTIONS: { value: ChannelChoice["action"]; label: string }[] = [
  { value: "create_new", label: "New channel" },
  { value: "use_existing", label: "Merge" },
  { value: "skip", label: "Skip" },
];

// An export's rows carry no word: every one would say the same thing, and
// the step says it once.
const PRIVACY_WORDS: Record<PrivacyReason, string | null> = {
  private: "Private in Discord",
  "private-threads": "Has private threads",
  unknown: "Privacy unknown",
  export: null,
};

function privacyWord(channel: StagedChannel): string | null {
  const reason = privacyReason(channel);
  return reason ? PRIVACY_WORDS[reason] : null;
}

export interface ChannelRowProps {
  channel: StagedChannel;
  choice: ChannelChoice | undefined;
  problems: string[];
  onPatch: (patch: Partial<ChannelChoice>) => void;
  existingNames: { id: string; name: string }[];
  /** Who "Same as Discord" resolves to; null where it is not on offer. */
  readers: SameAsDiscordReaders | null;
  /** How many Discord channels land in this row's new channel, it included. */
  sharedBy: number;
  source: PermissionSource;
}

/**
 * "Same as Discord" with none of its roles mapped gates on nothing, so it
 * shows as not yet chosen, which is what Needs attention says too.
 */
function shownVisibility(
  choice: ChannelChoice | undefined,
  readers: SameAsDiscordReaders | null,
): Visibility | null {
  if (
    choice?.visibility === "discord" &&
    !(readers && readers.roles.length > 0)
  ) {
    return null;
  }
  return choice?.visibility ?? null;
}

/** The patch a "Who can read" pick makes on one row. */
function visibilityPatch(
  value: Visibility,
  choice: ChannelChoice | undefined,
): Partial<ChannelChoice> {
  return {
    visibility: value,
    requiredPermissions:
      value === "restricted" ? (choice?.requiredPermissions ?? []) : undefined,
  };
}

/** Where the channel goes, in a few words: the row's meta line. */
function whereWords(
  channel: StagedChannel,
  choice: ChannelChoice | undefined,
  existingNames: { id: string; name: string }[],
): string {
  const action = choice?.action ?? "skip";
  if (action === "skip") return "Skipped";
  if (action === "use_existing") {
    const target = existingNames.find(
      (existing) => existing.id === choice?.targetChannelId,
    );
    return target ? `Merges into #${target.name}` : "Merge";
  }
  const name = choice?.newName?.trim();
  return name && name !== channel.channelName
    ? `New channel #${name}`
    : "New channel";
}

/**
 * One Discord channel (P3HDiscordChannels): a # face, where it goes in the
 * meta line, who reads it at the trailing edge, and Needs attention while
 * an answer is missing. The row opens its editor for the rest.
 */
export function ChannelRow({
  onOpen,
  ...props
}: ChannelRowProps & { onOpen: () => void }) {
  const { channel, choice, problems, onPatch, existingNames, readers } = props;
  const meta = [
    whereWords(channel, choice, existingNames),
    privacyWord(channel),
    problems[0] ?? null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Row
      lead={
        <Face name={channel.channelName} shape="thing" size="medium">
          <S.channel aria-hidden="true" className="fr:size-icon-small" />
        </Face>
      }
      title={`#${channel.channelName}`}
      meta={meta}
      onOpen={onOpen}
      trailing={
        <>
          {problems.length > 0 ? (
            <StatusSymbol status="waiting" word="Needs attention" />
          ) : null}
          {choice?.action === "create_new" ? (
            <Picker
              label={`Who can read #${channel.channelName}`}
              value={shownVisibility(choice, readers)}
              placeholder="Choose…"
              align="end"
              options={visibilityOptions(
                Boolean(readers && readers.roles.length > 0),
              )}
              onChange={(value) => {
                onPatch(visibilityPatch(value, choice));
                // Restricted asks which permissions: its editor has the list.
                if (value === "restricted") onOpen();
              }}
            />
          ) : null}
        </>
      }
    />
  );
}

/** Everything about one channel: where it goes, its name, who reads it, read-only. */
export function ChannelEditor({
  open,
  onOpenChange,
  channel,
  choice,
  problems,
  onPatch,
  existingNames,
  readers,
  sharedBy,
  source,
}: ChannelRowProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const action = choice?.action ?? "skip";
  const selected = new Set(choice?.requiredPermissions ?? []);
  const discordReaders =
    choice?.visibility === "discord" && readers && readers.roles.length > 0
      ? readers
      : null;
  const readOnly = choiceIsReadOnly(channel, choice ?? {});
  const line = privacyWord(channel);
  return (
    <Dialog
      track="channels-row: channel name"
      open={open}
      onOpenChange={onOpenChange}
      title={`#${channel.channelName}`}
      line={line ?? undefined}
      size="wide"
      actions={
        <Button variant="main" onClick={() => onOpenChange(false)}>
          Done
        </Button>
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-4">
        <Choice
          track="channels-row: Where"
          label={`Where #${channel.channelName} should go`}
          options={ACTIONS}
          value={action}
          onChange={(next) =>
            onPatch(
              next === "create_new"
                ? asNewChannel(choice ?? { action: "skip" }, channel)
                : { action: next },
            )
          }
        />

        {action === "create_new" ? (
          <>
            <Field label="New channel name">
              <TextField
                size="base"
                value={choice?.newName ?? ""}
                onChange={(event) => onPatch({ newName: event.target.value })}
              />
            </Field>
            {sharedBy > 1 ? (
              <p className="fr:m-0 fr:text-meta fr:text-text-muted">
                {sharedBy} Discord channels named #{choice?.newName?.trim()}{" "}
                land in one new channel.
              </p>
            ) : null}
            <Field label="Who can read it">
              <Picker
                value={shownVisibility(choice, readers)}
                placeholder="Choose…"
                options={visibilityOptions(
                  Boolean(readers && readers.roles.length > 0),
                )}
                onChange={(value) => onPatch(visibilityPatch(value, choice))}
              />
            </Field>
            {discordReaders ? (
              <p className="fr:m-0 fr:text-meta fr:text-text-muted">
                Readable by {discordReaders.roles.join(", ")}.
                {discordReaders.ignored.length > 0
                  ? ` Left out, because they are set to Skip: ${discordReaders.ignored.join(", ")}.`
                  : ""}
              </p>
            ) : null}
            {choice?.visibility === "restricted" ? (
              <div className="fr:flex fr:flex-col fr:gap-1">
                <p className="fr:m-0 fr:text-meta fr:text-text-muted">
                  A member needs at least one of these permissions to read it.
                </p>
                <PermissionList
                  source={source}
                  selected={selected}
                  onToggle={(permission) => {
                    const next = new Set(selected);
                    if (next.has(permission)) next.delete(permission);
                    else next.add(permission);
                    onPatch({ requiredPermissions: [...next] });
                  }}
                />
              </div>
            ) : null}
            <div className="fr:flex fr:flex-col fr:gap-1">
              <Group>
                <Row
                  title="Read-only"
                  trailing={
                    <Switch
                      label="Read-only"
                      checked={readOnly}
                      onCheckedChange={(next) => onPatch({ readOnly: next })}
                    />
                  }
                />
              </Group>
              <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
                {channel.readOnlyInDiscord === true && readOnly
                  ? "On because members couldn't talk here in Discord. "
                  : ""}
                When on, only members who can post announcements can post (by
                default the President, or the top two tiers in a newer chapter).
                After the import, change who can post in the channel&rsquo;s
                settings.
              </p>
            </div>
          </>
        ) : null}

        {action === "use_existing" ? (
          <Field label="Merge into">
            <Picker
              value={choice?.targetChannelId ?? null}
              placeholder="Pick a channel…"
              options={existingNames.map((existing) => ({
                value: existing.id,
                label: `#${existing.name}`,
              }))}
              onChange={(value) => onPatch({ targetChannelId: value })}
            />
          </Field>
        ) : null}

        {problems.length > 0 ? (
          <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-1 fr:p-0">
            {problems.map((problem) => (
              <li key={problem} className="fr:text-meta fr:text-warn">
                {problem}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Dialog>
  );
}
