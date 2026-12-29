import { type ReactNode, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { cardFacts } from "@repo/chat-core/card-lines";
import { formatTimeOfDay } from "@repo/formatting";
import {
  COUNCIL_CHECK_IN_WORDS as WORDS,
  NO_COUNCIL_ROLE,
  type CouncilCheckInHere,
  type CouncilCheckInStart,
} from "@repo/hooks/council-check-in";
import {
  councilCount,
  councilEventEnd,
  councilPersonLine,
} from "@repo/hooks/council-events";
import { COUNCIL_VISIT_WORDS } from "@repo/hooks/council-visits";
import {
  useCouncilCheckInForm,
  useCouncilScan,
  type CouncilScanRefusal,
  type ScanAgain,
} from "@repo/hooks/use-council-check-in";
import { COUNCIL_CHECK_IN_NAME_MAX } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { SIGN_IN_FLOW_PATH } from "../start/paths";
import { councilCheckInPath, HOME_PATH } from "../shell/places";
import { color, size, space, text } from "@repo/theme/phone";
import { paper } from "@repo/theme/paper";
import { Button } from "@repo/ui/phone/button";
import { ChapterMark, markOf } from "@repo/ui/phone/chapter-mark";
import { AtInset } from "@repo/ui/phone/edge";
import { EventTicket } from "@repo/ui/phone/event-ticket";
import { Face } from "@repo/ui/phone/face";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { Field, TextField } from "@repo/ui/phone/field";
import { Picker } from "@repo/ui/phone/picker";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Symbol } from "@repo/ui/phone/symbol";
import { keepScan, keptScan, returnToScan } from "./kept-scan";
import {
  Skeleton,
  SkeletonControl,
  SkeletonTicket,
} from "@repo/ui/phone/skeleton";

/**
 * What a council event's code opens in the app (#8909, #9148): the event's
 * ticket, stamped at once for a member of one of its chapters, and over a
 * short form for anyone else, signed in or not. Web's `CheckInPage`.
 */
export function CouncilCheckInScreen({
  eventId,
  token,
}: {
  eventId: string;
  token: string;
}) {
  const router = useRouter();
  const { status } = useAuthSession();
  const [kept] = useState(() => keptScan(eventId));
  const scan = useCouncilScan({
    eventId,
    token,
    signedIn: status === "hydrating" ? null : status === "authenticated",
    kept,
    onStarted: keepScan,
  });
  let body: ReactNode;
  switch (scan.at) {
    case "loading":
      body = (
        <Skeleton label={WORDS.loading}>
          <AtInset style={styles.form}>
            <SkeletonTicket next />
            <SkeletonControl />
            <SkeletonControl />
          </AtInset>
        </Skeleton>
      );
      break;
    case "refused":
      body = <Refused why={scan.why} again={scan.again} />;
      break;
    case "failed":
      body = (
        <ErrorCard
          title={WORDS.failed}
          error={scan.error}
          retrying={scan.retrying}
          onRetry={scan.retry}
        />
      );
      break;
    case "here":
      body = <Here here={scan.here} />;
      break;
    case "form":
      body = (
        <ShortForm
          key={scan.start.pass}
          start={scan.start}
          again={scan.again}
          onSignIn={
            status === "authenticated"
              ? null
              : () => {
                  returnToScan(councilCheckInPath(eventId, token));
                  router.push(SIGN_IN_FLOW_PATH);
                }
          }
        />
      );
      break;
  }
  return (
    <Screen
      bar={{
        onBack: () =>
          router.canGoBack() ? router.back() : router.replace(HOME_PATH),
      }}
    >
      {body}
    </Screen>
  );
}

function Refused({
  why,
  again,
}: {
  why: CouncilScanRefusal;
  again: ScanAgain | null;
}) {
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[styles.refused, styles.inset]}
    >
      <Symbol name="time" size="answer" tint={color.warn} />
      <Text accessibilityRole="header" style={styles.refusedTitle}>
        {WORDS[why]}
      </Text>
      {again ? (
        <View style={styles.again}>
          <Button
            label={WORDS.tryAgain}
            track="council check-in: try again"
            pending={again.running}
            onPress={again.run}
          />
        </View>
      ) : why === "changed" ? (
        <Text style={styles.line}>{WORDS.changedLine}</Text>
      ) : null}
    </View>
  );
}

/** The event's own ticket over what there is to do, stamped once it's done. */
function CheckInTicket({
  event,
  line,
  done = false,
}: {
  event: CouncilCheckInStart["event"];
  /** Whose event it is, or when they checked in. */
  line: string;
  done?: boolean;
}) {
  return (
    <View accessibilityLiveRegion="polite">
      <EventTicket
        {...councilEventEnd(event.name)}
        name={event.name}
        day={done ? WORDS.youreHere : WORDS.title}
        time={line}
        around={{
          when: (drawn) =>
            done ? (
              <View style={styles.stamped}>
                <Symbol name="done" size="answer" tint={paper.inkLight} />
                <View style={styles.stampedWords}>{drawn}</View>
              </View>
            ) : (
              drawn
            ),
        }}
      />
    </View>
  );
}

function Here({ here }: { here: CouncilCheckInHere }) {
  return (
    <View style={styles.body}>
      <AtInset>
        <CheckInTicket
          done
          event={here.event}
          line={cardFacts(
            formatTimeOfDay(here.checked_in_at),
            WORDS.shared(here.council.name),
          )}
        />
      </AtInset>
      <View>
        <SectionHeader title={here.chapter.name} count={councilCount(here)} />
        <Group>
          {here.here_people.map((person) => (
            <Row
              key={person.id}
              size="base"
              lead={<Face size="small" name={person.name} />}
              title={person.name}
              meta={councilPersonLine(person) ?? undefined}
              trailing={
                <Text style={styles.aside}>
                  {cardFacts(
                    person.typed && COUNCIL_VISIT_WORDS.typed,
                    formatTimeOfDay(person.checked_in_at),
                  )}
                </Text>
              }
            />
          ))}
        </Group>
      </View>
    </View>
  );
}

function ShortForm({
  start,
  again,
  onSignIn,
}: {
  start: CouncilCheckInStart;
  again: ScanAgain;
  onSignIn: (() => void) | null;
}) {
  const form = useCouncilCheckInForm(start);
  useFailureToast(form.failure, {
    track: "council check-in: form failed",
    retry: form.submit,
  });
  if (form.refused) {
    return (
      <Refused
        why={form.refused}
        again={form.refused === "gone" ? null : again}
      />
    );
  }
  if (form.done) {
    const { name, done } = form.done;
    return (
      <AtInset style={styles.done}>
        <CheckInTicket
          done
          event={done.event}
          line={cardFacts(name, formatTimeOfDay(done.checked_in_at))}
        />
        <View style={styles.chapter}>
          <ChapterMark {...markOf(done.chapter)} size="wide" />
          <Text style={styles.chapterName}>{done.chapter.name}</Text>
        </View>
        <Button
          label={WORDS.someoneElse}
          track="council check-in: someone else"
          onPress={form.someoneElse}
        />
      </AtInset>
    );
  }
  return (
    <View style={[styles.form, styles.inset]}>
      <CheckInTicket event={start.event} line={start.council.name} />
      <Field label={WORDS.name}>
        <TextField
          autoComplete="name"
          textContentType="name"
          autoCapitalize="words"
          maxLength={COUNCIL_CHECK_IN_NAME_MAX}
          value={form.draft.name}
          onChangeText={(name) => form.change({ name })}
        />
      </Field>
      <Field label={WORDS.chapter}>
        <Picker
          label={WORDS.chapter}
          placeholder={WORDS.pickChapter}
          value={form.draft.chapterId}
          onChange={(chapterId) => form.change({ chapterId })}
          options={start.chapters.map((chapter) => ({
            value: chapter.id,
            label: chapter.name,
            lead: <ChapterMark {...markOf(chapter)} size="wide" />,
          }))}
        />
      </Field>
      {start.roles.length > 0 ? (
        <Field label={WORDS.role}>
          <Picker
            label={WORDS.role}
            placeholder={COUNCIL_VISIT_WORDS.choose}
            value={form.draft.role}
            onChange={(role) => form.change({ role })}
            options={[
              ...start.roles.map((role) => ({ value: role, label: role })),
              { value: NO_COUNCIL_ROLE, label: WORDS.noRole },
            ]}
          />
        </Field>
      ) : null}
      <View style={styles.send}>
        {onSignIn ? (
          <Button
            variant="plain"
            label={WORDS.signIn}
            track="council check-in: sign in"
            onPress={onSignIn}
          />
        ) : (
          <View />
        )}
        <Button
          variant="main"
          label={WORDS.submit}
          pending={form.sending}
          unmet={form.unmet}
          onPress={form.submit}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  inset: { paddingHorizontal: size.screenInset },
  body: { gap: space[5] },
  refused: { alignItems: "center", gap: space[1], paddingTop: space[8] },
  refusedTitle: {
    ...text("display"),
    color: color.text,
    marginTop: space[3],
    textAlign: "center",
  },
  line: { ...text("label"), color: color.textMuted },
  stamped: { flexDirection: "row", alignItems: "center", gap: space[3] },
  stampedWords: { flex: 1 },
  done: { gap: space[5] },
  aside: { ...text("meta"), color: color.textMuted },
  chapter: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
  },
  chapterName: { ...text("body"), color: color.text },
  form: { gap: space[5] },
  again: { marginTop: space[8] },
  send: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[4],
  },
});
