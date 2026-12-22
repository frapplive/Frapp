import { failureLine } from "@repo/hooks/error-copy";
import { useEffect, useState } from "react";
import { Platform, Share, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import QRCode from "react-native-qrcode-svg";
import { formatTimeOfDay, localIsoDate } from "@repo/formatting";
import { useRushEntry } from "@repo/hooks/rush-entry";
import {
  RUSH_SIGNUPS_WORDS as WORDS,
  rushSignupCodes,
  rushSignedUpAt,
  rushSignupsToday,
  rushSignupUrl,
  type RushSignupCode,
} from "@repo/hooks/rush-signups";
import { RUSH_BOARD_WORDS, rushMayBeDuplicate } from "@repo/hooks/rush-work";
import { useInterestFormSettings } from "@repo/hooks/use-interest-form";
import { useRushPipeline } from "@repo/hooks/use-rush-pipeline";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { HOME_PATH, prospectPath } from "../shell/places";
import { color, radius, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { CopyButton } from "../ui/copy-button";
import { Face } from "../ui/face";
import { Header } from "../ui/header";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { errorToast } from "../ui/toast";

/** How many of today's sign-ups show before "Show all", as on web. */
const TODAY_SHOWN = 3;

/** The white margin round a QR code that lets a camera find its edge. */
const QUIET_ZONE = space[3];

/** A code's key for the picker: its label's id, `""` for the link with no code. */
const keyOf = (code: RushSignupCode) => code.id ?? "";

/**
 * Recruitment's code at the table on the phone (R14Signups, #6457 step
 * 3G10): web's `frapp/recruitment/signups.tsx` and `code-card.tsx` as one
 * pushed screen, for everyone who can open Recruitment (the form's read
 * takes `rush:view`), so a recruiter can hold up a code.
 *
 * - **The code:** a picker over the form's codes, then the link with no
 *   code; its QR code, big enough for a phone across a table; the link with
 *   Copy beside it; and Share, the system's share sheet.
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

  return (
    <Screen
      refreshable
      keep="recruitment:signups"
      header={
        <Header
          lead="back"
          title={RUSH_BOARD_WORDS.signups}
          backTo={entry.term}
        />
      }
    >
      {entry.show ? (
        <SignupsBody onOpenProspect={(id) => router.push(prospectPath(id))} />
      ) : shut ? null : (
        <Skeleton label={WORDS.form}>
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
        </Skeleton>
      )}
    </Screen>
  );
}

function SignupsBody({
  onOpenProspect,
}: {
  onOpenProspect: (candidateId: string) => void;
}) {
  const settings = useInterestFormSettings();
  const [picked, setPicked] = useState<string | null>(null);

  if (!settings.data) {
    return settings.isError ? (
      <View style={styles.inset}>
        <ErrorCard
          title={WORDS.cantLoad}
          error={settings.error}
          retrying={settings.isFetching}
          onRetry={() => void settings.refetch()}
        />
      </View>
    ) : (
      <Skeleton label={WORDS.form}>
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
      </Skeleton>
    );
  }
  if (!settings.data.offered || !settings.data.form) {
    return <EmptyLine line={WORDS.notOffered} />;
  }
  const codes = rushSignupCodes(settings.data);
  // The first code until another is picked; a code removed elsewhere falls
  // back to it too.
  const code = codes.find((each) => keyOf(each) === picked) ?? codes[0]!;

  return (
    <View style={styles.body}>
      <CodeCard code={code} codes={codes} onPick={(key) => setPicked(key)} />
      <TodaySignups onOpen={onOpenProspect} />
    </View>
  );
}

/** The picked code: the picker, its QR code, the link with Copy, and Share. */
function CodeCard({
  code,
  codes,
  onPick,
}: {
  code: RushSignupCode;
  codes: readonly RushSignupCode[];
  onPick: (key: string) => void;
}) {
  const url = rushSignupUrl(webAppOrigin(), code.path);
  const shown = url.replace(/^https?:\/\//, "");
  return (
    <View style={styles.card}>
      {codes.length > 1 ? (
        <Picker<string>
          label={WORDS.codes}
          value={keyOf(code)}
          options={codes.map((each) => ({
            value: keyOf(each),
            label: each.name,
          }))}
          onChange={onPick}
        />
      ) : null}
      <View
        style={styles.qr}
        accessible
        accessibilityRole="image"
        accessibilityLabel={WORDS.qrFor(code.name)}
      >
        {/* The library's own black on white, its quiet zone included: a
            code scans dark on light, whatever the screen's look. */}
        <QRCode
          value={url}
          size={size.qrCode - 2 * QUIET_ZONE}
          quietZone={QUIET_ZONE}
          ecl="M"
        />
      </View>
      <View style={styles.link}>
        <Text style={styles.linkWords} selectable>
          {shown}
        </Text>
        <CopyButton
          value={url}
          label={WORDS.copyLink}
          failed={WORDS.copyFailed}
        />
      </View>
      <Button
        variant="main"
        symbol="share"
        label={WORDS.share}
        onPress={() =>
          // iOS shares `url` as the link; Android only sends `message`.
          // Both at once would send the link twice on iOS.
          void Share.share(
            Platform.OS === "ios" ? { url } : { message: url },
          ).catch((error: unknown) =>
            errorToast({ line: failureLine(error, WORDS.shareFailed) }),
          )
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
  const shown = showAll ? signups : signups.slice(0, TODAY_SHOWN);
  return (
    <View style={styles.section}>
      <SectionHeader title={WORDS.today} count={signups.length} />
      {signups.length === 0 ? (
        <EmptyLine line={WORDS.noneToday} />
      ) : (
        <Group>
          {shown.map((candidate) => (
            <Row
              key={candidate.id}
              lead={<Face size="medium" name={candidate.display_name} />}
              title={candidate.display_name}
              meta={formatTimeOfDay(rushSignedUpAt(candidate))}
              trailing={
                rushMayBeDuplicate(candidate) ? (
                  <StatusSymbol status="duplicate" />
                ) : null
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
  card: {
    alignItems: "center",
    gap: space[3],
    paddingHorizontal: size.screenInset,
  },
  qr: {
    width: size.qrCode,
    height: size.qrCode,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.group,
    overflow: "hidden",
  },
  link: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    maxWidth: "100%",
  },
  linkWords: { ...text("meta"), color: color.textMuted, flexShrink: 1 },
  section: { gap: space[1] },
  showAll: {
    paddingHorizontal: size.screenInset,
    paddingVertical: space[2.5],
  },
});
