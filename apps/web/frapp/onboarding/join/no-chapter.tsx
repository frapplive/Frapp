"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  isApplePrivateRelay,
  joinFirstName,
  SIGN_IN_WORDS,
  useAccessibleChapters,
  useCurrentUser,
  useMyPermissions,
  usePendingInvites,
  useStartFunnel,
  useStartStepFailed,
  useStartStepReached,
} from "@repo/hooks";
import {
  JOIN_WORDS,
  SHELL_WORDS,
  START_COUNCIL_ENTRY,
  TERMS_PROMPT_COPY,
  type StartWay,
} from "@repo/validation";
import { shouldSkipJoinForMember } from "@/lib/auth/join-visit";
import { useNetwork } from "@/lib/providers/network-provider";
import { useLeaveAccount } from "../../gate/use-leave-account";
import {
  FOUND_PATH,
  HOME_PATH,
  JOIN_PATH,
  START_COUNCIL_PATH,
} from "../../routes";
import { Button } from "../../ui/button";
import { Face } from "../../ui/face";
import { useFailureToast } from "../../ui/failure-toast";
import { ErrorCard } from "../../ui/states";
import { House } from "../house";
import { JoinHolding } from "./invite-flow";
import { JoinFrame, JoinHeading } from "./join-frame";
import { useJoinSession } from "./join-session";
import { OtherLinkForm } from "./other-link-form";
import { SchoolChapters, useSchoolChaptersPending } from "./school-chapters";

/**
 * `/join` with no invite in hand (`N-InviteStates`' last, "Signed in, no
 * chapter"): Frapp is speaking, so the house is the gold outline. Any invite
 * sent to the account's verified email shows first, each one opening its
 * own house; then Paste a link; then a quiet Start a chapter, so a brother
 * can't start a second Northfield by accident, and Start a council beside it
 * (#5933). Sign out closes the page, as today's "Signed in as" line offers
 * it, for an account signed in as the wrong person. Replaces today's `/join`
 * without an invite, and the chapter switcher's Join another chapter.
 *
 * An account signed in with Apple's Hide My Email (#5775, `N-PhoneStates`
 * 4) with no chapter and nothing waiting is told why: the chapter knows the
 * member by another address. Its main way on is Sign in another way, which
 * signs out to sign-in; Paste a link and a quiet Start a chapter follow
 * (`RelayAccount`).
 *
 * The proxy signs a visitor in before this page (only an invite link opens
 * `/join` signed out). A member who came from sign-in's "Join your chapter"
 * with nothing waiting goes straight to their chapter (#3850,
 * `shouldSkipJoinForMember`).
 *
 * The start funnel's `choose-way-in` (#8874): each way in it offers finishes
 * the step.
 */
export function NoChapter() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const session = useJoinSession();
  const signedIn = session.state === "signed-in";
  const me = useCurrentUser({ enabled: signedIn });
  const chapters = useAccessibleChapters({ enabled: signedIn });
  const permissions = useMyPermissions({ enabled: signedIn });
  const offers = usePendingInvites(
    signedIn ? (session.user?.id ?? null) : null,
  );
  const [pasting, setPasting] = useState(false);
  const [asks, setAsks] = useState(0);
  const [leaveFailed, setLeaveFailed] = useState(false);
  const { isOffline } = useNetwork();
  const record = useStartFunnel({ app: "web", enabled: signedIn });
  const leave = useLeaveAccount({ onFailed: () => setLeaveFailed(true) });
  const signOut = () => {
    setLeaveFailed(false);
    void leave.signOut();
  };
  useFailureToast(
    leaveFailed ? { line: TERMS_PROMPT_COPY.signOutFailed, retry: true } : null,
    { track: "no-chapter: sign out failed", retry: signOut },
  );

  const memberships = Array.isArray(chapters.data) ? chapters.data : [];
  // School chapters draw with the page, never under its buttons after.
  const schoolPending = useSchoolChaptersPending(
    signedIn && !chapters.isLoading && !memberships[0]?.chapter?.name,
  );
  const settled =
    signedIn &&
    !schoolPending &&
    !chapters.isLoading &&
    !offers.isLoading &&
    !permissions.isLoading;
  const hasAccess =
    (Array.isArray(permissions.data?.permissions)
      ? permissions.data.permissions.length
      : 1) > 0;
  const skip =
    settled &&
    shouldSkipJoinForMember({
      from: searchParams.get("from"),
      membershipCount: memberships.length,
      offerCount: offers.data?.length ?? 0,
      hasAccess,
    });

  useEffect(() => {
    if (skip) router.replace(HOME_PATH);
  }, [skip, router]);

  const hasChapter = chapters.data ? memberships.length > 0 : undefined;
  useStartStepReached(
    record,
    settled && !skip
      ? { step: "choose-way-in", has_chapter: hasChapter }
      : null,
  );
  useStartStepFailed(
    record,
    "choose-way-in",
    chapters.isError && !chapters.data ? chapters.error : null,
    isOffline,
  );
  const goBy = (way: StartWay) =>
    record({
      step: "choose-way-in",
      outcome: "finished",
      way,
      has_chapter: hasChapter,
    });

  useEffect(() => {
    // The proxy only lets a signed-out visit through with an invite.
    if (session.state === "signed-out") {
      window.location.replace(
        `/sign-in?redirectTo=${encodeURIComponent(JOIN_PATH)}`,
      );
    }
  }, [session.state]);

  if (session.state === "failed") {
    return (
      <JoinFrame
        label={JOIN_WORDS.noChapterEyebrow}
        heading={null}
        house={(width) => <House state="empty" width={width} />}
        panel={<ErrorCard onRetry={session.recheck} />}
      />
    );
  }
  if (!settled || skip) return <JoinHolding />;

  const first = joinFirstName(
    (me.data as { display_name?: string | null } | undefined)?.display_name,
  );
  const current = memberships[0]?.chapter?.name ?? null;
  const waiting = offers.data ?? [];
  const email = session.user?.email ?? null;

  if (!current && waiting.length === 0 && isApplePrivateRelay(email)) {
    return (
      <RelayAccount
        email={email ?? ""}
        paste={
          pasting ? (
            <OtherLinkForm autoFocus record={record} hasChapter={hasChapter} />
          ) : null
        }
        onPaste={() => setPasting(true)}
        onGo={goBy}
        leaving={leave.leaving === "sign-out"}
        onSignInAnotherWay={signOut}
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
      house={(width) => <House state="empty" width={width} />}
      panel={
        <>
          {waiting.length > 0 ? (
            <ul
              aria-label={JOIN_WORDS.inviteFrom(null)}
              className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-2 fr:p-0"
            >
              {waiting.map((offer) => (
                <li
                  key={offer.token}
                  className="fr:flex fr:items-center fr:gap-3 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:p-3"
                >
                  <Face name={offer.chapter_name} shape="thing" />
                  <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col">
                    <span className="fr:truncate fr:text-label fr:font-semibold fr:text-text">
                      {offer.chapter_name}
                    </span>
                    <span className="fr:truncate fr:text-meta fr:text-text-muted">
                      {JOIN_WORDS.inviteFrom(offer.invited_by ?? null)}
                    </span>
                  </div>
                  <Button
                    variant="main"
                    size="small"
                    onClick={() => {
                      goBy("invite");
                      router.push(
                        `${JOIN_PATH}?token=${encodeURIComponent(offer.token)}`,
                      );
                    }}
                  >
                    {JOIN_WORDS.joinInvite}
                  </Button>
                </li>
              ))}
            </ul>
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
            <Button className="fr:w-full" onClick={() => setPasting(true)}>
              {JOIN_WORDS.pasteLink}
            </Button>
          )}
          {current ? (
            <Button
              track="no-chapter: open"
              variant="plain"
              className="fr:w-full"
              onClick={() => router.replace(HOME_PATH)}
            >
              {JOIN_WORDS.open(current)}
            </Button>
          ) : (
            <Button
              track="no-chapter: "
              asChild
              variant="plain"
              className="fr:w-full"
              onClick={() => goBy("start-chapter")}
            >
              {/* The founder's house (Cutover 4.4, #6562). */}
              <a href={FOUND_PATH}>{JOIN_WORDS.startChapter}</a>
            </Button>
          )}
          {current ? null : (
            <Button
              track="no-chapter: "
              asChild
              variant="plain"
              className="fr:w-full"
              onClick={() => goBy("start-council")}
            >
              {/* A council's officer starts it the same way (#5933). */}
              <a href={START_COUNCIL_PATH}>{START_COUNCIL_ENTRY.action}</a>
            </Button>
          )}
          <Button
            variant="plain"
            size="small"
            className="fr:self-center"
            pending={leave.leaving === "sign-out"}
            onClick={signOut}
          >
            {SHELL_WORDS.signOut}
          </Button>
        </>
      }
    />
  );
}

/**
 * Wrong account (`N-PhoneStates` 4, #5775): Apple's Hide My Email gave Frapp
 * an address the chapter never saw, so instead of an empty app the page says
 * why in one line and leads with signing in the way the member did before.
 * Start a chapter stays quiet, so nobody founds a second Northfield by
 * mistake. The account itself can't be merged with the chapter's from here.
 */
function RelayAccount({
  email,
  paste,
  onPaste,
  onGo,
  leaving,
  onSignInAnotherWay,
}: {
  email: string;
  /** The box to paste a link in, once it's asked for. */
  paste: ReactNode;
  onPaste: () => void;
  /** The way in taken from here, for the start funnel. */
  onGo: (way: StartWay) => void;
  leaving: boolean;
  onSignInAnotherWay: () => void;
}) {
  return (
    <JoinFrame
      label={SIGN_IN_WORDS.relayTitle}
      heading={
        <JoinHeading
          gold
          eyebrow={SIGN_IN_WORDS.eyebrow}
          title={SIGN_IN_WORDS.relayTitle}
          line={SIGN_IN_WORDS.signedInAs(email)}
        />
      }
      house={(width) => <House state="empty" width={width} />}
      panel={
        <>
          <section
            aria-label={SIGN_IN_WORDS.relayCardTitle}
            className="fr:flex fr:flex-col fr:gap-1 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:p-3"
          >
            <h2 className="fr:m-0 fr:text-label fr:font-semibold fr:text-text">
              {SIGN_IN_WORDS.relayCardTitle}
            </h2>
            <p className="fr:m-0 fr:text-meta fr:text-text-muted">
              {SIGN_IN_WORDS.relayCardLine}
            </p>
          </section>
          <Button
            variant="main"
            className="fr:w-full"
            pending={leaving}
            onClick={onSignInAnotherWay}
          >
            {SIGN_IN_WORDS.signInAnotherWay}
          </Button>
          {paste ?? (
            <Button className="fr:w-full" onClick={onPaste}>
              {JOIN_WORDS.pasteLink}
            </Button>
          )}
          <Button
            asChild
            variant="plain"
            className="fr:w-full"
            onClick={() => onGo("start-chapter")}
          >
            <a href={FOUND_PATH}>{JOIN_WORDS.startChapter}</a>
          </Button>
        </>
      }
    />
  );
}
