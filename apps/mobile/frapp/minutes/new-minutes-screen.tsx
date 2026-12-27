import { useState } from "react";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import {
  NEW_MINUTES_WORDS as WORDS,
  NO_MEETING,
  newMinutesRowMeta,
  shownNewMinutesRows,
  useNewMinutes,
  useNewMinutesActions,
  type NewMinutesRow,
} from "@repo/hooks";
import { color, space } from "@repo/theme/phone";
import { asRoute } from "@/lib/href";
import { minutesOpeningRoute } from "../resources/open-file";
import { minutesPath } from "../shell/places";
import { MeetingStack, PressedMeeting } from "../ui/day-ticket";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonTicket } from "@repo/ui/phone/skeleton";
import { Symbol } from "@repo/ui/phone/symbol";
import { errorToast } from "../ui/toast";

/**
 * New minutes on the phone (#8191), web's pane over Resources
 * (`frapp/resources/new-minutes.tsx`, #7713) as a pushed screen: the
 * calendar's recent meetings as tickets, the likely one already picked
 * (`useNewMinutes`, which web reads too), as Granola and Otter attach a note
 * to the event it was taken in. Write minutes starts them and opens the
 * editor in this screen's place; one whose minutes this member can already
 * read has Open instead, and No meeting yet starts some with none. What a
 * press does is web's too (`useNewMinutesActions`).
 */
export function NewMinutesScreen() {
  const choices = useNewMinutes();
  const [older, setOlder] = useState(false);
  const { write, pick, starting, unmet } = useNewMinutesActions(choices, {
    onStarted: (id) => router.replace(asRoute(minutesPath(id))),
    onOpen: (opening) => router.replace(asRoute(minutesOpeningRoute(opening))),
    onFailed: (line) => errorToast({ line, track: "new-minutes-screen: line" }),
  });
  const { rows, picked, failed } = choices;
  const shown = rows ? shownNewMinutesRows(rows, picked, older) : [];
  return (
    <Screen
      bar={{
        main: {
          label: WORDS.write,
          symbol: "edit",
          pending: starting,
          unmet,
          onPress: () => void write(),
        },
      }}
      header={<Header title={WORDS.heading} />}
    >
      <View style={styles.body}>
        {failed ? (
          <ErrorCard
            title={WORDS.cantLoad}
            error={choices.error}
            retrying={choices.retrying}
            onRetry={choices.retry}
          />
        ) : !rows ? (
          <Skeleton label={WORDS.loading}>
            <View style={styles.meetings}>
              <SkeletonTicket small />
              <SkeletonTicket small />
              <SkeletonTicket small />
            </View>
          </Skeleton>
        ) : shown.length > 0 ? (
          <View style={styles.meetings}>
            <SectionHeader
              title={WORDS.pick}
              action={
                shown.length < rows.length ? (
                  <LinkButton
                    label={WORDS.showOlder}
                    onPress={() => setOlder(true)}
                  />
                ) : undefined
              }
            />
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel={WORDS.pick}
            >
              <MeetingStack>
                {shown.map((row) => (
                  <Meeting
                    key={row.eventId}
                    row={row}
                    picked={row.eventId === picked}
                    onPick={() => pick(row.eventId)}
                  />
                ))}
              </MeetingStack>
            </View>
          </View>
        ) : null}
        {rows || failed ? (
          <Group>
            <Row
              track="new-minutes: no meeting"
              size="base"
              title={WORDS.noMeeting}
              onOpen={() => void write(NO_MEETING)}
              trailing={<Symbol name="open" tint={color.textFaint} />}
            />
          </Group>
        ) : null}
      </View>
    </Screen>
  );
}

/** A meeting to pick, or one whose minutes can be opened instead. */
function Meeting({
  row,
  picked,
  onPick,
}: {
  row: NewMinutesRow;
  picked: boolean;
  onPick: () => void;
}) {
  const line = newMinutesRowMeta(row);
  const { name, day, color: tint, opening, taken } = row;
  return (
    <PressedMeeting
      track="new-minutes: meeting"
      title={name}
      named={name}
      label={`${name}, ${line}`}
      day={day}
      line={line}
      color={tint}
      picked={opening || taken ? undefined : picked}
      take={
        opening
          ? {
              word: WORDS.open,
              label: WORDS.openLabel(name),
              track: "new-minutes: open",
              unmet: null,
              pending: false,
              onPress: onPick,
            }
          : null
      }
      quiet
      onOpen={taken ? undefined : onPick}
    />
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5] },
  meetings: { gap: space[2.5] },
});
