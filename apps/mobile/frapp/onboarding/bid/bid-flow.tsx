import { useCallback, useMemo, useRef, useState } from "react";
import { useGlobalSearchParams, useRouter } from "expo-router";
import { statusOf } from "@repo/api-sdk";
import {
  bidArrivedInput,
  bidHouseInput,
  blueprintHouseInput,
  classChannelId,
  inviteSharerName,
  joinErrorCopy,
  useAcceptBid,
  useAcceptedBidHouse,
  useBidPreview,
  useChannels,
  useCurrentUser,
  useDeclineBid,
  useMyBids,
  type BidAcceptResult,
  type BidPreview,
  type HouseInput,
  type HouseState,
  type MyBid,
} from "@repo/hooks";
import { BID_WORDS, JOIN_WORDS, offeredName } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { successHaptic } from "@/lib/haptics";
import { firstParam } from "@/lib/route-params";
import { useSelectChapter } from "@/lib/select-chapter";
import { landInApp } from "../../shell/land-in-app";
import { channelPath } from "../../shell/places";
import { Button } from "../../ui/button";
import { Face } from "../../ui/face";
import { ErrorCard } from "../../ui/states";
import { House } from "../house";
import {
  JoinFrame,
  JoinHeading,
  JoinHolding,
  PanelLine,
} from "../join/join-frame";
import { SignInWays, TermsLine } from "../join/sign-in-ways";
import { WelcomeFlow } from "../join/welcome-flow";
import { HoldToAccept } from "./hold-to-accept";
import { SayNoSheet } from "./say-no-sheet";

/** A bid as the screen draws it: the link's preview, or one of the account's own bids. */
type BidCard = Pick<
  BidPreview,
  | "status"
  | "chapter"
  | "first_name"
  | "class"
  | "class_yes"
  | "class_out"
  | "house"
  | "extended_by"
  | "masked_email"
  | "expires_at"
>;

/** The account that has just said yes, for its face in its room. */
type BidYou = {
  id?: string | null;
  display_name?: string | null;
  avatar_url?: string | null;
};

/**
 * The house a bid draws, from the floor both apps share (`bidHouseInput`
 * in `@repo/hooks`): open, the class's ground floor with the yeses lit, the
 * bids still out dashed and your seat by the door, its lights coming on
 * (`building`); joined, your face in your room with its ring (`arriving`);
 * accepted on an earlier visit, the member's own house when they are signed
 * into the chapter (`accepted`, from `useAcceptedBidHouse`), else the
 * outline; closed, or no house sent (the API sends one only while the bid
 * is open), the greyed outline with your room no longer glowing.
 */
function bidHouse(
  bid: BidCard,
  you: BidYou | null,
  answer: { class_yes?: number; class_size?: number } = {},
  accepted: HouseInput | null = null,
): { input: HouseInput; state: HouseState } {
  if (you && bid.house) {
    return {
      input: bidArrivedInput(
        bid,
        {
          name: you.display_name ?? bid.first_name ?? null,
          photo: you.avatar_url ?? null,
          userId: you.id ?? null,
        },
        answer,
      ),
      state: "arriving",
    };
  }
  if (bid.status === "open" && bid.house) {
    return { input: bidHouseInput(bid), state: "building" };
  }
  if (bid.status === "accepted") {
    return accepted
      ? { input: accepted, state: "lit" }
      : {
          input: { ...blueprintHouseInput(), viewer: { seatClassId: null } },
          state: "outline",
        };
  }
  return {
    input: { ...blueprintHouseInput(), viewer: { seatClassId: null } },
    state: "greyed",
  };
}

/** How the bid is answered: by its link's token, or by its id from the account's own bids. */
type BidHandle = { token: string } | { bid_id: string };

/**
 * `/bid` on the phone (Cutover 4.3, #6561): a bid's link (`/bid#<token>`,
 * handed here as `?token=` by `app/+native-intent.tsx`), or with no token
 * the bids waiting for the signed-in account (the projector's
 * `frapp.live/bid`). Keyed by the token, so another link starts fresh.
 * Web's bid page, case for case.
 */
export function BidScreen() {
  const params = useGlobalSearchParams<{ token?: string | string[] }>();
  const token = firstParam(params.token);
  return token ? <BidByToken key={token} token={token} /> : <MyBidsScreen />;
}

/** A bid's link: read with no account, answered by its token. */
function BidByToken({ token }: { token: string }) {
  const preview = useBidPreview(token);
  const { status } = useAuthSession();
  if (preview.isPending || status === "hydrating") return <JoinHolding />;
  if (preview.isError) {
    return (
      <BidReadFailed
        error={preview.error}
        retrying={preview.isFetching}
        onRetry={() => void preview.refetch()}
      />
    );
  }
  if (!preview.data) return <JoinHolding />;
  return (
    <BidFlow
      bid={preview.data}
      handle={{ token }}
      onClosed={() => void preview.refetch()}
    />
  );
}

/**
 * `/bid` with no token: signed out, the ways in under the quiet outline;
 * signed in, the account's open bid, else a line that none is waiting.
 */
function MyBidsScreen() {
  const { status, userId } = useAuthSession();
  const signedIn = status === "authenticated";
  const mine = useMyBids(signedIn ? userId : null);
  // The bid on screen: a yes drops it from the list (open bids only), and
  // its welcome must not go with it.
  const [held, setHeld] = useState<MyBid | null>(null);
  if (status === "hydrating") return <JoinHolding />;
  if (!signedIn) {
    return (
      <JoinFrame
        label={BID_WORDS.openBid}
        heading={
          <JoinHeading
            gold
            eyebrow={JOIN_WORDS.noChapterEyebrow}
            title={BID_WORDS.openBid}
          />
        }
        house={(width, height) => (
          <House state="outline" width={width} height={height} />
        )}
        panel={
          <>
            <PanelLine>{BID_WORDS.signInWith(null)}</PanelLine>
            <SignInWays onStart={() => undefined} />
          </>
        }
      />
    );
  }
  if (mine.isPending) return <JoinHolding />;
  if (mine.isError) {
    return (
      <BidReadFailed
        error={mine.error}
        retrying={mine.isFetching}
        onRetry={() => void mine.refetch()}
      />
    );
  }
  const bids = mine.data ?? [];
  const bid =
    (held && (bids.find((each) => each.bid_id === held.bid_id) ?? held)) ??
    bids.find((each) => each.status === "open") ??
    bids[0];
  if (!bid) {
    return (
      <JoinFrame
        label={BID_WORDS.noneTitle}
        heading={
          <JoinHeading
            gold
            eyebrow={JOIN_WORDS.noChapterEyebrow}
            title={BID_WORDS.noneTitle}
            line={BID_WORDS.noneLine(null)}
          />
        }
        house={(width, height) => (
          <House state="outline" width={width} height={height} />
        )}
        panel={null}
      />
    );
  }
  return (
    <BidFlow
      key={bid.bid_id}
      bid={bid}
      handle={{ bid_id: bid.bid_id }}
      onJoined={() => setHeld(bid)}
      onClosed={() => {
        setHeld(null);
        void mine.refetch();
      }}
    />
  );
}

/** The bid couldn't be read: a link that opens nothing, or a failed read. */
function BidReadFailed({
  error,
  retrying,
  onRetry,
}: {
  error: unknown;
  retrying: boolean;
  onRetry: () => void;
}) {
  if (statusOf(error) === 404) {
    return (
      <JoinFrame
        label={BID_WORDS.goneTitle}
        heading={
          <JoinHeading
            gold
            eyebrow={JOIN_WORDS.noChapterEyebrow}
            title={BID_WORDS.goneTitle}
            line={BID_WORDS.goneLine}
          />
        }
        house={(width, height) => (
          <House state="greyed" width={width} height={height} />
        )}
        panel={null}
      />
    );
  }
  return (
    <JoinFrame
      label={JOIN_WORDS.noChapterEyebrow}
      heading={null}
      house={(width, height) => (
        <House state="outline" width={width} height={height} />
      )}
      panel={<ErrorCard error={error} retrying={retrying} onRetry={onRetry} />}
    />
  );
}

/** A yes that landed: `status` is `joined`. */
type Joined = NonNullable<BidAcceptResult>;

type Phase =
  | { kind: "bid" }
  | { kind: "wrong-account"; masked: string | null }
  | { kind: "declined" }
  | { kind: "welcome"; result: Joined }
  | { kind: "steps"; result: Joined };

/**
 * One bid, every case `N-BidStates` draws (Cutover 4.3, #6561):
 *
 * - Open, signed out: "Leo, your room is ready.", who extended it and until
 *   when, the house with your room kept on the class's floor, and the ways
 *   in under "Sign in with your rush email, l•••@state.edu".
 * - Open, signed in: "You have a bid, Leo.", the class and the day, the
 *   house, the one-yes rule, Hold to accept and Say no under it.
 * - Joined: your room lights with your face and a ring; "Welcome home,
 *   Leo." and the class's yeses; then Your room (filled in from the rush
 *   sign-up), Notifications if they aren't on, the front door once, and the
 *   class's channel.
 * - Wrong account: says whose bid it is, and signs out for the rush email.
 * - Saying no: a sheet over the house, with an optional note.
 * - Closed: the house greyed, "This bid closed on …", and one button that
 *   asks for it to be reopened. Frapp has no way to send that ask yet, so
 *   the button says who can reopen it and shows nobody's contact details.
 */
function BidFlow({
  bid: read,
  handle,
  onJoined,
  onClosed,
}: {
  bid: BidCard;
  handle: BidHandle;
  /** The yes landed: the screen keeps this bid on, whatever its list says. */
  onJoined?: () => void;
  /** The server said the bid closed since it was read: read it again. */
  onClosed: () => void;
}) {
  const router = useRouter();
  const { status, signOut } = useAuthSession();
  const signedIn = status === "authenticated";
  const me = useCurrentUser({ enabled: signedIn });
  const selectChapter = useSelectChapter();
  const accept = useAcceptBid();
  const decline = useDeclineBid();
  const [phase, setPhase] = useState<Phase>({ kind: "bid" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sayingNo, setSayingNo] = useState(false);
  const [declineError, setDeclineError] = useState<string | null>(null);
  const [askedReopen, setAskedReopen] = useState(false);
  // The bid as it read when the yes landed: read again it says accepted,
  // with no house, and the welcome keeps drawing the one it opened on.
  const [answered, setAnswered] = useState<BidCard | null>(null);
  const bid = answered ?? read;
  const acceptedHouse = useAcceptedBidHouse(bid, signedIn);
  // A second press can land before the button holds.
  const answering = useRef(false);

  const chapter = bid.chapter.name;
  const extender = inviteSharerName(bid.extended_by);
  const className = bid.class?.name ?? null;

  // The class's channel, as the yes answered it; the list is read only
  // when it named none.
  const knownChannel =
    phase.kind === "steps" ? (phase.result.class_channel_id ?? null) : null;
  const channels = useChannels({
    enabled: phase.kind === "steps" && !knownChannel,
  });

  const sayYes = useCallback(async () => {
    if (answering.current) return;
    answering.current = true;
    setBusy(true);
    setError(null);
    try {
      // The Terms line sits under the hold: a yes agrees to them, as a join
      // from an invite does, so the 403 for them never comes back and the
      // first yes is the one that walks in.
      const result = await accept.mutateAsync({
        ...handle,
        accept_terms: true,
      });
      if (result?.status === "joined") {
        setAnswered(bid);
        onJoined?.();
        successHaptic();
        if (result.chapter_id) await selectChapter(result.chapter_id);
        setPhase({ kind: "welcome", result });
        return;
      }
      answering.current = false;
      setBusy(false);
      if (result?.status === "wrong_account") {
        setPhase({
          kind: "wrong-account",
          masked: result.masked_email ?? null,
        });
        return;
      }
      onClosed();
    } catch (caught) {
      answering.current = false;
      setBusy(false);
      setError(joinErrorCopy(caught));
    }
  }, [accept, bid, handle, onClosed, onJoined, selectChapter]);

  const sayNo = useCallback(
    async (note: string | null) => {
      if (answering.current) return;
      answering.current = true;
      setDeclineError(null);
      try {
        const result = await decline.mutateAsync({ ...handle, note });
        answering.current = false;
        setSayingNo(false);
        if (result?.status === "declined") setPhase({ kind: "declined" });
        else if (result?.status === "wrong_account") {
          setPhase({
            kind: "wrong-account",
            masked: result.masked_email ?? null,
          });
        } else onClosed();
      } catch (caught) {
        answering.current = false;
        setDeclineError(joinErrorCopy(caught));
      }
    },
    [decline, handle, onClosed],
  );

  const openClassChannel = useCallback(() => {
    const id = classChannelId(channels.data, className, knownChannel);
    // No channel at all: the chapter's chat, where home already is.
    landInApp(router, id ? channelPath(id) : null);
  }, [channels.data, className, knownChannel, router]);

  const you: BidYou | null = useMemo(() => {
    if (phase.kind !== "welcome" && phase.kind !== "steps") return null;
    const user = me.data as BidYou | undefined;
    return user ?? { display_name: bid.first_name };
  }, [bid.first_name, me.data, phase.kind]);

  if (phase.kind === "steps") {
    return (
      <WelcomeFlow
        prefill={offeredName(phase.result.prefill ?? null)}
        onChapter={openClassChannel}
      />
    );
  }

  const open = bid.status === "open";
  const closed =
    phase.kind === "bid" &&
    (bid.status === "expired" || bid.status === "rescinded");
  const declined = phase.kind === "declined" || bid.status === "declined";
  const house = bidHouse(
    declined ? { ...bid, status: "declined" } : bid,
    phase.kind === "welcome" ? you : null,
    phase.kind === "welcome" ? phase.result : {},
    acceptedHouse,
  );
  const face = extender ? (
    <Face
      name={extender}
      src={bid.extended_by?.avatar_url ?? null}
      size="small"
    />
  ) : (
    <Face name={chapter} shape="thing" size="small" />
  );

  let heading: React.ReactNode;
  let panel: React.ReactNode;

  if (phase.kind === "welcome") {
    const result = phase.result;
    heading = (
      <JoinHeading
        eyebrow={chapter}
        title={BID_WORDS.welcomeHome(
          (me.data as BidYou | undefined)?.display_name ?? bid.first_name,
        )}
        line={JOIN_WORDS.roomPlace(result.class?.name ?? className)}
      />
    );
    panel = (
      <>
        {result.class_size ? (
          <PanelLine>
            {BID_WORDS.classYes(
              result.class_yes ?? 0,
              result.class_size,
              result.class?.name ?? className,
            )}
          </PanelLine>
        ) : null}
        <Button
          wide
          variant="main"
          label={JOIN_WORDS.continue}
          onPress={() => setPhase({ kind: "steps", result })}
        />
      </>
    );
  } else if (phase.kind === "wrong-account") {
    heading = (
      <JoinHeading
        eyebrow={chapter}
        title={BID_WORDS.wrongAccountTitle}
        line={BID_WORDS.wrongAccountLine(phase.masked ?? bid.masked_email)}
      />
    );
    panel = (
      <Button
        wide
        variant="main"
        label={BID_WORDS.signInRush}
        pending={busy}
        onPress={() => {
          setBusy(true);
          void signOut().finally(() => {
            setBusy(false);
            setPhase({ kind: "bid" });
          });
        }}
      />
    );
  } else if (declined) {
    heading = (
      <JoinHeading eyebrow={chapter} title={BID_WORDS.saidNo(chapter)} />
    );
    panel = null;
  } else if (closed) {
    heading = (
      <JoinHeading
        eyebrow={chapter}
        title={BID_WORDS.closedOn(bid.expires_at ?? new Date().toISOString())}
        lead={extender ? face : undefined}
        line={
          extender
            ? BID_WORDS.extendedLine(
                extender,
                bid.extended_by?.role_title ?? null,
                null,
              )
            : null
        }
      />
    );
    panel = (
      <>
        <PanelLine>{BID_WORDS.closedLine(extender)}</PanelLine>
        {askedReopen ? (
          <PanelLine>{BID_WORDS.askReopenHint(extender)}</PanelLine>
        ) : (
          <Button
            track="bid-flow: ask reopen"
            wide
            variant="main"
            label={BID_WORDS.askReopen(extender)}
            onPress={() => setAskedReopen(true)}
          />
        )}
      </>
    );
  } else if (!signedIn) {
    heading = (
      <JoinHeading
        eyebrow={chapter}
        title={BID_WORDS.readyTitle(bid.first_name)}
        lead={face}
        line={BID_WORDS.extendedLine(
          extender,
          bid.extended_by?.role_title ?? null,
          open ? bid.expires_at : null,
        )}
      />
    );
    panel = (
      <>
        <PanelLine>{BID_WORDS.signInWith(bid.masked_email)}</PanelLine>
        <SignInWays onStart={() => undefined} />
      </>
    );
  } else if (bid.status === "accepted") {
    // Said yes already, from here or another phone: the yes again opens it.
    heading = (
      <JoinHeading eyebrow={chapter} title={BID_WORDS.saidYesTo(chapter)} />
    );
    panel = (
      <>
        <Button
          track="bid-flow: open"
          wide
          variant="main"
          label={JOIN_WORDS.open(chapter)}
          pending={busy}
          onPress={() => void sayYes()}
        />
        {error ? <PanelLine tone="bad">{error}</PanelLine> : null}
        <TermsLine />
      </>
    );
  } else {
    heading = (
      <JoinHeading
        eyebrow={chapter}
        title={BID_WORDS.haveBid(bid.first_name)}
        line={BID_WORDS.classLine(className, bid.expires_at)}
      />
    );
    panel = (
      <>
        <PanelLine>{BID_WORDS.oneYes}</PanelLine>
        <HoldToAccept pending={busy} onAccept={() => void sayYes()} />
        <Button
          wide
          variant="quiet"
          label={BID_WORDS.sayNo}
          pending={busy}
          onPress={() => setSayingNo(true)}
        />
        {error ? <PanelLine tone="bad">{error}</PanelLine> : null}
        <TermsLine />
      </>
    );
  }

  return (
    <>
      <JoinFrame
        label={chapter}
        heading={heading}
        house={(width, height) => (
          <House
            input={house.input}
            state={house.state}
            chapter={{ name: chapter }}
            width={width}
            height={height}
          />
        )}
        panel={panel}
      />
      <SayNoSheet
        open={sayingNo}
        chapter={chapter}
        extender={extender}
        pending={decline.isPending}
        error={declineError}
        onSayNo={(note) => void sayNo(note)}
        onClose={() => {
          setSayingNo(false);
          setDeclineError(null);
        }}
      />
    </>
  );
}
