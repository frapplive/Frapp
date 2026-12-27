import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { localIsoDate } from "@repo/formatting";
import { useRushEntry } from "@repo/hooks/rush-entry";
import {
  RUSH_SIGNUPS_WORDS as WORDS,
  rushSignupCodes,
  rushSignupLine,
  rushSignupsShown,
  rushSignupsToday,
  type RushSignupCode,
} from "@repo/hooks/rush-signups";
import { RUSH_BOARD_WORDS } from "@repo/hooks/rush-work";
import { useInterestFormSettings } from "@repo/hooks/use-interest-form";
import { useRushPipeline } from "@repo/hooks/use-rush-pipeline";
import { HOME_PATH, prospectPath } from "../shell/places";
import { size, space } from "@repo/theme/phone";
import { EmptyPlace } from "../ui/empty-place";
import { Face } from "../ui/face";
import { Header } from "../ui/header";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { FormCodeCard, shareCode } from "./form-code";

/** A code's key for the picker: its label's id, `""` for the link with no code. */
const keyOf = (code: RushSignupCode) => code.id ?? "";

/**
 * Recruitment's code at the table on the phone (R14Signups, #6457 step
 * 3G10): web's `frapp/recruitment/signups.tsx` and `code-pane.tsx` as one
 * pushed screen, for everyone who can open Recruitment (the form's read
 * takes `rush:view`), so a recruiter can hold up a code.
 *
 * - **The code:** a picker over the form's codes, then the link with no
 *   code; its code to scan (`FormCodeCard`); and Share, the system's share
 *   sheet, in the bar.
 * - **Today:** who signed up on the form today, newest first; a row opens
 *   the prospect.
 *
 * Opening or closing the form and adding a code are `rush:manage`'s and stay
 * in Settings on the phone. Per-code counts aren't drawn, as on web (#7509).
 */
export function SignupsScreen() {
  const router = useRouter();
  const entry = useRushEntry();
  const shut = entry.settled && !entry.show;
  // A viewer who can't open Recruitment (a link followed, a role taken
  // away) goes back where they came from.
  useEffect(() => {
    if (!shut) return;
    if (router.canGoBack()) router.back();
    else router.replace(HOME_PATH);
  }, [shut, router]);

  const settings = useInterestFormSettings({ enabled: entry.show });
  const [picked, setPicked] = useState<string | null>(null);
  const codes = settings.data?.offered ? rushSignupCodes(settings.data) : [];
  // The first code until another is picked; a code removed elsewhere falls
  // back to it too.
  const code = codes.find((each) => keyOf(each) === picked) ?? codes[0];

  let body: ReactNode = null;
  if (shut) {
    body = null;
  } else if (code) {
    body = (
      <View style={styles.body}>
        <FormCodeCard
          name={code.name}
          path={code.path}
          labelId={code.id}
          above={
            codes.length > 1 ? (
              <Picker<string>
                label={WORDS.codes}
                value={keyOf(code)}
                options={codes.map((each) => ({
                  value: keyOf(each),
                  label: each.name,
                }))}
                onChange={setPicked}
              />
            ) : null
          }
        />
        <TodaySignups onOpen={(id) => router.push(prospectPath(id))} />
      </View>
    );
  } else if (settings.data) {
    body = <EmptyLine line={WORDS.notOffered} />;
  } else if (settings.isError) {
    body = (
      <View style={styles.inset}>
        <ErrorCard
          title={WORDS.cantLoad}
          error={settings.error}
          retrying={settings.isFetching}
          onRetry={() => void settings.refetch()}
        />
      </View>
    );
  } else {
    body = (
      <Skeleton label={WORDS.form}>
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
      </Skeleton>
    );
  }

  return (
    <Screen
      bar={{ backTo: entry.term, main: code ? shareCode(code.path) : null }}
      refreshable
      keep="recruitment:signups"
      header={<Header title={RUSH_BOARD_WORDS.signups} />}
    >
      {body}
    </Screen>
  );
}

/** Today's sign-ups on the form, newest first; a row opens the prospect. */
function TodaySignups({ onOpen }: { onOpen: (candidateId: string) => void }) {
  const pipeline = useRushPipeline();
  const [showAll, setShowAll] = useState(false);

  if (!pipeline.data) {
    return (
      <View style={styles.section}>
        <SectionHeader title={WORDS.today} />
        {pipeline.isError ? (
          <View style={styles.inset}>
            <ErrorCard
              error={pipeline.error}
              retrying={pipeline.isFetching}
              onRetry={() => void pipeline.refetch()}
            />
          </View>
        ) : (
          <Skeleton label={WORDS.today}>
            <SkeletonRow lead="person" />
            <SkeletonRow lead="person" />
          </Skeleton>
        )}
      </View>
    );
  }
  const signups = rushSignupsToday(
    pipeline.data.candidates,
    localIsoDate(new Date()),
  );
  const shown = rushSignupsShown(signups, showAll);
  return (
    <View style={styles.section}>
      <SectionHeader title={WORDS.today} count={signups.length} />
      {signups.length === 0 ? (
        <Group>
          <EmptyPlace place="signups" />
        </Group>
      ) : (
        <Group>
          {shown.map((candidate) => (
            <Row
              key={candidate.id}
              lead={<Face size="medium" name={candidate.display_name} />}
              title={candidate.display_name}
              meta={rushSignupLine(candidate)}
              onOpen={() => onOpen(candidate.id)}
            />
          ))}
          {signups.length > shown.length ? (
            <View style={styles.showAll}>
              <LinkButton
                track="signups-screen: show all"
                label={WORDS.showAll(signups.length)}
                onPress={() => setShowAll(true)}
              />
            </View>
          ) : null}
        </Group>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[6], paddingBottom: space[6] },
  inset: { paddingHorizontal: size.screenInset },
  section: { gap: space[1] },
  showAll: {
    paddingHorizontal: size.screenInset,
    paddingVertical: space[2.5],
  },
});
