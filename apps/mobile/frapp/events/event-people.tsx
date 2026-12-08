import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { EVENT_PEOPLE_SHOWN, useMemberDisplayNames } from "@repo/hooks";
import {
  EVENT_PAGE_WORDS,
  filterEventPeople,
  type EventPage,
  type EventPeopleFilter,
} from "@repo/hooks/event-page";
import { size, space } from "../theme";
import { Face } from "../ui/face";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Choice } from "../ui/segments";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";

type Ready = Extract<EventPage, { status: "ready" }>;

/**
 * The event's people on the phone (R3Phones), web's `EventPeople`: the
 * organizer, once check-in opens, gets "People · 50 required" with All,
 * Here and Not here; everyone else, and the organizer before it opens,
 * gets Who's coming. The first eight show, then "Show all N". The switch
 * sits on its own line under the heading: a phone's heading has no room
 * beside it.
 */
export function EventPeople({ page }: { page: Ready }) {
  const { avatarTintFor } = useMemberDisplayNames();
  const [filter, setFilter] = useState<EventPeopleFilter>("all");
  const [open, setOpen] = useState(false);
  const people = page.people;

  if (!people && page.peopleFailed) {
    return (
      <ErrorCard
        title={EVENT_PAGE_WORDS.peopleFailed}
        retrying={page.peopleFailed.retrying}
        onRetry={page.peopleFailed.retry}
      />
    );
  }
  if (!people) {
    return (
      <Skeleton label={EVENT_PAGE_WORDS.whosComing}>
        <SkeletonRow />
        <SkeletonRow />
      </Skeleton>
    );
  }

  const roster = people.kind === "roster";
  const shown = roster ? filterEventPeople(people.rows, filter) : people.rows;
  const visible = open ? shown : shown.slice(0, EVENT_PEOPLE_SHOWN);
  const options = [
    { value: "all", label: EVENT_PAGE_WORDS.all, count: people.rows.length },
    {
      value: "here",
      label: EVENT_PAGE_WORDS.hereFilter(page.phase),
      count: filterEventPeople(people.rows, "here").length,
    },
    {
      value: "not_here",
      label: EVENT_PAGE_WORDS.notHereFilter(page.phase),
      count: filterEventPeople(people.rows, "not_here").length,
    },
  ] as const;

  return (
    <View>
      <SectionHeader
        title={roster ? EVENT_PAGE_WORDS.people : EVENT_PAGE_WORDS.whosComing}
        count={people.count}
      />
      {roster ? (
        <View style={styles.switch}>
          <Choice<EventPeopleFilter>
            label={EVENT_PAGE_WORDS.peopleViews}
            options={options}
            value={filter}
            onChange={(next) => {
              setFilter(next);
              setOpen(false);
            }}
          />
        </View>
      ) : null}
      {shown.length === 0 ? (
        <EmptyLine
          line={
            roster ? EVENT_PAGE_WORDS.nobodyHere : EVENT_PAGE_WORDS.nobodyYet
          }
        />
      ) : (
        <Group>
          {visible.map((person) => (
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
            />
          ))}
        </Group>
      )}
      {shown.length > EVENT_PEOPLE_SHOWN ? (
        <View style={styles.more}>
          <LinkButton
            label={
              open
                ? EVENT_PAGE_WORDS.showFewer
                : EVENT_PAGE_WORDS.showAll(shown.length)
            }
            onPress={() => setOpen(!open)}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  switch: { paddingHorizontal: size.screenInset, paddingBottom: space[2] },
  more: { paddingHorizontal: size.screenInset, paddingTop: space[2] },
});
