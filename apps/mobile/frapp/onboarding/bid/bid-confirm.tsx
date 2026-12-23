import { failureLine } from "@repo/hooks/error-copy";
import { useCallback, useEffect, useRef, useState } from "react";
import { useGlobalSearchParams, useRouter } from "expo-router";
import { statusOf } from "@repo/api-sdk";
import {
  bidHouseCounts,
  joinErrorCopy,
  useConfirmRushBidByToken,
  useDisownBidConfirmation,
  usePendingInvites,
  useRushBidConfirmationPreview,
  type RushBidConfirmationPreview,
} from "@repo/hooks";
import { BID_WORDS, JOIN_WORDS } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { successHaptic } from "@/lib/haptics";
import { firstParam } from "@/lib/route-params";
import { Button } from "../../ui/button";
import {
  actionFailure,
  type ActionFailure,
  useFailureToast,
} from "../../ui/failure-toast";
import { ErrorCard } from "../../ui/states";
import { House } from "../house";
import {
  JoinFrame,
  JoinHeading,
  JoinHolding,
  PanelLine,
} from "../join/join-frame";
import { JOIN_FLOW_PATH } from "../join/join-paths";
import { SignInWays } from "../join/sign-in-ways";

/** `/bid-confirm?token=…`: the paper bid's confirm link on the phone. */
export function BidConfirmScreen() {
  const params = useGlobalSearchParams<{ token?: string | string[] }>();
  const token = firstParam(params.token);
  if (!token) {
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
  return <BidConfirm key={token} token={token} />;
}

type Answer = "none" | "confirmed" | "disowned";

/**
 * The paper bid's confirm (`N-BidStates`, "Paper bid, confirm it"; Cutover
 * 4.3, #6561): the chair marked a paper bid as accepted, and the link asks
 * the prospect "Is this you saying yes?", with who marked it.
 *
 * - "Yes, I accepted" confirms it by the link's token. The seat it saves is
 *   an invite bound to the rush email the chair typed, so the way on is
 *   sign-in and then the join screen with no invite, whose list of invites
 *   waiting for a verified email already shows the seat. Signed in, the
 *   account is checked against the seat first: an invite waiting for it in
 *   the bid's chapter goes on to the join screen; none is the bid screen's
 *   Wrong account, with the masked address and a way to sign in with it.
 *   Nothing redeems it from here.
 * - "That wasn't me" clears the recorded yes and flags it to the chair.
 *
 * Only a waiting confirm's read sends the house and the class's count; a
 * confirmed or closed one sends neither, so the house is the quiet outline
 * and the class line is left out.
 */
export function BidConfirm({ token }: { token: string }) {
  const router = useRouter();
  const { status, userId, signOut } = useAuthSession();
  const signedIn = status === "authenticated";
  const preview = useRushBidConfirmationPreview(token);
  const confirm = useConfirmRushBidByToken();
  const disown = useDisownBidConfirmation();
  const [answer, setAnswer] = useState<Answer>("none");
  const [failure, setFailure] = useState<
    (ActionFailure & { of: "yes" | "notMe" }) | null
  >(null);
  const answering = useRef(false);

  // The tap's answer names the seat's chapter and masked address too.
  const [tapped, setTapped] = useState<RushBidConfirmationPreview | null>(null);
  const card = preview.data;
  const seatCard = tapped ?? card;
  const confirmed = answer === "confirmed" || card?.status === "confirmed";
  // Confirmed and signed in: is this the account the seat is saved for?
  const invites = usePendingInvites(confirmed && signedIn ? userId : null);
  const seatId = seatCard?.chapter_id ?? null;
  const seated =
    confirmed &&
    signedIn &&
    !invites.isPending &&
    (invites.isError ||
      !seatId ||
      (invites.data ?? []).some((invite) => invite.chapter_id === seatId));
  const wrongAccount = confirmed && signedIn && !invites.isPending && !seated;
  const [leaving, setLeaving] = useState(false);

  // The seat waits for this account: on to the join screen.
  useEffect(() => {
    if (seated) router.replace(JOIN_FLOW_PATH);
  }, [seated, router]);

  const yes = useCallback(async () => {
    if (answering.current) return;
    answering.current = true;
    setFailure(null);
    try {
      const result = await confirm.mutateAsync(token);
      if (result?.status === "closed") {
        answering.current = false;
        void preview.refetch();
        return;
      }
      successHaptic();
      if (result) setTapped(result);
      setAnswer("confirmed");
    } catch (caught) {
      answering.current = false;
      setFailure({
        ...actionFailure(caught, joinErrorCopy(caught)),
        of: "yes",
      });
    }
  }, [confirm, preview, token]);

  const notMe = useCallback(async () => {
    if (answering.current) return;
    answering.current = true;
    setFailure(null);
    try {
      await disown.mutateAsync(token);
      setAnswer("disowned");
    } catch (caught) {
      answering.current = false;
      setFailure({
        ...actionFailure(caught, failureLine(caught, BID_WORDS.disownFailed)),
        of: "notMe",
      });
    }
  }, [disown, token]);
  useFailureToast(failure, {
    track: "bid-confirm: answer failed",
    retry: () => void (failure?.of === "notMe" ? notMe() : yes()),
  });

  if (preview.isPending || status === "hydrating") return <JoinHolding />;
  if (preview.isError && answer === "none") {
    if (statusOf(preview.error) === 404) {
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
          <House state="empty" width={width} height={height} />
        )}
        panel={
          <ErrorCard
            error={preview.error}
            retrying={preview.isFetching}
            onRetry={() => void preview.refetch()}
          />
        }
      />
    );
  }

  const chapter = card?.chapter_name ?? JOIN_WORDS.noChapterEyebrow;
  const busy = confirm.isPending || disown.isPending;

  let panel: React.ReactNode;
  let title: string = BID_WORDS.confirmTitle;
  let line: string | null = BID_WORDS.markedBy(
    card?.recorded_by_name ?? null,
    card?.recorded_at ?? null,
  );
  // The house with your window kept while the confirm waits (`N-BidStates`,
  // "Paper bid, confirm it"); an empty one when none was sent.
  let houseState: "empty" | "greyed" | "lit" = card?.house ? "lit" : "empty";

  if (answer === "disowned") {
    title = BID_WORDS.disownedTitle;
    line = null;
    houseState = "greyed";
    panel = <PanelLine>{BID_WORDS.disownedLine(chapter)}</PanelLine>;
  } else if (wrongAccount) {
    title = BID_WORDS.wrongAccountTitle;
    line = BID_WORDS.wrongAccountLine(seatCard?.masked_email ?? null);
    panel = (
      <Button
        wide
        variant="main"
        label={BID_WORDS.signInRush}
        pending={leaving}
        onPress={() => {
          setLeaving(true);
          void signOut().finally(() => setLeaving(false));
        }}
      />
    );
  } else if (confirmed) {
    title = BID_WORDS.confirmedTitle;
    panel = (
      <>
        <PanelLine>
          {BID_WORDS.confirmedLine(seatCard?.masked_email ?? null)}
        </PanelLine>
        {signedIn ? null : <SignInWays onStart={() => undefined} />}
      </>
    );
  } else if (card?.status === "closed") {
    houseState = "greyed";
    panel = <PanelLine>{BID_WORDS.confirmClosed}</PanelLine>;
  } else {
    panel = (
      <>
        {card?.class ? (
          <PanelLine>
            {BID_WORDS.classYes(
              card.class_yes ?? 0,
              card.class_size ?? 0,
              card.class.name,
            )}
          </PanelLine>
        ) : null}
        <Button
          wide
          variant="main"
          label={BID_WORDS.confirmYes}
          pending={busy}
          onPress={() => void yes()}
        />
        <Button
          wide
          variant="quiet"
          label={BID_WORDS.disown}
          pending={busy}
          onPress={() => void notMe()}
        />
      </>
    );
  }

  return (
    <JoinFrame
      label={chapter}
      heading={<JoinHeading eyebrow={chapter} title={title} line={line} />}
      house={(width, height) =>
        card?.house && houseState !== "empty" ? (
          <House
            counts={bidHouseCounts({
              house: card.house,
              class: card.class ?? null,
              class_yes: card.class_yes ?? 0,
              class_out: Math.max(
                0,
                (card.class_size ?? 0) - (card.class_yes ?? 0),
              ),
            })}
            state={houseState}
            chapter={{ name: chapter, accent: null }}
            width={width}
            height={height}
          />
        ) : (
          <House state={houseState} width={width} height={height} />
        )
      }
      panel={panel}
    />
  );
}
