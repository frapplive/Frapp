import { type ReactNode, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { formatTimeOfDay } from "@repo/formatting";
import {
  COUNCIL_CHECK_IN_WORDS as WORDS,
  NO_COUNCIL_ROLE,
  type CouncilCheckInHere,
  type CouncilCheckInStart,
} from "@repo/hooks/council-check-in";
import { councilCount, councilPersonLine } from "@repo/hooks/council-events";
import { COUNCIL_VISIT_WORDS } from "@repo/hooks/council-visits";
import {
  useCouncilCheckInForm,
  useCouncilScan,
  type CouncilScanRefusal,
  type ScanAgain,
} from "@repo/hooks/use-council-check-in";
import { COUNCIL_CHECK_IN_NAME_MAX } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { SIGN_IN_FLOW_PATH } from "../onboarding/join/join-paths";
import { councilCheckInPath, HOME_PATH } from "../shell/places";
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Face } from "../ui/face";
import { useFailureToast } from "../ui/failure-toast";
import { Field, TextField } from "../ui/field";
import { Header } from "../ui/header";
import { Picker } from "../ui/picker";
import { RecordBars } from "../ui/record-bars";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { keepScan, keptScan, returnToScan } from "./kept-scan";
import { MemberMark } from "./recruitment-rows";

/**
 * What a council event's code opens in the app (#8909; boards sc-2 to sc-5):
 * a member of one of its chapters is checked in at once, and anyone else,
 * signed in or not, gives a name and a chapter. Web's `CheckInPage`.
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
      body = <RecordBars label={WORDS.loading} />;
      break;
    case "refused":
      body = <Refused why={scan.why} again={scan.again} />;
      break;
    case "failed":
      body = (
        <View style={styles.inset}>
          <ErrorCard
            title={WORDS.failed}
            error={scan.error}
            retrying={scan.retrying}
            onRetry={scan.retry}
          />
        </View>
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
      header={
        <Header
          lead="back"
          // Opened from the camera, nothing is under it.
          onLead={() =>
            router.canGoBack() ? router.back() : router.replace(HOME_PATH)
          }
        />
      }
    >
      {body}
    </Screen>
  );
}

/** The screen's one answer, under a large mark. */
function Answer({
  mark,
  title,
  strong,
  line,
  children,
}: {
  mark: ReactNode;
  title: string;
  strong?: string;
  line?: string;
  children?: ReactNode;
}) {
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[styles.answer, styles.inset]}
    >
      {mark}
      <Text accessibilityRole="header" style={styles.answerTitle}>
        {title}
      </Text>
      {strong ? <Text style={styles.strong}>{strong}</Text> : null}
      {line ? <Text style={styles.line}>{line}</Text> : null}
      {children}
    </View>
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
    <Answer
      mark={<Symbol name="time" size="answer" tint={color.warn} />}
      title={WORDS[why]}
      line={why === "changed" && !again ? WORDS.changedLine : undefined}
    >
      {again ? (
        <View style={styles.again}>
          <Button
            label={WORDS.tryAgain}
            track="council check-in: try again"
            pending={again.running}
            onPress={again.run}
          />
        </View>
      ) : null}
    </Answer>
  );
}

function Here({ here }: { here: CouncilCheckInHere }) {
  return (
    <View style={styles.body}>
      <Answer
        mark={<Symbol name="done" size="answer" tint={color.ok} />}
        title={WORDS.youreHere}
        strong={here.event.name}
        line={`${formatTimeOfDay(here.checked_in_at)} · ${WORDS.shared(here.council.name)}`}
      />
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
                  {[
                    ...(person.typed ? [COUNCIL_VISIT_WORDS.typed] : []),
                    formatTimeOfDay(person.checked_in_at),
                  ].join(" · ")}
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
      <Answer
        mark={<Symbol name="done" size="answer" tint={color.ok} />}
        title={WORDS.youreHere}
        strong={done.event.name}
        line={`${name} · ${formatTimeOfDay(done.checked_in_at)}`}
      >
        <View style={styles.chapter}>
          <MemberMark chapter={done.chapter} />
          <Text style={styles.chapterName}>{done.chapter.name}</Text>
        </View>
        <Button
          label={WORDS.someoneElse}
          track="council check-in: someone else"
          onPress={form.someoneElse}
        />
      </Answer>
    );
  }
  return (
    <View style={[styles.form, styles.inset]}>
      <View style={styles.head}>
        <MemberMark chapter={start.council} />
        <Text accessibilityRole="header" style={styles.title}>
          {WORDS.title}
        </Text>
        <Text style={styles.strong}>{start.event.name}</Text>
        <Text style={styles.line}>{start.council.name}</Text>
      </View>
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
            lead: <MemberMark chapter={chapter} />,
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
  body: { gap: space[8] },
  answer: { alignItems: "center", gap: space[1], paddingTop: space[8] },
  answerTitle: {
    ...text("display"),
    color: color.text,
    marginTop: space[3],
    textAlign: "center",
  },
  strong: { ...text("body", "semibold"), color: color.text },
  line: { ...text("label"), color: color.textMuted },
  aside: { ...text("meta"), color: color.textMuted },
  chapter: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    marginTop: space[4],
    marginBottom: space[8],
  },
  chapterName: { ...text("body"), color: color.text },
  form: { gap: space[5] },
  head: { gap: space[1], alignItems: "flex-start" },
  title: { ...text("display"), color: color.text, marginTop: space[3] },
  again: { marginTop: space[8] },
  send: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[4],
  },
});
