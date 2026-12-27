"use client";

import {
  CHANNEL_EDIT_WORDS,
  useChannelAccessFinder,
  useMemberDisplayNames,
  withoutAccessEntry,
  type ChannelAccessPill,
} from "@repo/hooks";
import {
  CHANNEL_ACCESS_MODE_LABELS,
  type ChannelAccessOption,
  type ChannelAccessQuestion,
} from "@repo/hooks/channel-access";
import { roleColorOrNull } from "@repo/validation";
import { WhoFinder } from "../calendar/who-finder";
import { Chip } from "@repo/ui/web/chip";
import { cn } from "../ui/cn";
import { Face } from "../ui/face";
import { IconButton } from "../ui/icon-button";
import { LinkButton } from "../ui/section-header";
import { Skeleton, SkeletonControl, SkeletonWords } from "../ui/states";
import { Symbol } from "@repo/ui/web/symbol";

/**
 * Who can see a channel, or post in it, as pills in each role's own colour
 * or a member's face (#7833, #8451). Everyone reads them; whoever may manage
 * channels gets an X on each and a + after them, which opens the shared
 * `WhoFinder` (tiers, roles, pledge classes, and chapter people unless
 * `allowPeople={false}`, as on a category).
 *
 * The last pill has no X: the API refuses an empty list, so "Open to
 * everyone", the finder's first row, is how a channel opens up again.
 */
export function RolePills({
  question,
  pills,
  options,
  everyone,
  onChange,
  disabled = false,
  allowPeople = true,
  summary,
  coming = false,
}: {
  question: ChannelAccessQuestion;
  pills: readonly ChannelAccessPill[];
  /** What the + offers; unused without `onChange`. */
  options: readonly ChannelAccessOption[];
  /** The list is `null`: everyone (who can see it). */
  everyone: boolean;
  /** Changes the list, `null` for everyone. Without it the pills only read. */
  onChange?: (list: string[] | null) => void;
  disabled?: boolean;
  /** Whether the finder offers individual chapter members (false for categories). */
  allowPeople?: boolean;
  /** Reach summary line rendered under the pills for editors. */
  summary?: string;
  /** The names aren't read yet: a bar stands where each pill will. */
  coming?: boolean;
}) {
  const list = everyone ? null : pills.map((pill) => pill.entry);
  const finder = useChannelAccessFinder(list, options, {
    question,
    allowPeople,
    onChange,
    disabled,
  });
  const { shown, hiddenCount, expand } = finder.fold(pills);
  const label = CHANNEL_EDIT_WORDS.addTo(question);

  return (
    <div className="fr:flex fr:min-w-0 fr:flex-col fr:gap-1.5">
      <div className="fr:flex fr:min-w-0 fr:flex-wrap fr:items-center fr:gap-1.5 fr:pointer-coarse:gap-x-2 fr:pointer-coarse:gap-y-4.5">
        {everyone ? (
          <span className="fr:text-label fr:text-text">
            {CHANNEL_ACCESS_MODE_LABELS[question].everyone}
          </span>
        ) : coming ? (
          <Skeleton
            label={CHANNEL_EDIT_WORDS.accessLoading(question)}
            className="fr:flex fr:flex-wrap fr:gap-1.5"
          >
            {shown.map((pill) => (
              <SkeletonControl
                key={pill.entry}
                size="chip"
                className="fr:w-time-column"
              />
            ))}
          </Skeleton>
        ) : (
          <>
            {shown.map((pill) => (
              <RolePill
                key={pill.entry}
                pill={pill}
                edits={onChange !== undefined}
                onRemove={
                  onChange && pills.length > 1 && !disabled
                    ? () => onChange(withoutAccessEntry(list ?? [], pill.entry))
                    : undefined
                }
              />
            ))}
            {hiddenCount > 0 ? (
              <LinkButton
                track="role-pills: show more"
                size="meta"
                onClick={expand}
              >
                {CHANNEL_EDIT_WORDS.moreCount(hiddenCount)}
              </LinkButton>
            ) : null}
          </>
        )}
        {onChange ? (
          <WhoFinder
            label={label}
            align="start"
            choices={finder.choices}
            loading={finder.loading}
            disabled={disabled}
            picked={finder.picked}
            onToggle={finder.toggle}
            words={finder.words}
            everyone={finder.everyone}
            trigger={
              <IconButton
                track="role-pills: label"
                size="small"
                label={label}
                disabled={disabled}
              >
                <Symbol name="plus" />
              </IconButton>
            }
          />
        ) : null}
      </div>
      {summary && coming && !(everyone && question === "post") ? (
        <div aria-hidden="true">
          <SkeletonWords size="meta" width="full" />
          <SkeletonWords size="meta" width="medium" />
        </div>
      ) : summary ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">{summary}</p>
      ) : null}
    </div>
  );
}

function UserPillFace({ userId, name }: { userId: string; name: string }) {
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  return (
    <Face
      size="tiny"
      name={name}
      src={avatarFor(userId)}
      tint={avatarTintFor(userId)}
    />
  );
}

/** One tier, role, pledge class, or person as a chip. */
function RolePill({
  pill,
  edits,
  onRemove,
}: {
  pill: ChannelAccessPill;
  /** They are being picked, so each stays a pill while its cross is away. */
  edits: boolean;
  onRemove?: () => void;
}) {
  const paint = roleColorOrNull(pill.color);
  const lead =
    pill.kind === "user" && pill.userId ? (
      <UserPillFace userId={pill.userId} name={pill.name} />
    ) : (
      <span
        aria-hidden="true"
        className={cn(
          "fr:block fr:size-dot fr:shrink-0 fr:rounded-full",
          paint ? null : "fr:border fr:border-line",
        )}
        style={paint ? { backgroundColor: paint } : undefined}
      />
    );
  return (
    <Chip
      label={pill.name}
      tint={paint}
      lead={lead}
      fixed={edits}
      onRemove={onRemove}
      removeLabel={CHANNEL_EDIT_WORDS.remove(pill.name)}
    />
  );
}
