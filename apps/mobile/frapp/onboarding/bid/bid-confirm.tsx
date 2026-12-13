import { useCallback, useEffect, useRef, useState } from "react";
import { useGlobalSearchParams, useRouter } from "expo-router";
import { statusOf } from "@repo/api-sdk";
import {
  joinErrorCopy,
  useConfirmRushBidByToken,
  useDisownBidConfirmation,
  useRushBidConfirmationPreview,
} from "@repo/hooks";
import { BID_WORDS, JOIN_WORDS } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { successHaptic } from "@/lib/haptics";
import { firstParam } from "@/lib/route-params";
import { Button } from "../../ui/button";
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
import { BID_LOCAL_WORDS } from "./bid-local-words";

/** `/x/bid-confirm?token=…`: the paper bid's confirm link on the phone. */
export function BidConfirmScreen() {
  const params = useGlobalSearchParams<{ token?: string | string[] }>();
  const token = firstParam(params.token);
  if (!token) {
    return (
      <JoinFrame
        label={BID_LOCAL_WORDS.unknownTitle}
        heading={
          <JoinHeading
            gold
            eyebrow={JOIN_WORDS.noChapterEyebrow}
            title={BID_LOCAL_WORDS.unknownTitle}
            line={JOIN_WORDS.unknownLine}
          />
        }
        house={(width) => <House state="greyed" width={width} />}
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
 *   waiting for a verified email already shows the seat. Nothing redeems it
 *   from here.
 * - "That wasn't me" clears the recorded yes and flags it to the chair.
 *
 * The confirm's read sends no house and no class counts, so the house is
 * the quiet outline and the board's class line is left out.
 */
export function BidConfirm({ token }: { token: string }) {
  const router = useRouter();
  const { status } = useAuthSession();
  const signedIn = status === "authenticated";
  const preview = useRushBidConfirmationPreview(token);
  const confirm = useConfirmRushBidByToken();
  const disown = useDisownBidConfirmation();
  const [answer, setAnswer] = useState<Answer>("none");
  const [error, setError] = useState<string | null>(null);
  const answering = useRef(false);

  // Confirmed and signed in: on to the join screen, where the seat waits.
  useEffect(() => {
    if (answer === "confirmed" && signedIn) router.replace(JOIN_FLOW_PATH);
  }, [answer, router, signedIn]);

  const yes = useCallback(async () => {
    if (answering.current) return;
    answering.current = true;
    setError(null);
    try {
      const result = await confirm.mutateAsync(token);
      if (result?.status === "closed") {
        answering.current = false;
        void preview.refetch();
        return;
      }
      successHaptic();
      setAnswer("confirmed");
    } catch (caught) {
      answering.current = false;
      setError(joinErrorCopy(caught));
    }
  }, [confirm, preview, token]);

  const notMe = useCallback(async () => {
    if (answering.current) return;
    answering.current = true;
    setError(null);
    try {
      await disown.mutateAsync(token);
      setAnswer("disowned");
    } catch (caught) {
      answering.current = false;
      setError(joinErrorCopy(caught));
    }
  }, [disown, token]);

  if (preview.isPending || status === "hydrating") return <JoinHolding />;
  if (preview.isError && answer === "none") {
    if (statusOf(preview.error) === 404) {
      return (
        <JoinFrame
          label={BID_LOCAL_WORDS.unknownTitle}
          heading={
            <JoinHeading
              gold
              eyebrow={JOIN_WORDS.noChapterEyebrow}
              title={BID_LOCAL_WORDS.unknownTitle}
              line={JOIN_WORDS.unknownLine}
            />
          }
          house={(width) => <House state="greyed" width={width} />}
          panel={null}
        />
      );
    }
    return (
      <JoinFrame
        label={JOIN_WORDS.noChapterEyebrow}
        heading={null}
        house={(width) => <House state="outline" width={width} />}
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

  const card = preview.data;
  const chapter = card?.chapter_name ?? JOIN_WORDS.noChapterEyebrow;
  const busy = confirm.isPending || disown.isPending;

  let panel: React.ReactNode;
  let title: string = BID_WORDS.confirmTitle;
  let line: string | null = BID_LOCAL_WORDS.confirmLine(
    card?.recorded_by_name ?? null,
    null,
  );
  let houseState: "outline" | "greyed" = "outline";

  if (answer === "disowned") {
    title = BID_WORDS.disown;
    line = null;
    houseState = "greyed";
    panel = <PanelLine>{BID_LOCAL_WORDS.disowned(chapter)}</PanelLine>;
  } else if (answer === "confirmed" || card?.status === "confirmed") {
    panel = (
      <>
        <PanelLine>{BID_LOCAL_WORDS.confirmedLine}</PanelLine>
        {signedIn ? null : <SignInWays onStart={() => undefined} />}
      </>
    );
  } else if (card?.status === "closed") {
    houseState = "greyed";
    panel = <PanelLine>{BID_LOCAL_WORDS.confirmClosed}</PanelLine>;
  } else {
    panel = (
      <>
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
        {error ? <PanelLine tone="bad">{error}</PanelLine> : null}
      </>
    );
  }

  return (
    <JoinFrame
      label={chapter}
      heading={<JoinHeading eyebrow={chapter} title={title} line={line} />}
      house={(width) => <House state={houseState} width={width} />}
      panel={panel}
    />
  );
}
