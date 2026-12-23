"use client";

import { useEffect, useState } from "react";
import { statusOf } from "@repo/api-sdk";
import { failureLine } from "@repo/hooks/error-copy";
import { useRouter } from "next/navigation";
import {
  bidHouseCounts,
  useConfirmRushBidByToken,
  useDisownBidConfirmation,
  usePendingInvites,
  useRushBidConfirmationPreview,
  type RushBidConfirmationPreview,
} from "@repo/hooks";
import {
  BID_CONFIRM_PATH,
  BID_WORDS,
  RUSH_BID_CONFIRM_WORDS as WORDS,
} from "@repo/validation";
import { signOutCurrentSession } from "@/lib/auth/session";
import { House } from "../../onboarding/house";
import { useJoinSession } from "../../onboarding/join/join-session";
import { SignInWays } from "../../onboarding/join/sign-in-ways";
import { JOIN_PATH } from "../../routes";
import { Button } from "../../ui/button";
import { actionFailure, useFailureToast } from "../../ui/failure-toast";
import { ErrorCard, Skeleton, SkeletonLine } from "../../ui/states";
import { useFragmentToken } from "./fragment-token";
import { PublicNotice } from "./public-header";

/**
 * The PNM's one tap in the new look (3G9, #7422; R15Recruit "Confirming a
 * bid", "A used link"): where the email "Confirm you accepted FIJI's bid"
 * lands, sent the moment a member records an acceptance
 * (`ifc-recruitment.md` § Bids). No account.
 *
 * Served to every browser since #6561, ahead of the flip: the old app's
 * page promised an invite email the seat no longer sends.
 *
 * Opening the page reads only, so a mail scanner that follows the link
 * confirms nothing; the button confirms. The token stays in the address
 * bar, as on today's page, so a reload still opens the bid.
 */
export function BidConfirmPage() {
  const token = useFragmentToken({ drop: false });
  if (token === undefined) return <Opening />;
  if (token === null) {
    // Back from Apple or Google after a Yes: the link is spent, and the seat
    // it saved was kept aside to check the account against.
    const seat = readSeat();
    return seat ? <MoveIn seat={seat} /> : <LinkGone />;
  }
  return <ConfirmBid token={token} />;
}

/**
 * The seat a Yes saved, as the page checks the account against it once
 * signed in: its chapter, and the address it is saved for, masked.
 */
type Seat = {
  chapter_id: string | null;
  chapter_name: string;
  masked_email: string | null;
};

/**
 * Kept in this tab across a sign-in that leaves the page (Apple, Google):
 * the link's token is spent by the Yes, so the page that comes back has
 * nothing else to go on. Nothing in it is secret (the address is masked).
 */
const SEAT_KEY = "frapp.bid-confirm.seat";

function keepSeat(seat: Seat) {
  try {
    window.sessionStorage.setItem(SEAT_KEY, JSON.stringify(seat));
  } catch {
    // No storage: the in-page sign-in still checks the seat.
  }
}

function readSeat(): Seat | null {
  try {
    const raw = window.sessionStorage.getItem(SEAT_KEY);
    const seat = raw ? (JSON.parse(raw) as Partial<Seat>) : null;
    return seat && typeof seat.chapter_name === "string"
      ? {
          chapter_id: seat.chapter_id ?? null,
          chapter_name: seat.chapter_name,
          masked_email: seat.masked_email ?? null,
        }
      : null;
  } catch {
    return null;
  }
}

function dropSeat() {
  try {
    window.sessionStorage.removeItem(SEAT_KEY);
  } catch {
    // Nothing kept.
  }
}

function Opening() {
  return (
    <Skeleton
      label={WORDS.loadingTitle}
      className="fr:flex fr:flex-col fr:gap-3"
    >
      <SkeletonLine width="medium" />
      <SkeletonLine width="long" size="meta" />
    </Skeleton>
  );
}

function LinkGone() {
  return <PublicNotice title={WORDS.goneTitle} body={WORDS.goneBody} />;
}

function ConfirmBid({ token }: { token: string }) {
  const preview = useRushBidConfirmationPreview(token);
  const confirm = useConfirmRushBidByToken();

  if (preview.isPending) return <Opening />;
  if (preview.isError) {
    // A token the API refuses outright (a cut-off or mangled link) is as
    // dead as one it no longer knows.
    const status = statusOf(preview.error);
    if (status === 404 || status === 400) return <LinkGone />;
    return (
      <ErrorCard
        title={WORDS.failedTitle}
        body={WORDS.failedBody}
        onRetry={() => void preview.refetch()}
        retrying={preview.isFetching}
      />
    );
  }
  if (!preview.data) return <LinkGone />;
  // The bid was answered, expired or confirmed elsewhere between opening the
  // page and the tap: the API answers that link with a 404, as the preview
  // does, so it reads the same.
  if (confirm.isError && statusOf(confirm.error) === 404) return <LinkGone />;
  return (
    <BidCard
      bid={preview.data}
      token={token}
      pending={confirm.isPending}
      failure={confirm.isError ? confirm.error : undefined}
      onConfirm={() => confirm.mutate(token)}
      onDisown={confirm.reset}
    />
  );
}

/**
 * The paper bid's confirm (Cutover 4.3, #6561; `N-BidStates`, "Paper bid,
 * confirm it"): "Is this you saying yes?", who marked it, the house, and
 * "Yes, I accepted" or "That wasn't me". On Yes the seat is waiting for the
 * email the chair wrote down, with no invite email in between (4:48 PM
 * pick): signing in checks the account against the seat (`MoveIn`), then
 * goes on to joining's page (`/join`), whose pending invites hold the seat
 * for that verified address. That wasn't me
 * clears the recorded yes and flags it to the chair; the bid stays open.
 *
 * The page's read carries the house with no names while the confirm waits
 * (the class's floor, its yeses lit and its bids still out dashed, your
 * seat by the door), the class's count over the buttons, and when the
 * member marked it. Without a house (an older API, or a read that failed)
 * it is Frapp's outline, and without a class the count is left out.
 */
function BidCard({
  bid,
  token,
  pending,
  failure,
  onConfirm,
  onDisown,
}: {
  bid: RushBidConfirmationPreview;
  token: string;
  pending: boolean;
  /** Why the last tap failed, read through the shared words. */
  failure: unknown;
  onConfirm: () => void;
  /** The other answer is on its way, so a Yes that failed is over. */
  onDisown: () => void;
}) {
  const disown = useDisownBidConfirmation();
  const sayYes = () => {
    disown.reset();
    onConfirm();
  };
  const sayNotMe = () => {
    onDisown();
    disown.mutate(token);
  };
  useFailureToast(
    failure === undefined
      ? null
      : actionFailure(failure, failureLine(failure, WORDS.confirmFailed)),
    { track: "bid-confirm-page: confirm failed", retry: sayYes },
  );
  useFailureToast(
    disown.isError
      ? actionFailure(
          disown.error,
          failureLine(disown.error, BID_WORDS.disownFailed),
        )
      : null,
    {
      track: "bid-confirm-page: disown failed",
      retry: sayNotMe,
    },
  );
  const title = WORDS.title(bid.chapter_name);
  if (disown.isSuccess) {
    return (
      <PublicNotice
        title={BID_WORDS.disownedTitle}
        body={BID_WORDS.disownedLine(
          disown.data?.chapter_name ?? bid.chapter_name,
        )}
      />
    );
  }
  if (bid.status === "confirmed") {
    // The tap answers whether the seat was saved; a later read doesn't say.
    if (bid.invite_sent === false) {
      return (
        <PublicNotice
          title={title}
          body={
            <>
              <span className="fr:block fr:text-text">{WORDS.confirmed}</span>
              {WORDS.inTouch(bid.chapter_name)}
            </>
          }
        />
      );
    }
    return (
      <MoveIn
        seat={{
          chapter_id: bid.chapter_id ?? null,
          chapter_name: bid.chapter_name,
          masked_email: bid.masked_email ?? null,
        }}
      />
    );
  }
  if (bid.status === "closed") {
    return <PublicNotice title={title} body={WORDS.closed(bid.chapter_name)} />;
  }
  return (
    <section className="fr:flex fr:flex-col fr:gap-5">
      <div className="fr:flex fr:flex-col fr:gap-2">
        <p className="fr:m-0 fr:text-meta fr:font-semibold fr:text-text-muted">
          {bid.chapter_name}
        </p>
        <h1 className="fr:m-0 fr:text-display fr:font-bold fr:text-text">
          {BID_WORDS.confirmTitle}
        </h1>
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {BID_WORDS.markedBy(
            bid.recorded_by_name ?? null,
            bid.recorded_at ?? null,
          )}
        </p>
      </div>
      <div className="fr:flex fr:justify-center">{confirmHouse(bid, 300)}</div>
      <div className="fr:flex fr:flex-col fr:gap-3 fr:rounded-pane fr:border fr:border-line fr:bg-pane fr:p-pane-pad">
        {bid.class ? (
          <p className="fr:m-0 fr:text-center fr:text-meta fr:text-text-muted">
            {BID_WORDS.classYes(
              bid.class_yes ?? 0,
              bid.class_size ?? 0,
              bid.class.name,
            )}
          </p>
        ) : null}
        <Button
          type="button"
          variant="main"
          className="fr:w-full"
          pending={pending}
          disabled={disown.isPending}
          onClick={sayYes}
        >
          {BID_WORDS.confirmYes}
        </Button>
        <Button
          type="button"
          variant="quiet"
          className="fr:w-full fr:border-transparent fr:bg-transparent"
          pending={disown.isPending}
          disabled={pending}
          onClick={sayNotMe}
        >
          {BID_WORDS.disown}
        </Button>
      </div>
    </section>
  );
}

/**
 * The house, at the width a stacked join screen draws it (`JoinFrame`): the
 * chapter's with your window kept for you (`bidHouseCounts`, as the bid page
 * draws it), or an empty one when none was sent.
 */
function confirmHouse(bid: RushBidConfirmationPreview, width: number) {
  if (!bid.house) return <House state="empty" width={width} />;
  const yes = bid.class_yes ?? 0;
  return (
    <House
      counts={bidHouseCounts({
        house: bid.house,
        class: bid.class ?? null,
        class_yes: yes,
        class_out: Math.max(0, (bid.class_size ?? 0) - yes),
      })}
      state="lit"
      chapter={{ name: bid.chapter_name }}
      width={width}
    />
  );
}

/**
 * After Yes: the seat is saved for the email the chair wrote down, so the
 * one step left is signing in with it. Signed in, the account is checked
 * against the seat: its waiting invites (the ones for its verified address,
 * as joining's page reads them) hold one for this chapter, and Move in goes
 * on to joining's page; else it is the bid page's Wrong account, with the
 * masked address and a way to sign in with it instead.
 */
function MoveIn({ seat }: { seat: Seat }) {
  const router = useRouter();
  const session = useJoinSession();
  const chapter = seat.chapter_name;
  // Kept for the trip to Apple or Google, which comes back to this page.
  const { chapter_id, chapter_name, masked_email } = seat;
  useEffect(() => {
    keepSeat({ chapter_id, chapter_name, masked_email });
  }, [chapter_id, chapter_name, masked_email]);
  if (session.state === "signed-in") {
    return (
      <SeatCheck
        seat={seat}
        userId={session.user?.id ?? null}
        onMoveIn={() => {
          dropSeat();
          router.push(JOIN_PATH);
        }}
        onSignOut={async () => {
          try {
            await signOutCurrentSession({ scope: "local" });
          } finally {
            session.recheck();
          }
        }}
      />
    );
  }
  return (
    <section className="fr:flex fr:flex-col fr:gap-5" aria-live="polite">
      <div className="fr:flex fr:flex-col fr:gap-2">
        <p className="fr:m-0 fr:text-meta fr:font-semibold fr:text-text-muted">
          {chapter}
        </p>
        <h1 className="fr:m-0 fr:text-display fr:font-bold fr:text-text">
          {BID_WORDS.confirmedTitle}
        </h1>
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {BID_WORDS.confirmedLine(seat.masked_email)}
        </p>
      </div>
      <div className="fr:flex fr:flex-col fr:gap-3">
        {session.state === "signed-out" ? (
          <SignInWays
            returnTo={BID_CONFIRM_PATH}
            onStart={() => keepSeat(seat)}
            onSignedIn={session.recheck}
          />
        ) : null}
      </div>
    </section>
  );
}

/**
 * The signed-in account against the seat: a waiting invite in its chapter
 * means it is the address the seat was saved for. One that can't be read
 * lets them on to joining's page, which reads the same list.
 */
function SeatCheck({
  seat,
  userId,
  onMoveIn,
  onSignOut,
}: {
  seat: Seat;
  userId: string | null;
  onMoveIn: () => void;
  onSignOut: () => Promise<void>;
}) {
  const invites = usePendingInvites(userId);
  const [leaving, setLeaving] = useState(false);
  if (invites.isPending && userId) return <Opening />;
  const seated =
    invites.isError ||
    !seat.chapter_id ||
    (invites.data ?? []).some(
      (invite) => invite.chapter_id === seat.chapter_id,
    );
  if (!seated) {
    return (
      <section className="fr:flex fr:flex-col fr:gap-5" aria-live="polite">
        <div className="fr:flex fr:flex-col fr:gap-2">
          <p className="fr:m-0 fr:text-meta fr:font-semibold fr:text-text-muted">
            {seat.chapter_name}
          </p>
          <h1 className="fr:m-0 fr:text-display fr:font-bold fr:text-text">
            {BID_WORDS.wrongAccountTitle}
          </h1>
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">
            {BID_WORDS.wrongAccountLine(seat.masked_email)}
          </p>
        </div>
        <Button
          type="button"
          variant="main"
          className="fr:w-full"
          pending={leaving}
          onClick={() => {
            setLeaving(true);
            void onSignOut().finally(() => setLeaving(false));
          }}
        >
          {BID_WORDS.signInRush}
        </Button>
      </section>
    );
  }
  return (
    <section className="fr:flex fr:flex-col fr:gap-5" aria-live="polite">
      <div className="fr:flex fr:flex-col fr:gap-2">
        <p className="fr:m-0 fr:text-meta fr:font-semibold fr:text-text-muted">
          {seat.chapter_name}
        </p>
        <h1 className="fr:m-0 fr:text-display fr:font-bold fr:text-text">
          {BID_WORDS.confirmedTitle}
        </h1>
      </div>
      <Button
        type="button"
        variant="main"
        className="fr:w-full"
        onClick={onMoveIn}
      >
        {BID_WORDS.moveIn}
      </Button>
    </section>
  );
}
