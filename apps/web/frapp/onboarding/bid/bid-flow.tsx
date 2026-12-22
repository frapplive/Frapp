"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { statusOf } from "@repo/api-sdk";
import {
  bidArrivedCounts,
  bidHouseCounts,
  inviteSharerName,
  useAcceptBid,
  useAcceptedBidHouse,
  useBidPreview,
  useCurrentUser,
  useDeclineBid,
  useMyBids,
  type BidAcceptResult,
  type BidPreview,
  type MyBid,
} from "@repo/hooks";
import { BID_WORDS, firstNameOf, maskRushEmail } from "@repo/validation";
import { timing } from "@repo/theme/tokens";
import { useSelectChapter } from "@/lib/auth/select-chapter";
import { signOutCurrentSession } from "@/lib/auth/session";
import { useNetwork } from "@/lib/providers/network-provider";
import { HOME_PATH } from "../../routes";
import { useConfirmDropUploads } from "../../shell/confirm-drop-uploads";
import { Button } from "../../ui/button";
import { Face } from "../../ui/face";
import {
  actionFailure,
  type ActionFailure,
  useFailureToast,
} from "../../ui/failure-toast";
import { ErrorCard } from "../../ui/states";
import { House } from "../house";
import { JoinFrame, JoinHeading } from "../join/join-frame";
import { useJoinSession } from "../join/join-session";
import { SignInWays, TermsLine } from "../join/sign-in-ways";
import { BidWelcome } from "./bid-welcome";
import { HoldToAccept } from "./hold-to-accept";
import { SayNoDialog } from "./say-no-dialog";

/** A bid as the page draws it: the link's preview, or one of the account's own. */
type Bid = BidPreview | MyBid;

/** How the page answers the API about this bid: by the link, or by its id. */
type BidRef = { token: string } | { bid_id: string };

/** Where the link's token waits while a sign-in leaves the page and comes back. */
const RETURN_KEY = "frapp.bid.return";

/** The way back from Apple or Google: the bid page, its token kept aside. */
const BID_RETURN_PATH = "/bid";

/**
 * Remembers the link's token while a sign-in goes to Apple or Google, whose
 * return keeps no fragment. Session storage only: the token never rides a
 * URL a server sees.
 */
export function rememberBidToken(token: string | null) {
  try {
    if (token) window.sessionStorage.setItem(RETURN_KEY, token);
  } catch {
    // Storage refused (a private window): the visitor opens the link again.
  }
}

/** The token a sign-in left aside, taken once. */
export function takeRememberedBidToken(): string | null {
  try {
    const token = window.sessionStorage.getItem(RETURN_KEY);
    window.sessionStorage.removeItem(RETURN_KEY);
    return token;
  } catch {
    return null;
  }
}

/**
 * The bid page (Cutover 4.3, #6561; boards `M-Bid` 2 and 3, `N-BidStates`,
 * the "Leo" lane of `O-Paths`), at `/bid#<token>` from the bid email, or
 * `/bid` alone from bid night's code, which shows the signed-in account's
 * own open bids (`GET /v1/bids/mine`).
 *
 * - Signed out: "Leo, your room is ready.", who extended it and until when,
 *   the house with the class's new ground floor (classmates who said yes
 *   lit, bids still out dashed, your room outlined in the chapter's colour),
 *   and the ways in, under the rush email it was sent to, masked.
 * - Signed in: "You have a bid, Leo.", the one-yes rule, Hold to accept and
 *   Say no. The hold is the yes: signing in never accepts by itself.
 * - Joined: your window lights with a ring, "Welcome home,
 *   Leo." and the class's count, then Your room, the door once, and the
 *   class's channel (`BidWelcome`).
 * - Signed in as another address: Wrong account, before the hold when the
 *   masked addresses already differ, or when the yes answers so.
 * - Closed (expired, rescinded, declined): the house greyed, your dashed
 *   room no longer breathing, the day it closed, and one button.
 *
 * "Brothers who met you" (`M-Bid` 2) needs the contacts members logged,
 * which the API doesn't send with a bid, so it is left out.
 */
export function BidFlow({ token }: { token: string | null }) {
  const router = useRouter();
  const session = useJoinSession();
  const signedIn = session.state === "signed-in";
  const preview = useBidPreview(token);
  const mine = useMyBids(
    !token && signedIn ? (session.user?.id ?? null) : null,
  );
  const me = useCurrentUser({ enabled: signedIn });
  const acceptBid = useAcceptBid();
  const declineBid = useDeclineBid();
  const selectChapter = useSelectChapter();
  const { confirmDrop, dialog: confirmDropDialog } = useConfirmDropUploads();
  const { isOffline } = useNetwork();

  const [pickedId, setPickedId] = useState<string | null>(null);
  const [joined, setJoined] = useState<BidAcceptResult | null>(null);
  // The bid as it read when the yes landed: its read again says accepted,
  // with no house (and the account's list drops it), so the welcome keeps
  // drawing the house it opened on.
  const [answered, setAnswered] = useState<Bid | null>(null);
  const [welcome, setWelcome] = useState(false);
  const [wrongAccount, setWrongAccount] = useState<string | null | false>(
    false,
  );
  const [sayNoOpen, setSayNoOpen] = useState(false);
  const [declineFailed, setDeclineFailed] = useState<
    (ActionFailure & { note: string | null }) | null
  >(null);
  const [saidNo, setSaidNo] = useState(false);
  // A yes is a hold, never a tap, so its toast offers no Try again.
  const [acceptFailed, setAcceptFailed] = useState<string | null>(null);
  const [askedReopen, setAskedReopen] = useState(false);
  const [busy, setBusy] = useState(false);
  // One hold is one yes, whatever the button does meanwhile.
  const accepting = useRef(false);

  const openBids = useMemo(
    () => (Array.isArray(mine.data) ? mine.data : []),
    [mine.data],
  );
  const bid: Bid | null =
    answered ??
    (token
      ? (preview.data ?? null)
      : (openBids.find((each) => each.bid_id === pickedId) ??
        openBids.find((each) => each.status === "open") ??
        openBids[0] ??
        null));
  const acceptedHouse = useAcceptedBidHouse(bid, signedIn);
  const ref: BidRef | null = token
    ? { token }
    : bid && "bid_id" in bid
      ? { bid_id: (bid as MyBid).bid_id }
      : null;

  // Joined: the room lights, then the steps after a beat.
  useEffect(() => {
    if (!joined) return;
    const timer = window.setTimeout(() => setWelcome(true), timing.arrivedBeat);
    return () => window.clearTimeout(timer);
  }, [joined]);

  // The React Compiler memoizes these; `ref` is new each render.
  const accept = async () => {
    if (!ref || accepting.current) return;
    accepting.current = true;
    setBusy(true);
    setAcceptFailed(null);
    try {
      // Joining switches chapter, which ends this tab's bulk upload.
      if (!(await confirmDrop("switch"))) return;
      // The Terms line sits under the hold: a yes agrees to them, as a join
      // from an invite does (`joinRedeemBody`), so the 403 for them never
      // comes back.
      const result = await acceptBid.mutateAsync({
        ...ref,
        accept_terms: true,
      });
      if (!result) throw new Error("No answer");
      if (result.status === "joined") {
        setAnswered(bid);
        if (result.chapter_id) await selectChapter(result.chapter_id);
        setJoined(result);
        return;
      }
      if (result.status === "wrong_account") {
        setWrongAccount(result.masked_email ?? bid?.masked_email ?? null);
        return;
      }
      // Closed between opening the page and the yes: read it again.
      void preview.refetch();
      void mine.refetch();
    } catch (error) {
      setAcceptFailed(failureLine(error, BID_WORDS.acceptFailed));
      if (statusOf(error) === 404) void preview.refetch();
    } finally {
      accepting.current = false;
      setBusy(false);
    }
  };

  const sayNo = async (note: string | null) => {
    if (!ref) return;
    setDeclineFailed(null);
    try {
      const result = await declineBid.mutateAsync({ ...ref, note });
      if (!result) throw new Error("No answer");
      if (result.status === "wrong_account") {
        setSayNoOpen(false);
        setWrongAccount(result.masked_email ?? bid?.masked_email ?? null);
        return;
      }
      setSayNoOpen(false);
      setSaidNo(result.status === "declined");
    } catch (error) {
      setDeclineFailed({
        ...actionFailure(error, failureLine(error, BID_WORDS.declineFailed)),
        note,
      });
    }
  };
  useFailureToast(acceptFailed, { track: "bid-flow: accept failed" });
  useFailureToast(declineFailed, {
    track: "bid-flow: say no failed",
    retry: () => {
      if (declineFailed) void sayNo(declineFailed.note);
    },
  });

  const signOutForRush = useCallback(async () => {
    setBusy(true);
    try {
      await signOutCurrentSession({ scope: "local" });
    } finally {
      setWrongAccount(false);
      setBusy(false);
      session.recheck();
    }
  }, [session]);

  // ── Reading ───────────────────────────────────────────────────────────
  if (
    session.state === "checking" ||
    (token && preview.isLoading) ||
    (!token && signedIn && mine.isLoading)
  ) {
    return <BidHolding />;
  }

  if (session.state === "failed") {
    return <BidProblem onRetry={session.recheck} />;
  }

  const read = token ? preview : mine;
  if (read.isError) {
    if (token && statusOf(read.error) === 404) {
      return (
        <JoinFrame
          label={BID_WORDS.goneTitle}
          heading={
            <JoinHeading
              gold
              eyebrow={BID_WORDS.openBid}
              title={BID_WORDS.goneTitle}
              line={BID_WORDS.goneLine}
            />
          }
          house={(width) => <House state="empty" width={width} />}
          panel={null}
        />
      );
    }
    return (
      <BidProblem
        error={read.error}
        retrying={read.isFetching}
        onRetry={() => void read.refetch()}
      />
    );
  }

  const ways = (
    <SignInWays
      returnTo={BID_RETURN_PATH}
      onStart={() => rememberBidToken(token)}
      onSignedIn={session.recheck}
    />
  );

  // The bid link with no token: the account's own bids.
  if (!bid) {
    if (!signedIn) {
      return (
        <JoinFrame
          label={BID_WORDS.openBid}
          heading={
            <JoinHeading gold eyebrow="Frapp" title={BID_WORDS.openBid} />
          }
          house={(width) => <House state="empty" width={width} />}
          panel={
            <>
              <p className="fr:m-0 fr:text-center fr:text-meta fr:text-text-muted">
                {BID_WORDS.signInWith(null)}
              </p>
              {ways}
            </>
          }
        />
      );
    }
    return (
      <JoinFrame
        label={BID_WORDS.noneTitle}
        heading={
          <JoinHeading
            gold
            eyebrow="Frapp"
            title={BID_WORDS.noneTitle}
            line={BID_WORDS.noneLine(session.user?.email ?? null)}
          />
        }
        house={(width) => <House state="empty" width={width} />}
        panel={
          <Button
            variant="main"
            className="fr:w-full"
            pending={busy}
            onClick={() => void signOutForRush()}
          >
            {BID_WORDS.signInRush}
          </Button>
        }
      />
    );
  }

  const chapter = bid.chapter.name;
  const firstName = bid.first_name;
  const className = bid.class?.name ?? null;
  const extenderName = inviteSharerName(bid.extended_by);
  const extenderFirst = bid.extended_by?.first_name?.trim() || null;
  const extenderFace = extenderName ? (
    <Face
      name={extenderName}
      src={bid.extended_by?.avatar_url ?? null}
      size="small"
    />
  ) : null;
  const user = me.data as
    | { id?: string; display_name?: string | null; avatar_url?: string | null }
    | undefined;

  // ── Joined: your window lights, then the steps ──────────────────────────
  if (joined) {
    if (welcome) {
      return (
        <BidWelcome
          className={joined.class?.name ?? className}
          channelId={joined.class_channel_id ?? null}
          prefill={joined.prefill ?? null}
        />
      );
    }
    const yes = joined.class_yes ?? bid.class_yes + 1;
    const of = joined.class_size ?? bid.class_yes + bid.class_out;
    return (
      <JoinFrame
        label={chapter}
        heading={
          <JoinHeading
            eyebrow={chapter}
            title={BID_WORDS.welcomeHome(
              user?.display_name ?? joined.prefill?.first_name ?? firstName,
            )}
          />
        }
        house={(width) => (
          <House
            counts={bidArrivedCounts(bid, joined)}
            state="arriving"
            chapter={{ name: chapter, accent: bid.chapter.accent_color }}
            width={width}
          />
        )}
        panel={
          <p
            role="status"
            className="fr:m-0 fr:text-center fr:text-meta fr:text-text-muted"
          >
            {BID_WORDS.classYes(yes, of, joined.class?.name ?? className)}
          </p>
        }
      />
    );
  }

  const status = saidNo ? "declined" : bid.status;
  const closed = status !== "open" && status !== "accepted";
  // An accepted bid's read carries no house: a member signed into the
  // chapter sees their own, anyone else a dark house.
  const drawHouse = (width: number) => (
    <House
      counts={
        status === "accepted"
          ? acceptedHouse
          : bidHouseCounts(bid, { mineOut: status === "open" })
      }
      state={closed ? "greyed" : "lit"}
      chapter={{ name: chapter, accent: bid.chapter.accent_color }}
      width={width}
    />
  );
  const line = (text: string, role?: "status") => (
    <p
      role={role}
      className="fr:m-0 fr:text-center fr:text-meta fr:text-text-muted"
    >
      {text}
    </p>
  );

  const others =
    !token && openBids.length > 1 ? (
      <div className="fr:flex fr:flex-col fr:gap-2">
        <p className="fr:m-0 fr:text-caption fr:font-semibold fr:text-text-muted">
          {BID_WORDS.otherBids}
        </p>
        <div className="fr:flex fr:flex-wrap fr:gap-2">
          {openBids
            .filter((each) => each.bid_id !== (bid as MyBid).bid_id)
            .map((each) => (
              <Button
                track="bid-flow: chapter name"
                key={each.bid_id}
                size="small"
                onClick={() => {
                  setPickedId(each.bid_id);
                  setWrongAccount(false);
                  setSaidNo(false);
                  setAskedReopen(false);
                }}
              >
                {each.chapter.name}
              </Button>
            ))}
        </div>
      </div>
    ) : null;

  // ── Said no, or closed ────────────────────────────────────────────────
  if (status === "declined") {
    return (
      <JoinFrame
        label={chapter}
        heading={
          <JoinHeading
            eyebrow={chapter}
            title={BID_WORDS.saidNo(chapter)}
            line={BID_WORDS.saidNoLine}
          />
        }
        house={drawHouse}
        panel={others}
      />
    );
  }
  if (closed) {
    return (
      <JoinFrame
        label={chapter}
        heading={
          <JoinHeading
            eyebrow={chapter}
            title={
              bid.expires_at && status === "expired"
                ? BID_WORDS.closedOn(bid.expires_at)
                : BID_WORDS.closed
            }
            lead={extenderFace}
            line={BID_WORDS.extendedLine(
              extenderName,
              bid.extended_by?.role_title ?? null,
              null,
            )}
          />
        }
        house={drawHouse}
        panel={
          <>
            {line(BID_WORDS.closedLine(extenderFirst))}
            {askedReopen ? (
              line(BID_WORDS.askReopenHint(extenderFirst), "status")
            ) : (
              <Button
                track="bid-flow: ask reopen"
                variant="main"
                className="fr:w-full"
                onClick={() => setAskedReopen(true)}
              >
                {BID_WORDS.askReopen(extenderFirst)}
              </Button>
            )}
            {others}
          </>
        }
      />
    );
  }

  // ── Already yes (a second visit) ──────────────────────────────────────
  if (status === "accepted") {
    return (
      <>
        <JoinFrame
          label={chapter}
          heading={
            <JoinHeading
              eyebrow={chapter}
              title={BID_WORDS.welcomeHome(firstName)}
            />
          }
          house={drawHouse}
          panel={
            signedIn ? (
              <Button
                track="bid-flow: open chapter"
                variant="main"
                className="fr:w-full"
                pending={busy}
                onClick={async () => {
                  setBusy(true);
                  if (!(await confirmDrop("switch"))) {
                    setBusy(false);
                    return;
                  }
                  await selectChapter(bid.chapter.id);
                  router.replace(HOME_PATH);
                }}
              >
                {BID_WORDS.openChapter(chapter)}
              </Button>
            ) : (
              ways
            )
          }
        />
        {confirmDropDialog}
      </>
    );
  }

  // ── Open ──────────────────────────────────────────────────────────────
  if (!signedIn) {
    return (
      <JoinFrame
        label={chapter}
        heading={
          <JoinHeading
            eyebrow={chapter}
            title={BID_WORDS.readyTitle(firstName)}
            lead={extenderFace}
            line={BID_WORDS.extendedLine(
              extenderName,
              bid.extended_by?.role_title ?? null,
              bid.expires_at,
            )}
          />
        }
        house={drawHouse}
        panel={
          <>
            {line(BID_WORDS.signInWith(bid.masked_email))}
            {ways}
          </>
        }
      />
    );
  }

  // The masked addresses already differ: the yes would answer Wrong
  // account, so say so first. (Two addresses can mask alike; then the yes
  // itself answers it.)
  const mask = maskRushEmail(session.user?.email ?? null);
  const knownWrong =
    wrongAccount !== false ||
    (!!bid.masked_email && !!mask && mask !== bid.masked_email);
  if (knownWrong) {
    const masked =
      wrongAccount !== false
        ? (wrongAccount ?? bid.masked_email)
        : bid.masked_email;
    return (
      <JoinFrame
        label={BID_WORDS.wrongAccountTitle}
        heading={
          <JoinHeading
            eyebrow={chapter}
            title={BID_WORDS.wrongAccountTitle}
            line={session.user?.email ?? null}
          />
        }
        house={drawHouse}
        panel={
          <>
            {line(BID_WORDS.wrongAccountLine(masked))}
            <Button
              variant="main"
              className="fr:w-full"
              pending={busy}
              onClick={() => {
                rememberBidToken(token);
                void signOutForRush();
              }}
            >
              {BID_WORDS.signInRush}
            </Button>
            {others}
          </>
        }
      />
    );
  }

  return (
    <>
      <JoinFrame
        label={chapter}
        heading={
          <JoinHeading
            eyebrow={chapter}
            title={BID_WORDS.haveBid(
              firstNameOf(user?.display_name ?? null) ?? firstName,
            )}
            line={BID_WORDS.classLine(className, bid.expires_at)}
          />
        }
        house={drawHouse}
        panel={
          <>
            {line(BID_WORDS.oneYes)}
            <HoldToAccept onAccept={() => void accept()} pending={busy} />
            <Button
              variant="quiet"
              className="fr:w-full fr:border-transparent fr:bg-transparent"
              disabled={busy}
              onClick={() => {
                setDeclineFailed(null);
                setSayNoOpen(true);
              }}
            >
              {BID_WORDS.sayNo}
            </Button>
            <TermsLine />
            {others}
          </>
        }
      />
      <SayNoDialog
        open={sayNoOpen}
        onOpenChange={(next) => {
          setDeclineFailed(null);
          setSayNoOpen(next);
        }}
        chapter={chapter}
        extender={extenderFirst}
        pending={declineBid.isPending}
        onSayNo={(note) => void sayNo(note)}
      />
      {confirmDropDialog}
    </>
  );
}

/** While the bid and the session are read: the outline, quiet. */
export function BidHolding() {
  return (
    <JoinFrame
      label={BID_WORDS.openBid}
      heading={null}
      house={(width) => <House state="empty" width={width} />}
      panel={null}
    />
  );
}

function BidProblem({
  error,
  retrying,
  onRetry,
}: {
  error?: unknown;
  retrying?: boolean;
  onRetry: () => void;
}) {
  return (
    <JoinFrame
      label={BID_WORDS.openBid}
      heading={null}
      house={(width) => <House state="empty" width={width} />}
      panel={<ErrorCard error={error} retrying={retrying} onRetry={onRetry} />}
    />
  );
}
