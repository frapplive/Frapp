import { StyleSheet, View } from "react-native";
import { DIRECTORY_WORDS, type useCouncilOfficerList } from "@repo/hooks";
import {
  COUNCIL_JOBS,
  COUNCIL_OFFICERS_WORDS as WORDS,
  MEMBER_CONTACT_COPY,
} from "@repo/validation";
import { emailHref } from "@repo/hooks/council-officers";
import { useMemberAvatarPaint } from "@repo/hooks/member-avatar-paint";
import { ChapterMark, markOf } from "@repo/ui/phone/chapter-mark";
import { size, space } from "@repo/theme/phone";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { Face } from "@repo/ui/phone/face";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { ViewWord } from "@repo/ui/phone/view-word";
import { copyText } from "@repo/ui/phone/copy";
import { reachPerson } from "../ui/reach-person";

const JOBS = COUNCIL_JOBS.map((job) => ({ value: job, label: job }));

/**
 * A council's Officers on the phone (#8921): web's
 * `apps/web/frapp/council/council-officers.tsx`, one job at a time under
 * the word that says which (`ViewWord`, #9141), and each address under the
 * person's chapter and role, where it has the row's width.
 */
export function CouncilOfficers({
  list,
}: {
  list: ReturnType<typeof useCouncilOfficerList>;
}) {
  const { query, people, gaps } = list;
  const paint = useMemberAvatarPaint();
  if (query.isPending) {
    return (
      <Skeleton label={WORDS.loading}>
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
      </Skeleton>
    );
  }
  if (query.isError && !query.data) {
    return (
      <ErrorCard
        title={WORDS.loadFailed}
        error={query.error}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }
  if (list.empty) return <EmptyPlace place="chapters" />;
  return (
    <View style={styles.sections}>
      <View>
        <View style={styles.inset}>
          <ViewWord
            label={WORDS.jobs}
            views={JOBS}
            value={list.job}
            onChange={list.setJob}
          />
        </View>
        {people.length > 0 ? (
          <Group>
            {people.map((row) => (
              <Row
                key={row.key}
                lead={<Face name={row.name} tint={paint(row.userId, null)} />}
                title={row.name}
                meta={row.meta}
                // A long chapter's name would cut the role off.
                wrap
                detail={row.email}
                menu={row.shared ? emailMenu(row.email) : undefined}
                more
                track="council-officers: person"
              />
            ))}
          </Group>
        ) : null}
      </View>
      {gaps.length > 0 ? (
        <View>
          <SectionHeader title={WORDS.noOne} count={gaps.length} />
          <Group>
            {gaps.map((row) => (
              <Row
                key={row.key}
                emphasis="read"
                lead={<ChapterMark {...markOf(row.chapter)} size="wide" />}
                title={row.chapter.name}
                meta={row.line}
              />
            ))}
          </Group>
        </View>
      ) : null}
    </View>
  );
}

/** What a person's address offers, as the member card's does. */
export function emailMenu(email: string): MenuEntry[] {
  return [
    {
      label: DIRECTORY_WORDS.email,
      icon: "email",
      track: "Email an officer",
      onSelect: () => reachPerson(emailHref([email])),
    },
    {
      label: MEMBER_CONTACT_COPY.copyEmail,
      icon: "copy",
      onSelect: () =>
        copyText(
          email,
          MEMBER_CONTACT_COPY.copied,
          "Copy officer's email",
          MEMBER_CONTACT_COPY.copyEmailFailed,
        ),
    },
  ];
}

const styles = StyleSheet.create({
  sections: { gap: space[4] },
  inset: { paddingHorizontal: size.screenInset },
});
