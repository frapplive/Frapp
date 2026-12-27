import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { localIsoDate } from "@repo/formatting";
import { failureLine } from "@repo/hooks/error-copy";
import { useRushEntry } from "@repo/hooks/rush-entry";
import {
  RUSH_SIGNUPS_WORDS as WORDS,
  rushSignupCodes,
  rushSignupLine,
  rushSignupsShown,
  rushSignupsToday,
  type RushSignupCode,
} from "@repo/hooks/rush-signups";
import { rushProspectColour } from "@repo/hooks/rush-people";
import { RUSH_BOARD_WORDS } from "@repo/hooks/rush-work";
import {
  useInterestFormSettings,
  useUpdateInterestForm,
} from "@repo/hooks/use-interest-form";
import { useRushPipeline } from "@repo/hooks/use-rush-pipeline";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { HOME_PATH, prospectPath } from "../shell/places";
import { color, size, space } from "@repo/theme/phone";
import { ProspectFace } from "@repo/ui/phone/prospect";
import { faceInitials } from "@repo/validation";
import { Button } from "@repo/ui/phone/button";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { Header } from "../ui/header";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { Symbol } from "@repo/ui/phone/symbol";
import { errorToast } from "../ui/toast";
import { FormCodeCard, shareCode } from "./form-code";
import { WarnStrip } from "./warn-strip";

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
 * A closed form says so over its code, with Open for `rush:manage`; closing it
 * and adding a code stay in Settings on the phone. Per-code counts aren't drawn, as on web (#7509).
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
        {settings.data?.form?.is_open === false ? (
          <ShutForm canOpen={entry.access.manage} />
        ) : null}
        <FormCodeCard
          name={code.name}
          path={code.path}
          labelId={code.id}
          above={
            codes.length > 1 ? (
              <View style={styles.pick}>
                <Picker<string>
                  label={WORDS.codes}
                  value={keyOf(code)}
                  options={codes.map((each) => ({
                    value: keyOf(each),
                    label: each.name,
                  }))}
                  onChange={setPicked}
                />
              </View>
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
      <ErrorCard
        title={WORDS.cantLoad}
        error={settings.error}
        retrying={settings.isFetching}
        onRetry={() => void settings.refetch()}
      />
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

/** Says the codes lead to a closed form, and opens it for a role that may. */
function ShutForm({ canOpen }: { canOpen: boolean }) {
  const update = useUpdateInterestForm();
  const { chatOnly, hold } = usePaidWriteHold();
  return (
    <View style={styles.inset}>
      <WarnStrip
        symbol="pause"
        lead={WORDS.shut}
        action={
          canOpen && !chatOnly ? (
            <Button
              size="small"
              label={WORDS.openForm}
              track="Open sign-up form"
              pending={update.isPending}
              unmet={hold}
              onPress={() =>
                update.mutate(
                  { is_open: true },
                  {
                    onError: (error) =>
                      errorToast({
                        line: failureLine(error, WORDS.failed.open),
                      }),
                  },
                )
              }
            />
          ) : undefined
        }
      />
    </View>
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
          <ErrorCard
            error={pipeline.error}
            retrying={pipeline.isFetching}
            onRetry={() => void pipeline.refetch()}
          />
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
              lead={
                <ProspectFace
                  initials={faceInitials(candidate.display_name)}
                  color={rushProspectColour(candidate, pipeline.data.stages)}
                />
              }
              title={candidate.display_name}
              meta={rushSignupLine(candidate)}
              trailing={
                <Symbol name="open" size="small" tint={color.textFaint} />
              }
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
  pick: { alignItems: "center" },
  section: { gap: space[1] },
  showAll: {
    paddingHorizontal: size.screenInset,
    paddingVertical: space[2.5],
  },
});
