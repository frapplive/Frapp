import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useIsFocused, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
  ACCOUNT_PAGE_WORDS,
  joinFirstName,
  SIGN_IN_WORDS,
  useCurrentUser,
  useListChapters,
  usePendingInvites,
  useStartFunnel,
  useStartStepFailed,
  useStartStepReached,
} from "@repo/hooks";
import {
  isApplePrivateRelay,
  JOIN_WORDS,
  SHELL_WORDS,
  START_COUNCIL_ENTRY,
  TERMS_PROMPT_COPY,
  type StartWay,
} from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { useConnection } from "@/lib/connection/use-connection";
import { consumeRememberedInviteToken } from "@/lib/onboarding/invite-token";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { isFirebaseTestLab } from "@/lib/test-lab";
import { useDeleteAccountDialog } from "../../settings/delete-account-dialog";
import { color, radius, space, text } from "../../theme";
import { HOME_PATH } from "../../shell/places";
import { Button } from "../../ui/button";
import { Face } from "../../ui/face";
import { Group, Row } from "../../ui/row";
import { ErrorCard } from "../../ui/states";
import { errorToast } from "../../ui/toast";
import { House } from "../house";
import { JoinFrame, JoinHeading, JoinHolding } from "./join-frame";
import { FOUND_FLOW_PATH, joinFlowPath } from "./join-paths";
import { OtherLinkForm } from "./other-link-form";
import { SchoolChapters, useSchoolChaptersPending } from "./school-chapters";

/**
 * Start a council on the web (#5933): the phone has no screen for it since
 * the flip (#6460) removed the old app's council wizard, so the button opens
 * the web app's `/start-council` in the in-app browser, on the build's own
 * web origin (staging's on a staging build).
 */
export function startCouncilUrl(origin: string = webAppOrigin()): string {
  return `${origin}/start-council`;
}
/** Today's sign-in, for a visit here with no invite and no account. */
const SIGN_IN_PATH = "/sign-in";

/**
 * `/join` with no invite in hand, on the phone (`N-InviteStates`' last,
 * "Signed in, no chapter"): web's `no-chapter.tsx`. Frapp is speaking, so
 * the house is the gold outline. Any invite sent to the account's verified
 * email shows first, each opening its own house; then Paste a link; then a
 * quiet Start a chapter, so a brother can't start a second Northfield by
 * accident, and Start a council beside it (#5933). A member here for
 * another chapter gets "Open <chapter>" in their place. Sign out and Delete
 * account close the page, as on today's s02: an account with no chapter
 * can't reach Settings, and Apple asks that an account made in the app can
 * be deleted in it (5.1.1(v), #2295). Replaces today's s02 question for a
 * previewer.
 *
 * An account signed in with Apple's Hide My Email (#5775, `N-PhoneStates`
 * 4) with no chapter and nothing waiting is told why instead: the chapter
 * knows the member by another address. Sign in another way leads (it signs
 * out to sign-in), then Paste a link and a quiet Start a chapter, with
 * Delete account kept for Apple's rule.
 *
 * The start funnel's `choose-way-in` (#8874): each way in it offers finishes
 * the step.
 */
export function NoChapter() {
  const router = useRouter();
  const { status, userId, email, signOut } = useAuthSession();
  const signedIn = status === "authenticated";
  const me = useCurrentUser({ enabled: signedIn });
  const chapters = useListChapters({ enabled: signedIn });
  const offers = usePendingInvites(signedIn ? userId : null);
  const [pasting, setPasting] = useState(false);
  const [asks, setAsks] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const { isOffline } = useConnection();
  // Founding opens over this screen, so back here is a new arrival.
  const inFront = useIsFocused();
  const record = useStartFunnel({
    app: "mobile",
    enabled: signedIn && !isFirebaseTestLab(),
  });

  // The remembered invite was this account's, not the next one's.
  const out = async () => {
    setLeaving(true);
    consumeRememberedInviteToken();
    try {
      await signOut();
    } catch {
      errorToast({
        line: TERMS_PROMPT_COPY.signOutFailed,
        track: "no-chapter: sign out failed",
        retry: () => void out(),
      });
    } finally {
      setLeaving(false);
    }
  };
  const deleting = useDeleteAccountDialog({ onDeleted: out });
  // School chapters draw with the page, never under its buttons after.
  const schoolPending = useSchoolChaptersPending(
    signedIn &&
      !chapters.isPending &&
      !chapters.isError &&
      !(
        chapters.data as { chapter?: { name?: string | null } }[] | undefined
      )?.[0]?.chapter?.name,
  );

  // Only an invite opens joining signed out; with none, sign in first.
  useEffect(() => {
    if (status === "unauthenticated") router.replace(SIGN_IN_PATH);
  }, [status, router]);

  // The offers' read is allowed to fail: Paste a link still works.
  const settled =
    signedIn &&
    !schoolPending &&
    !chapters.isPending &&
    !me.isPending &&
    (!userId || !offers.isPending || offers.isError);
  const memberships = Array.isArray(chapters.data) ? chapters.data : [];
  const hasChapter = chapters.data ? memberships.length > 0 : undefined;
  useStartStepReached(
    record,
    settled && !chapters.isError
      ? { step: "choose-way-in", has_chapter: hasChapter }
      : null,
    inFront,
  );
  useStartStepFailed(
    record,
    "choose-way-in",
    chapters.isError ? chapters.error : null,
    isOffline,
  );
  const goBy = (way: StartWay) =>
    record({
      step: "choose-way-in",
      outcome: "finished",
      way,
      has_chapter: hasChapter,
    });

  if (signedIn && chapters.isError) {
    return (
      <JoinFrame
        label={JOIN_WORDS.noChapterEyebrow}
        heading={null}
        house={(width, height) => (
          <House state="empty" width={width} height={height} />
        )}
        panel={
          <ErrorCard
            error={chapters.error}
            retrying={chapters.isFetching}
            onRetry={() => void chapters.refetch()}
          />
        }
      />
    );
  }
  if (!settled) return <JoinHolding />;

  const first = joinFirstName(
    (me.data as { display_name?: string | null } | undefined)?.display_name,
  );
  const current =
    (memberships[0] as { chapter?: { name?: string | null } } | undefined)
      ?.chapter?.name ?? null;
  const waiting = offers.data ?? [];
  const relay = !current && waiting.length === 0 && isApplePrivateRelay(email);

  const leaveRow = (
    <View style={styles.leave}>
      {relay ? null : (
        <Button
          label={SHELL_WORDS.signOut}
          pending={leaving}
          onPress={() => void out()}
        />
      )}
      <Button
        variant="quietDanger"
        label={ACCOUNT_PAGE_WORDS.deleteAccount}
        pending={leaving}
        onPress={deleting.ask}
      />
    </View>
  );

  if (relay) {
    // Wrong account (`N-PhoneStates` 4): Apple's Hide My Email gave Frapp an
    // address the chapter never saw. Start a chapter stays quiet, so nobody
    // founds a second Northfield by mistake.
    return (
      <JoinFrame
        label={SIGN_IN_WORDS.relayTitle}
        heading={
          <JoinHeading
            gold
            eyebrow={SIGN_IN_WORDS.eyebrow}
            title={SIGN_IN_WORDS.relayTitle}
            line={SIGN_IN_WORDS.signedInAs(email ?? "")}
          />
        }
        house={(width, height) => (
          <House state="empty" width={width} height={height} />
        )}
        panel={
          <>
            <View
              accessible
              accessibilityLabel={`${SIGN_IN_WORDS.relayCardTitle}. ${SIGN_IN_WORDS.relayCardLine}`}
              style={styles.card}
            >
              <Text style={styles.cardTitle}>
                {SIGN_IN_WORDS.relayCardTitle}
              </Text>
              <Text style={styles.cardLine}>{SIGN_IN_WORDS.relayCardLine}</Text>
            </View>
            <Button
              wide
              variant="main"
              label={SIGN_IN_WORDS.signInAnotherWay}
              pending={leaving}
              onPress={() => void out()}
            />
            {pasting ? (
              <OtherLinkForm
                autoFocus
                record={record}
                hasChapter={hasChapter}
              />
            ) : (
              <Button
                wide
                label={JOIN_WORDS.pasteLink}
                onPress={() => setPasting(true)}
              />
            )}
            <Button
              wide
              label={JOIN_WORDS.startChapter}
              onPress={() => {
                goBy("start-chapter");
                router.push(FOUND_FLOW_PATH);
              }}
            />
            {leaveRow}
            {deleting.dialog}
          </>
        }
      />
    );
  }

  return (
    <JoinFrame
      label={JOIN_WORDS.noChapterTitle(first)}
      heading={
        <JoinHeading
          gold
          eyebrow={JOIN_WORDS.noChapterEyebrow}
          title={
            current ? JOIN_WORDS.anotherTitle : JOIN_WORDS.noChapterTitle(first)
          }
          line={current ? JOIN_WORDS.anotherLine(current) : null}
        />
      }
      house={(width, height) => (
        <House state="empty" width={width} height={height} />
      )}
      panel={
        <>
          {waiting.length > 0 ? (
            <Group>
              {waiting.map((offer) => (
                <Row
                  key={offer.token}
                  lead={<Face name={offer.chapter_name} shape="thing" />}
                  title={offer.chapter_name}
                  meta={JOIN_WORDS.inviteFrom(offer.invited_by ?? null)}
                  trailing={
                    <Button
                      size="small"
                      variant="main"
                      label={JOIN_WORDS.joinInvite}
                      onPress={() => {
                        goBy("invite");
                        router.push(joinFlowPath(offer.token));
                      }}
                    />
                  }
                />
              ))}
            </Group>
          ) : null}
          <SchoolChapters
            enabled={!current}
            invitedChapterIds={waiting.map((offer) => offer.chapter_id)}
            onAsk={() => {
              setPasting(true);
              setAsks((n) => n + 1);
            }}
          />
          {pasting ? (
            <OtherLinkForm
              autoFocus
              focusRequest={asks}
              record={record}
              hasChapter={hasChapter}
            />
          ) : (
            <Button
              wide
              label={JOIN_WORDS.pasteLink}
              onPress={() => setPasting(true)}
            />
          )}
          {current ? (
            <Button
              track="no-chapter: open"
              wide
              label={JOIN_WORDS.open(current)}
              onPress={() => {
                router.replace(HOME_PATH);
              }}
            />
          ) : (
            <>
              <Button
                wide
                label={JOIN_WORDS.startChapter}
                // The founder's house (Cutover 4.4, #6562).
                onPress={() => {
                  goBy("start-chapter");
                  router.push(FOUND_FLOW_PATH);
                }}
              />
              {/* A council's officer starts it the same way (#5933). */}
              <Button
                wide
                label={START_COUNCIL_ENTRY.action}
                onPress={() => {
                  goBy("start-council");
                  void WebBrowser.openBrowserAsync(startCouncilUrl());
                }}
              />
            </>
          )}
          {leaveRow}
          {deleting.dialog}
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  card: {
    gap: space[1],
    padding: space[3],
    borderRadius: radius.group,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
  },
  cardTitle: { ...text("label", "semibold"), color: color.text },
  cardLine: { ...text("meta"), color: color.textMuted },
  leave: {
    flexDirection: "row",
    justifyContent: "center",
    gap: space[2],
    marginTop: space[2],
  },
});
