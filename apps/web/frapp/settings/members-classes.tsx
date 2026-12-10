"use client";

import { useMemo } from "react";
import {
  DIRECTORY_ORDER_SORT,
  MEMBERS_PAGE_WORDS as WORDS,
  SETTINGS_WINDOW_WORDS,
  classMemberCounts,
  pledgeClassGroup,
  useClassWords,
  useCreatePledgeClass,
  useGroups,
  useMembers,
  usePledgeClasses,
  useSetGroupMentionable,
  type ClassMember,
  type PledgeClass,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  CLASS_MENTION_COPY,
  PLEDGE_CLASS_NAME_MAX_LENGTH,
  PLEDGE_CLASS_SETTINGS_COPY,
  WEB_ADDRESS_PARAMS,
  addPledgeClassLabel,
  memberCountLabel,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { PLACE_PATHS } from "../shell/pages";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { AddLine } from "../ui/sortable";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import { BackLink, Footnote, opens, useRefuseOffline } from "./members-parts";

/** This page's own words, until the phone's page says the same. */
export const CLASS_SETTINGS_WORDS = {
  /** The row that takes an officer to the order view. */
  inTheDirectory: "Order and classes are in the Directory",
} as const;

/**
 * The Directory's order view (#6529): Actives sorted by the chapter's
 * word for its order, where the classes are added, renamed, ordered and
 * deleted and the members are put in order.
 */
export const ORDER_VIEW_PATH = `${PLACE_PATHS.directory}?${WEB_ADDRESS_PARAMS.members.sort}=${DIRECTORY_ORDER_SORT}`;

/**
 * Members and invites › Pledge class in the new Frapp (3F6, #7448), opened
 * inside the window. Since #6529 the classes and the order are kept in the
 * Directory's order view (decision 3, one home), so this page keeps only
 * each class's @mention switch (#6317), saved the moment it flips, and a
 * row that opens the Directory there. A chapter with no class yet adds its
 * first one here, since the order view exists only once a class does.
 * The class years and majors, whose only setting is their @mention switch,
 * are listed on Roles and permissions › Groups. `spec/behavior/members.md`
 * § Pledge class and order number.
 *
 * The chapter's own words name it ("Pledge class", "Line"), drawn as typed.
 * Reads take `members:view`; the page opens on `members:order` (#6529), and
 * the @mention switches still take `roles:manage`.
 */
export function PledgeClassesView({
  allowed,
  mayMention,
  item,
  onBack,
}: {
  /** Whether the viewer may open the page: `members:order` (#6529). */
  allowed: boolean;
  /**
   * Whether the @mention switches can be flipped: a group setting that keeps
   * `roles:manage` (`PATCH /v1/groups/:id`).
   */
  mayMention: boolean;
  /** A class's id to mark on arrival. */
  item?: string;
  onBack: () => void;
}) {
  const { classTerm } = useClassWords();
  const read = usePledgeClasses({ enabled: allowed });
  const membersRead = useMembers({ enabled: allowed });
  const members = membersRead.data as ClassMember[] | undefined;

  if (!allowed) {
    return (
      <section className="fr:flex fr:flex-col fr:gap-1">
        <BackLink to={WORDS.title} onBack={onBack} />
        <EmptyLine>{SETTINGS_WINDOW_WORDS.notYours}</EmptyLine>
      </section>
    );
  }
  const classes = read.data ?? [];

  return (
    <section id="settings-classes" className="fr:flex fr:flex-col fr:gap-1">
      <BackLink to={WORDS.title} onBack={onBack} />
      <SectionHeader
        title={classTerm}
        count={read.data ? classes.length : undefined}
      />
      {read.data === undefined ? (
        read.isError ? (
          <ErrorCard
            title={PLEDGE_CLASS_SETTINGS_COPY.loadFailed}
            error={read.error}
            onRetry={() => void read.refetch()}
          />
        ) : (
          <Skeleton label={classTerm}>
            <Group>
              <SkeletonRow lead="none" />
              <SkeletonRow lead="none" />
            </Group>
          </Skeleton>
        )
      ) : classes.length === 0 ? (
        <FirstClassLine classTerm={classTerm} />
      ) : (
        <>
          <ClassSwitches
            classes={classes}
            members={members}
            item={item}
            mayMention={mayMention}
          />
          <Footnote>{CLASS_MENTION_COPY.footnote}</Footnote>
          <Group className="fr:mt-3">
            <Row
              size="compact"
              title={CLASS_SETTINGS_WORDS.inTheDirectory}
              href={ORDER_VIEW_PATH}
              trailing={opens}
            />
          </Group>
        </>
      )}
    </section>
  );
}

/**
 * Each class with its member count and its @mention switch (#6317), as the
 * class years and majors are listed. A class whose group isn't read yet,
 * or failed, shows no switch.
 */
function ClassSwitches({
  classes,
  members,
  item,
  mayMention,
}: {
  classes: readonly PledgeClass[];
  members: readonly ClassMember[] | undefined;
  item?: string;
  mayMention: boolean;
}) {
  const groups = useGroups();
  const setMentionable = useSetGroupMentionable();
  const { isOffline } = useNetwork();
  const counts = useMemo(() => classMemberCounts(members ?? []), [members]);
  return (
    <Group>
      {classes.map((entry) => {
        const mention = pledgeClassGroup(groups.data, entry.id);
        return (
          <Row
            key={entry.id}
            size="compact"
            current={entry.id === item}
            title={entry.name}
            meta={
              members ? memberCountLabel(counts.get(entry.id) ?? 0) : undefined
            }
            trailing={
              mention ? (
                <Switch
                  label={CLASS_MENTION_COPY.switchLabel(entry.name)}
                  checked={mention.mentionable}
                  disabled={!mayMention || setMentionable.isPending || isOffline}
                  onCheckedChange={(on) =>
                    setMentionable
                      .mutateAsync({ id: mention.id, mentionable: on })
                      .catch(() =>
                        toast({ line: CLASS_MENTION_COPY.saveFailed }),
                      )
                  }
                />
              ) : undefined
            }
          />
        );
      })}
    </Group>
  );
}

/**
 * A chapter with no class yet adds its first here: the Directory offers its
 * order view only once a class exists. Every later class is added there.
 */
function FirstClassLine({ classTerm }: { classTerm: string }) {
  const create = useCreatePledgeClass();
  const refuseOffline = useRefuseOffline();
  return (
    <>
      <Group>
        <AddLine
          label={addPledgeClassLabel(classTerm)}
          placeholder={addPledgeClassLabel(classTerm)}
          maxLength={PLEDGE_CLASS_NAME_MAX_LENGTH}
          disabled={create.isPending}
          onAdd={(typed) => {
            const name = typed.trim();
            if (!name || refuseOffline()) return false;
            create
              .mutateAsync(name)
              .catch((error: unknown) =>
                toast({ line: errorCopy(error, WORDS.addFailed(name)) }),
              );
            return true;
          }}
        />
      </Group>
      <Footnote>{PLEDGE_CLASS_SETTINGS_COPY.empty}</Footnote>
    </>
  );
}
