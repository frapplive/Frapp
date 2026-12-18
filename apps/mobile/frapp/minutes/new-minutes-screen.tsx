import { useState } from "react";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import {
  NEW_MINUTES_WORDS as WORDS,
  NO_MEETING,
  shownNewMinutesRows,
  useNewMinutes,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { MinutesStartError, useStartMinutes } from "@repo/hooks/start-minutes";
import { asRoute } from "@/lib/href";
import { minutesOpeningRoute } from "../resources/open-file";
import { minutesPath } from "../shell/places";
import { space } from "../theme";
import { Button } from "../ui/button";
import { Header } from "../ui/header";
import { RadioGroup, RadioRow } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";

/**
 * New minutes on the phone (#8191), where New's New minutes opens it: web's
 * pane over Resources' Minutes folder (`frapp/resources/new-minutes.tsx`,
 * #7713) as a pushed screen, in its words and order. One list of the
 * calendar's recent meetings and No meeting (Link one later), the likely
 * meeting already picked (`@repo/hooks` `useNewMinutes`, which web reads
 * too), as Granola and Otter attach a note to the event it was taken in.
 * Write minutes starts them (`useStartMinutes`) and opens the one-page
 * editor in this screen's place; a meeting whose minutes this member can
 * already read opens them instead.
 */
export function NewMinutesScreen() {
  const choices = useNewMinutes();
  const minutes = useStartMinutes();
  const [older, setOlder] = useState(false);
  const [starting, setStarting] = useState(false);

  const write = async () => {
    if (starting || !choices.rows) return;
    const picked = choices.picked;
    const row =
      picked === NO_MEETING
        ? null
        : choices.rows.find((one) => one.eventId === picked);
    if (picked !== NO_MEETING && !row) return;
    setStarting(true);
    try {
      const started = await minutes.start(
        row
          ? { kind: "event", event: { id: row.eventId, name: row.name } }
          : { kind: "none" },
      );
      router.replace(asRoute(minutesPath(started.id)));
    } catch (error) {
      // Someone started them meanwhile: the row says Has minutes now.
      if (error instanceof MinutesStartError && error.alreadyStarted && row) {
        choices.markTaken(row.eventId);
      }
      toast({
        line:
          error instanceof MinutesStartError ? error.message : errorCopy(error),
      });
      setStarting(false);
    }
  };

  const pick = (value: string) => {
    const row = choices.rows?.find((one) => one.eventId === value);
    // Minutes already open to this member are what they came for.
    if (row?.opening) {
      router.replace(asRoute(minutesOpeningRoute(row.opening)));
      return;
    }
    if (row?.taken) return;
    choices.pick(value);
  };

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
              <LinkButton label={WORDS.showOlder} onPress={() => setOlder(true)} />
            ) : undefined
          }
        />
        <RadioGroup label={WORDS.pick} value={choices.picked} onChange={pick}>
          {shown.map((row) => (
            <RadioRow
              key={row.eventId}
              value={row.eventId}
              title={row.name}
              meta={row.mark ? `${row.when} · ${row.mark}` : row.when}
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
          action={
            <Button
              variant="main"
              size="base"
              label={WORDS.write}
              pending={starting}
              unmet={choices.rows ? null : WORDS.loading}
              onPress={() => void write()}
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
