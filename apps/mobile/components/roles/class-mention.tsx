import { useState } from "react";
import { StyleSheet, Text } from "react-native";
import { groupsOfKind, useGroups, useSetGroupMentionable } from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { CLASS_MENTION_COPY, memberCountLabel } from "@repo/validation";
import { SignetTokens } from "@repo/theme/signet";
import { ListRow, ListSection, SectionHeader } from "@/components/list-section";
import { Toggle } from "@/components/toggle";
import { typeRole, useFrappTheme } from "@/lib/theme";

/**
 * Who may `@` a pledge class, class year or major (#6317; Shawn, 2026-11-30:
 * they stay @-mentionable after Groups went, #6290), the same switches web's
 * Pledge class settings draw in the same words (`CLASS_MENTION_COPY`). Saved
 * on the flip, as a role's and a tier's switch are; `roles:manage` changes
 * them, as it does every pledge class write.
 */

/** Flips one group's switch, keeping the last failure to show. */
function useFlip() {
  const setMentionable = useSetGroupMentionable();
  const [failure, setFailure] = useState<string | null>(null);
  const flip = async (id: string, mentionable: boolean) => {
    setFailure(null);
    try {
      await setMentionable.mutateAsync({ id, mentionable });
    } catch (error) {
      setFailure(
        `${CLASS_MENTION_COPY.saveFailed}. ${errorCopy(error, "Try again in a moment.", { serverWritesForMembers: true })}`,
      );
    }
  };
  return { flip, failure, pending: setMentionable.isPending };
}

/**
 * The switch on one pledge class's screen, as a role's sits on its own
 * (Discord's "Allow anyone to @mention this role"). Nothing for a class
 * nobody is in yet: there is no one to ping.
 */
export function ClassMentionSwitch({
  pledgeClassId,
  canManage,
}: {
  pledgeClassId: string;
  canManage: boolean;
}) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const groups = useGroups();
  const { flip, failure, pending } = useFlip();
  const group = groupsOfKind(groups.data, "pledge_class").find(
    (candidate) => candidate.pledge_class_id === pledgeClassId,
  );
  if (!group) return null;
  return (
    <>
      <ListSection>
        <ListRow
          label={CLASS_MENTION_COPY.pledgeClass}
          trailing={
            <Toggle
              value={group.mentionable}
              disabled={!canManage || pending}
              onValueChange={(on) => void flip(group.id, on)}
              accessibilityLabel={CLASS_MENTION_COPY.pledgeClass}
            />
          }
        />
      </ListSection>
      {failure ? (
        <Text accessibilityLiveRegion="polite" style={styles.failure}>
          {failure}
        </Text>
      ) : null}
    </>
  );
}

/**
 * The chapter's class years and majors under its pledge classes, one switch a
 * row, as web lists them: they have no screen of their own, since members
 * set their own year and major. A list with nobody in it shows nothing.
 */
export function ClassMentionLists({ canManage }: { canManage: boolean }) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const groups = useGroups();
  const { flip, failure, pending } = useFlip();
  const lists = [
    {
      key: "class-years",
      heading: CLASS_MENTION_COPY.classYearsHeading,
      groups: groupsOfKind(groups.data, "class_year"),
    },
    {
      key: "majors",
      heading: CLASS_MENTION_COPY.majorsHeading,
      groups: groupsOfKind(groups.data, "major"),
    },
  ].filter((list) => list.groups.length > 0);
  if (lists.length === 0) return null;
  return (
    <>
      {lists.map((list, index) => (
        <ListSectionWithHeader
          key={list.key}
          heading={list.heading}
          footnote={
            index === lists.length - 1 ? CLASS_MENTION_COPY.footnote : null
          }
        >
          {list.groups.map((group) => (
            <ListRow
              key={group.id}
              label={group.name}
              description={memberCountLabel(group.member_ids.length)}
              trailing={
                <Toggle
                  value={group.mentionable}
                  disabled={!canManage || pending}
                  onValueChange={(on) => void flip(group.id, on)}
                  accessibilityLabel={CLASS_MENTION_COPY.switchLabel(
                    group.name,
                  )}
                />
              }
            />
          ))}
        </ListSectionWithHeader>
      ))}
      {failure ? (
        <Text accessibilityLiveRegion="polite" style={styles.failure}>
          {failure}
        </Text>
      ) : null}
    </>
  );
}

function ListSectionWithHeader({
  heading,
  footnote,
  children,
}: {
  heading: string;
  footnote: string | null;
  children: React.ReactNode;
}) {
  return (
    <>
      <SectionHeader>{heading}</SectionHeader>
      <ListSection footnote={footnote}>{children}</ListSection>
    </>
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    failure: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.semantic.destructiveText,
      paddingHorizontal: tokens.spacing.xs,
    },
  });
}
