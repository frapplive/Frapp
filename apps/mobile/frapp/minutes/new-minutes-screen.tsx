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
} from "@repo/hooks";
import { asRoute } from "@/lib/href";
import { minutesOpeningRoute } from "../resources/open-file";
import { minutesPath } from "../shell/places";
import { space } from "@repo/theme/phone";
import { Button } from "../ui/button";
import { Header } from "../ui/header";
import { RadioGroup, RadioRow } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { errorToast } from "../ui/toast";

/**
 * New minutes on the phone (#8191), where New's New minutes opens it: web's
 * pane over Resources' Minutes folder (`frapp/resources/new-minutes.tsx`,
 * #7713) as a pushed screen, in its words and order. One list of the
 * calendar's recent meetings and No meeting (Link one later), the likely
 * meeting already picked (`@repo/hooks` `useNewMinutes`, which web reads
 * too), as Granola and Otter attach a note to the event it was taken in.
 * Write minutes starts them and opens the one-page editor in this screen's
 * place; a meeting whose minutes this member can already read opens them
 * instead. What a press does is web's too (`useNewMinutesActions`).
 */
export function NewMinutesScreen() {
  const choices = useNewMinutes();
  const [older, setOlder] = useState(false);
  const actions = useNewMinutesActions(choices, {
    onStarted: (id) => router.replace(asRoute(minutesPath(id))),
    onOpen: (opening) => router.replace(asRoute(minutesOpeningRoute(opening))),
    onFailed: (line) => errorToast({ line, track: "new-minutes-screen: line" }),
  });

  let body;
  if (choices.failed) {
    body = (
      <ErrorCard
        title={WORDS.cantLoad}
        error={choices.error}
        retrying={choices.retrying}
        onRetry={choices.retry}
      />
    );
  } else if (!choices.rows) {
    body = (
      <Skeleton label={WORDS.loading}>
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
      </Skeleton>
    );
  } else {
    const shown = shownNewMinutesRows(choices.rows, choices.picked, older);
    const hidden = choices.rows.length - shown.length;
    body = (
      <View style={styles.section}>
        <SectionHeader
          title={WORDS.pick}
          action={
            hidden > 0 ? (
              <LinkButton
                label={WORDS.showOlder}
                onPress={() => setOlder(true)}
              />
            ) : undefined
          }
        />
        <RadioGroup
          label={WORDS.pick}
          value={choices.picked}
          onChange={actions.pick}
        >
          {shown.map((row) => (
            <RadioRow
              key={row.eventId}
              value={row.eventId}
              title={row.name}
              meta={newMinutesRowMeta(row)}
            />
          ))}
          <RadioRow
            value={NO_MEETING}
            title={WORDS.noMeeting}
            meta={WORDS.noMeetingDetail}
          />
        </RadioGroup>
      </View>
    );
  }

  return (
    <Screen
      header={
        <Header
          lead="back"
          title={WORDS.heading}
          titleBelow
          action={
            <Button
              variant="main"
              label={WORDS.write}
              pending={actions.starting}
              unmet={actions.unmet}
              onPress={() => void actions.write()}
            />
          }
        />
      }
    >
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: space[1] },
});
