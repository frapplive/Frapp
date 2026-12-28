import { StyleSheet, View } from "react-native";
import { useMemberDisplayNames } from "@repo/hooks";
import {
  EVENT_PAGE_WORDS,
  eventPersonStatus,
  type EventPage,
} from "@repo/hooks/event-page";
import { useEventPeopleList } from "@repo/hooks/event-people-view";
import { size, space } from "@repo/theme/phone";
import { Face } from "@repo/ui/phone/face";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { ViewWord } from "@repo/ui/phone/view-word";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { StatusSymbol } from "@repo/ui/phone/word-mark";

type Ready = Extract<EventPage, { status: "ready" }>;

/**
 * The event's people on the phone (R3Phones), web's `EventPeople`: the
 * organizer, once check-in opens, gets "People · 50 required" with All,
 * Here and Absent; everyone else, and the organizer before it opens,
 * gets Who's coming. The first eight show, then "Show all N". The switch
 * sits on its own line under the heading: a phone's heading has no room
 * beside it.
 */
export function EventPeople({ page }: { page: Ready }) {
  const { avatarTintFor } = useMemberDisplayNames();
  const list = useEventPeopleList(page);

  if (!list && page.peopleFailed) {
    return (
      <ErrorCard
        title={EVENT_PAGE_WORDS.peopleFailed}
        retrying={page.peopleFailed.retrying}
        onRetry={page.peopleFailed.retry}
      />
    );
  }
  if (!list) {
    return (
      <Skeleton label={EVENT_PAGE_WORDS.whosComing}>
        <SkeletonRow />
        <SkeletonRow />
      </Skeleton>
    );
  }

  return (
    <View>
      <SectionHeader title={list.title} count={list.count} />
      {list.roster ? (
        <View style={styles.word}>
          <ViewWord
            label={EVENT_PAGE_WORDS.peopleViews}
            views={list.options}
            value={list.filter}
            onChange={list.choose}
          />
        </View>
      ) : null}
      {list.shown.length === 0 ? (
        <EmptyLine line={list.emptyLine} />
      ) : (
        <Group>
          {list.visible.map((person) => {
            // Each person's mark as its symbol and word (#7897), as web's.
            const mark = page.people
              ? eventPersonStatus(person, page.phase, page.people.kind)
              : null;
            return (
              <Row
                key={person.userId}
                size="compact"
                lead={
                  <Face
                    name={person.name}
                    src={person.avatarUrl}
                    tint={avatarTintFor(person.userId)}
                    size="small"
                  />
                }
                title={person.name}
                trailing={
                  mark ? (
                    <StatusSymbol status={mark.status} word={mark.word} />
                  ) : undefined
                }
              />
            );
          })}
        </Group>
      )}
      {list.moreLabel ? (
        <View style={styles.more}>
          <LinkButton
            track="event-people: more label"
            label={list.moreLabel}
            onPress={list.toggleMore}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  word: { paddingHorizontal: size.screenInset, paddingBottom: space[2] },
  more: { paddingHorizontal: size.screenInset, paddingTop: space[2] },
});
